import "groq-sdk/shims/web";
import Groq from "groq-sdk";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import {
  AIRouter,
  ProviderError,
  classify,
  type Adapter,
  type Task,
  type Wire,
} from "./router";
const checked = new Map<string, number>();
function schema(t: Task<unknown>) {
  const s = z.toJSONSchema(t.schema);
  delete s.$schema;
  return s;
}
async function json(url: string, init: RequestInit) {
  const r = await fetch(url, { ...init, redirect: "error" });
  if (!r.ok) {
    const body = await r.json().catch(()=>({}));
    const message = String(body?.error?.message || body?.message || "").toLowerCase();
    // Only retain allowlisted reason categories, never arbitrary response text.
    const reason = /invalid.*key|invalid.*token|no auth|missing.*auth|user not found/.test(message) ? "INVALID_OR_MISSING_CREDENTIAL"
      : /disabled|revoked/.test(message) ? "CREDENTIAL_DISABLED"
      : /permission|not allowed|access denied|entitle/.test(message) ? "ACCESS_DENIED"
      : /region|country/.test(message) ? "REGION_RESTRICTED" : "HTTP_REQUEST_REJECTED";
    const raw = r.headers.get("retry-after") || "0",
      delay = Number.isFinite(Number(raw))
        ? Number(raw) * 1000
        : Math.max(0, Date.parse(raw) - Date.now());
    throw new ProviderError(classify({ status: r.status }).kind, delay, r.status, reason);
  }
  return r.json();
}
const models = {
  groq: () => process.env.GROQ_MODEL || "openai/gpt-oss-120b",
  gemini: () => process.env.GEMINI_MODEL || "gemini-3.8-flash",
  openrouter: () => process.env.OPENROUTER_MODEL || "openrouter/free",
};
export async function discoverModel(
  id: keyof typeof models,
  signal: AbortSignal,
) {
  const model = models[id](),
    key =
      id +
      ":" +
      model +
      ":" +
      process.env[id.toUpperCase() + "_API_KEY"]?.slice(-8);
  if ((checked.get(key) || 0) > Date.now()) return;
  if (id === "groq") {
    const j = await json("https://api.groq.com/openai/v1/models", {
      headers: { Authorization: "Bearer " + process.env.GROQ_API_KEY },
      signal,
    });
    if (!j.data?.some((m: { id: string }) => m.id === model))
      throw new ProviderError("MODEL_UNAVAILABLE");
  } else if (id === "gemini") {
    const j = await json(
      "https://generativelanguage.googleapis.com/v1beta/models/" +
        encodeURIComponent(model),
      { headers: { "x-goog-api-key": process.env.GEMINI_API_KEY! }, signal },
    );
    if (!j.supportedGenerationMethods?.includes("generateContent"))
      throw new ProviderError("MODEL_UNAVAILABLE");
  } else {
    const j = await json("https://openrouter.ai/api/v1/models", { signal });
    const m = j.data?.find((m: { id: string }) => m.id === model);
    if (!m) throw new ProviderError("MODEL_UNAVAILABLE");
    if (
      process.env.AI_FREE_ONLY !== "false" &&
      (Number(m.pricing?.prompt) !== 0 || Number(m.pricing?.completion) !== 0)
    )
      throw new ProviderError("BILLING");
    if (
      model !== "openrouter/free" &&
      !m.supported_parameters?.some((p: string) =>
        ["structured_outputs", "response_format"].includes(p),
      )
    )
      throw new ProviderError("CONTRACT");
  }
  checked.set(key, Date.now() + 300000);
}
export const adapters: Adapter[] = (
  ["groq", "gemini", "openrouter"] as const
).map((id) => ({
  id,
  model: models[id],
  outputBudget: (t) =>
    id === "openrouter"
      ? Math.max(4096, t.maxTokens || 0)
      : id === "gemini"
        ? Math.max(2048, t.maxTokens || 0)
        : t.maxTokens || 1024,
  configured: () => !!process.env[id.toUpperCase() + "_API_KEY"],
  freeEligible: () =>
    id === "openrouter"
      ? models[id]() === "openrouter/free" || models[id]().endsWith(":free")
      : process.env[id.toUpperCase() + "_FREE_TIER_CONFIRMED"] === "true",
  async generate(t, outer): Promise<Wire> {
    const signal = AbortSignal.any([
      outer,
      AbortSignal.timeout(Number(process.env.AI_REQUEST_TIMEOUT_MS || 30000)),
    ]);
    try {
      await discoverModel(id, signal);
      const model = models[id](),
        s = schema(t),
        messages = [
          { role: "system" as const, content: t.system },
          { role: "user" as const, content: JSON.stringify(t.input) },
        ];
      if (id === "groq") {
        const sdk = new Groq({
          apiKey: process.env.GROQ_API_KEY,
          maxRetries: 0,
          timeout: 30000,
          fetch: async (input, init) => {
            const r = await fetch(input, { ...init, signal });
            if (!r.ok)
              throw new ProviderError(
                classify({ status: r.status }).kind,
                Number(r.headers.get("retry-after") || 0) * 1000,
                r.status, "HTTP_REQUEST_REJECTED",
              );
            return r;
          },
        });
        const r = await sdk.chat.completions.create(
          {
            model,
            messages,
            temperature: 0,
            max_completion_tokens: t.maxTokens || 1024,
            ...(model.startsWith("openai/gpt-oss-")
              ? { reasoning_effort: "low" as const }
              : {}),
            response_format: model.startsWith("openai/gpt-oss-")
              ? {
                  type: "json_schema",
                  json_schema: { name: "decision", strict: true, schema: s },
                }
              : { type: "json_object" },
          },
          { signal },
        );
        return {
          content: r.choices[0]?.message.content || "",
          model: r.model || model,
          requestId: r.id || crypto.randomUUID(),
          tokens: r.usage?.total_tokens,
          refusal: !!(r.choices[0]?.message as unknown as { refusal?: string })
            ?.refusal,
        };
      }
      if (id === "gemini") {
        const sdk = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
        const r = await sdk.models.generateContent({
          model,
          contents: JSON.stringify(t.input),
          config: {
            systemInstruction: t.system,
            responseMimeType: "application/json",
            responseJsonSchema: s,
            maxOutputTokens: Math.max(2048, t.maxTokens || 0),
            abortSignal: signal,
            httpOptions: { timeout: 30000, retryOptions: { attempts: 1 } },
          },
        });
        return {
          content: r.text || "",
          model: r.modelVersion || model,
          requestId: r.responseId || crypto.randomUUID(),
          tokens: r.usageMetadata?.totalTokenCount,
          refusal:
            !!r.promptFeedback?.blockReason ||
            r.candidates?.some((c) =>
              ["SAFETY", "RECITATION"].includes(String(c.finishReason)),
            ),
        };
      }
      const r = await json("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + process.env.OPENROUTER_API_KEY,
          "Content-Type": "application/json",
        },
        signal,
        body: JSON.stringify({
          model,
          messages,
          max_tokens: Math.max(4096, t.maxTokens || 0),
          response_format: {
            type: "json_schema",
            json_schema: { name: "decision", strict: true, schema: s },
          },
          provider: {
            require_parameters: true,
            ...(process.env.AI_FREE_ONLY !== "false"
              ? { max_price: { prompt: 0, completion: 0 } }
              : {}),
          },
        }),
      });
      if (r.error)
        throw new ProviderError(classify({ status: r.error.code }).kind);
      return {
        content: r.choices?.[0]?.message?.content || "",
        model: r.model,
        requestId: r.id,
        tokens: r.usage?.total_tokens,
        upstream: r.provider,
        refusal: !!r.choices?.[0]?.message?.refusal,
      };
    } catch (e) {
      if (signal.aborted)
        throw new ProviderError(
          outer.aborted && outer.reason?.name !== "TimeoutError"
            ? "CANCELLED"
            : "TIMEOUT",
        );
      throw e;
    }
  },
}));
export const aiRouter = new AIRouter(adapters);
export const generate = <T>(task: Task<T>) => aiRouter.generate(task);
