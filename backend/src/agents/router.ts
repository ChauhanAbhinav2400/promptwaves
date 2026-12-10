import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { AsyncLocalStorage } from "node:async_hooks";
export const researchRun = new AsyncLocalStorage<string>();
export type ProviderId = "groq" | "gemini" | "openrouter";
export type ErrorKind =
  | "RATE_LIMIT"
  | "AUTH"
  | "BILLING"
  | "MODEL_UNAVAILABLE"
  | "PROVIDER"
  | "TIMEOUT"
  | "CONTRACT"
  | "UNCONFIGURED"
  | "PERMISSION"
  | "CANCELLED"
  | "REFUSAL";
export class ProviderError extends Error {
  constructor(
    public kind: ErrorKind,
    public retryAfterMs = 0,
    public httpStatus?: number,
    public providerReason?: string,
    cause?: unknown,
  ) {
    super(kind, {cause});
  }
}
export function classify(error: unknown): ProviderError {
  if (error instanceof ProviderError) return error;
  const cause = (error as { cause?: unknown })?.cause;
  if (cause instanceof ProviderError) return cause;
  const e = error as { status?: number; name?: string },
    code = e?.status;
  return new ProviderError(
    code === 429
      ? "RATE_LIMIT"
      : code === 401 || code === 403
        ? "AUTH"
        : code === 402
          ? "BILLING"
          : code === 404
            ? "MODEL_UNAVAILABLE"
            : code && code >= 500
              ? "PROVIDER"
              : e?.name === "AbortError"
                ? "CANCELLED"
                : /Timeout/i.test(e?.name || "")
                  ? "TIMEOUT"
                  : error instanceof z.ZodError || error instanceof SyntaxError
                    ? "CONTRACT"
                    : "PROVIDER", 0, code, undefined, error,
  );
}
export type Audit = {
  runId?: string;
  httpStatus?: number;
  providerReason?: string;
  diagnostics?: {category: string; issues: {path: string; requirement: string; receivedType: string; fields?: string[]}[]};
  role: string;
  provider: string;
  model: string;
  requestId: string;
  tokens: number | null;
  ms: number;
  retries: number;
  fallbackReason: string;
  validated: boolean;
  cached?: boolean;
  upstream?: string;
};
export type Task<T> = {
  onQueue?: (waitMs: number) => void;
  role: string;
  system: string;
  input: unknown;
  schema: z.ZodType<T>;
  context?: unknown;
  signal?: AbortSignal;
  validate?: (v: T) => void;
  maxTokens?: number;
  providers?: ProviderId[];
  cache?: boolean;
};
export type Wire = {
  content: string;
  model: string;
  requestId: string;
  tokens?: number;
  upstream?: string;
  refusal?: boolean;
  finishReason?: string;
};
export type Adapter = {
  id: ProviderId;
  model: () => string;
  configured: () => boolean;
  freeEligible: () => boolean;
  outputBudget?: (task: Task<unknown>) => number;
  generate: (task: Task<unknown>, signal: AbortSignal) => Promise<Wire>;
};
export const hasAI = () =>
  ["GROQ_API_KEY", "GEMINI_API_KEY", "OPENROUTER_API_KEY"].some(
    (k) => !!process.env[k],
  );
export type ProviderState = {
  active: number;
  window: number;
  requests: number;
  tokens: number;
  failures: number;
  openUntil: number;
  halfOpen: boolean;
  lastSuccess?: string;
  lastError?: ErrorKind;
  latency?: number;
};
const digest = (s: unknown) =>
  createHash("sha256").update(JSON.stringify(s)).digest("hex");
export const routingEvents: (Audit & { at: string; event: string })[] = [];
function event(a: Audit, event: string) {
  routingEvents.push({ ...a, at: new Date().toISOString(), event });
  console.info(JSON.stringify({type:"ai-routing",event,...a,at:new Date().toISOString()}));
  if (routingEvents.length > 300) routingEvents.shift();
}
export class AIRouter {
  states = new Map<ProviderId, ProviderState>();
  private cache = new Map<
    string,
    { at: number; value: { data: unknown; audit: Audit } }
  >();
  private pending = new Map<string, Promise<{ data: unknown; audit: Audit }>>();
  constructor(
    public adapters: Adapter[],
    private now = () => Date.now(),
  ) {}
  health() {
    return this.adapters.map((a) => ({
      provider: a.id,
      model: a.model(),
      configured: a.configured(),
      freeEligible: a.freeEligible(),
      ...this.states.get(a.id),
      circuit:
        (this.states.get(a.id)?.openUntil || 0) > this.now()
          ? "OPEN"
          : this.states.get(a.id)?.halfOpen
            ? "HALF_OPEN"
            : "CLOSED",
    }));
  }
  async generate<T>(task: Task<T>): Promise<{ data: T; audit: Audit }> {
    if (task.signal?.aborted) throw new ProviderError("CANCELLED");
    const order =
      task.providers ||
      ((process.env.AI_PROVIDER_ORDER || "groq,openrouter,gemini").split(
        ",",
      ) as ProviderId[]);
    const signal = AbortSignal.any([
      AbortSignal.timeout(Number(process.env.AI_DEADLINE_MS || 90000)),
      ...(task.signal ? [task.signal] : []),
    ]);
    let reason = "";
    let lastFailure: unknown;
    for (const id of order) {
      const a = this.adapters.find((a) => a.id === id);
      if (!a) continue;
      const audit: Audit = {
        runId: researchRun.getStore(),
        role: task.role,
        provider: id,
        model: a.model(),
        requestId: randomUUID(),
        tokens: null,
        ms: 0,
        retries: 0,
        fallbackReason: reason,
        validated: false,
      };
      const skip = (kind: ErrorKind) => {
        reason = [reason, id + ":" + kind].filter(Boolean).join(" → ");
        event({ ...audit, fallbackReason: reason }, "skipped");
      };
      if (!a.configured()) {
        skip("UNCONFIGURED");
        continue;
      }
      if (process.env.AI_FREE_ONLY !== "false" && !a.freeEligible()) {
        skip("PERMISSION");
        continue;
      }
      const key = digest([
        task.role,
        task.context,
        task.input,
        task.system,
        z.toJSONSchema(task.schema),
        a.id,
        a.model(),
        "prompt/3-id-selection",
        "schema/3-id-selection",
        "policy/2",
      ]);
      const cached = this.cache.get(key);
      if (task.cache !== false && cached && this.now() - cached.at < 300000) {
        const v = {
          data: cached.value.data as T,
          audit: { ...cached.value.audit, cached: true },
        };
        event(v.audit, "cache hit");
        return v;
      }
      if (this.pending.has(key) && task.cache !== false) {
        try {
          return (await this.pending.get(key)) as { data: T; audit: Audit };
        } catch (e) {
          const error = classify(e);
          lastFailure = e;
          if (["REFUSAL", "CANCELLED"].includes(error.kind)) throw error;
          reason = [reason, id + ":" + error.kind].filter(Boolean).join(" → ");
          continue;
        }
      }
      const s = this.states.get(id) || {
        active: 0,
        window: this.now(),
        requests: 0,
        tokens: 0,
        failures: 0,
        openUntil: 0,
        halfOpen: false,
      };
      this.states.set(id, s);
      if (this.now() - s.window >= 60000) {
        s.window = this.now();
        s.requests = 0;
        s.tokens = 0;
      }
      const prefix = id.toUpperCase(),
        rpm = Number(process.env[prefix + "_RPM"] || (id === "groq" ? 30 : 5)),
        tpm = Number(
          process.env[prefix + "_TPM"] || (id === "groq" ? 8000 : 15000),
        ),
        concurrency = Number(process.env[prefix + "_CONCURRENCY"] || 2);
      const reservation =
        Math.ceil(
          (task.system.length + JSON.stringify(task.input).length) / 3,
        ) + (a.outputBudget?.(task as Task<unknown>) || task.maxTokens || 1024);
      const queued = Date.now();
      let announced = false;
      while (!signal.aborted && s.openUntil <= this.now() && reservation <= tpm &&
        Date.now() - queued < Number(process.env.AI_QUEUE_WAIT_MS || 130000)) {
        if (this.now() - s.window >= 60000) {
          s.window = this.now(); s.requests = 0; s.tokens = 0;
        }
        const budgetBlocked = s.requests >= rpm || s.tokens + reservation > tpm;
        if (s.active < concurrency && !budgetBlocked) break;
        if (!announced) {
          const waitMs = budgetBlocked ? Math.max(0, s.window + 60000 - this.now()) : 50;
          task.onQueue?.(waitMs);
          event({...audit, fallbackReason: budgetBlocked ? "LOCAL_BUDGET" : "LOCAL_CONCURRENCY"}, "queued");
          announced = true;
        }
        await new Promise(ok => setTimeout(ok, 50));
      }
      if (signal.aborted)
        throw new ProviderError(task.signal?.aborted ? "CANCELLED" : "TIMEOUT");
      if (this.pending.has(key) && task.cache !== false) {
        try {
          return (await this.pending.get(key)) as { data: T; audit: Audit };
        } catch (e) {
          const error = classify(e);
          lastFailure = e;
          if (["REFUSAL", "CANCELLED"].includes(error.kind)) throw error;
          reason = [reason, id + ":" + error.kind].filter(Boolean).join(" → ");
          continue;
        }
      }
      if (
        s.openUntil > this.now() ||
        s.halfOpen ||
        s.active >= concurrency ||
        s.requests >= rpm ||
        s.tokens + reservation > tpm
      ) {
        skip("RATE_LIMIT");
        continue;
      }
      if (s.openUntil) s.halfOpen = true;
      // Bound all retries on one provider, leaving time for the next eligible provider.
      const providerSignal = AbortSignal.any([
        signal,
        AbortSignal.timeout(
          Number(process.env.AI_PROVIDER_TIMEOUT_MS || 35000),
        ),
      ]);
      const work = (async () => {
        s.active++;
        const start = this.now();
        try {
          for (let attempt = 0; attempt < 2; attempt++) {
            if (signal.aborted)
              throw new ProviderError(
                task.signal?.aborted ? "CANCELLED" : "TIMEOUT",
              );
            if (attempt && (s.tokens + reservation > tpm || s.requests >= rpm))
              throw new ProviderError("RATE_LIMIT", 60000);
            s.requests++;
            s.tokens += reservation;
            audit.retries = attempt;
            let parsed: unknown;
            try {
              const wire = await a.generate(
                (attempt && audit.diagnostics ? {...task, system: task.system + " Your previous response failed validation. Correct these schema issues and return only the required JSON: " + JSON.stringify(audit.diagnostics)} : task) as Task<unknown>,
                providerSignal,
              );
              s.tokens +=
                wire.tokens === undefined ? 0 : wire.tokens - reservation;
              if (wire.refusal) throw new ProviderError("REFUSAL");
              Object.assign(audit, {
                model: wire.model,
                requestId: wire.requestId,
                tokens: wire.tokens ?? null,
                ...(wire.upstream ? { upstream: wire.upstream } : {}),
              });
              parsed = JSON.parse(wire.content);
              const data = task.schema.parse(parsed);
              task.validate?.(data);
              Object.assign(audit, {
                model: wire.model,
                requestId: wire.requestId,
                tokens: wire.tokens ?? null,
                ...(wire.upstream ? { upstream: wire.upstream } : {}),
                validated: true,
                ms: this.now() - start,
              });
              s.failures = 0;
              s.openUntil = 0;
              s.lastError = undefined;
              s.lastSuccess = new Date(this.now()).toISOString();
              s.latency = audit.ms;
              const value = { data, audit };
              if (task.cache !== false) {
                this.cache.set(key, { at: this.now(), value });
                if (this.cache.size > 300)
                  this.cache.delete(this.cache.keys().next().value!);
              }
              event(audit, "completed");
              return value;
            } catch (e) {
              const error = classify(e);
          lastFailure = e;
              audit.httpStatus = error.httpStatus;
              audit.providerReason = error.providerReason;
              if (error.kind === "CONTRACT") {
                audit.diagnostics = {category: e instanceof SyntaxError ? "INVALID_JSON" : "SCHEMA_OR_EVIDENCE", issues: e instanceof z.ZodError ? e.issues.map(issue => {
                  let value: any = parsed;
                  for (const part of issue.path) value = value?.[part];
                  return {path: issue.path.join("."), requirement: issue.code === "custom" ? issue.message : issue.code + ("expected" in issue ? ": " + issue.expected : ""), receivedType: value === null ? "null" : Array.isArray(value) ? "array" : typeof value, ...("keys" in issue ? {fields: issue.keys} : {})};
                }) : [{path:"",requirement:"Valid JSON object matching the supplied schema",receivedType:"unparsed"}]};
              }
              s.lastError = error.kind;
              event(
                {
                  ...audit,
                  ms: this.now() - start,
                  fallbackReason: error.kind,
                },
                "failed",
              );
              if (["REFUSAL", "CANCELLED"].includes(error.kind)) throw error;
              if (
                attempt === 0 &&
                ["PROVIDER", "CONTRACT"].includes(error.kind)
              ) {
                await new Promise<void>((ok, fail) => {
                  const t = setTimeout(
                    ok,
                    250 * 2 ** attempt + Math.random() * 250,
                  );
                  signal.addEventListener(
                    "abort",
                    () => {
                      clearTimeout(t);
                      fail(new ProviderError("CANCELLED"));
                    },
                    { once: true },
                  );
                });
                continue;
              }
              s.failures++;
              if (
                error.kind === "RATE_LIMIT" ||
                ["AUTH", "BILLING", "MODEL_UNAVAILABLE"].includes(error.kind) ||
                s.failures >= 2
              )
                s.openUntil =
                  this.now() +
                  Math.max(
                    error.retryAfterMs,
                    Number(process.env.AI_COOLDOWN_MS || 60000),
                  );
              throw error;
            }
          }
          throw new ProviderError("PROVIDER");
        } finally {
          s.active--;
          s.halfOpen = false;
        }
      })();
      this.pending.set(key, work);
      try {
        return await work;
      } catch (e) {
        const error = classify(e);
          lastFailure = e;
        if (["REFUSAL", "CANCELLED"].includes(error.kind)) throw error;
        reason = [reason, id + ":" + error.kind].filter(Boolean).join(" → ");
      } finally {
        this.pending.delete(key);
      }
    }
    throw new Error("AI task unavailable: " + reason, {cause:lastFailure});
  }
}
