// Compatibility exports; every production probe uses the universal router.
import { z } from "zod";
import { generate } from "./adapters";
import { hasAI, routingEvents, type ProviderId } from "./router";
export const configuredModel = () =>
  process.env.GROQ_MODEL || "openai/gpt-oss-120b";
export function structured(schema: z.ZodType, name: string) {
  if (configuredModel() !== "openai/gpt-oss-120b")
    return { type: "json_object" as const };
  const json = z.toJSONSchema(schema);
  delete json.$schema;
  return {
    type: "json_schema" as const,
    json_schema: { name, strict: true, schema: json },
  };
}
export function inferenceMetrics() {
  const attempted = routingEvents.filter((e) =>
    ["completed", "failed"].includes(e.event),
  );
  return {
    calls: attempted.length,
    failures: attempted.filter((e) => e.event === "failed").length,
    tokens: attempted.reduce((n, e) => n + (e.tokens || 0), 0),
    latencyMs: attempted.reduce((n, e) => n + e.ms, 0),
  };
}
export async function probeInference(provider?: ProviderId) {
  if (
    !hasAI() ||
    (provider && !process.env[provider.toUpperCase() + "_API_KEY"])
  )
    return { status: "UNCONFIGURED", detail: "Server credential unavailable" };
  const r = await generate({
    role: "Readiness probe",
    schema: z.object({ status: z.literal("ready") }).strict(),
    system: 'Return JSON {"status":"ready"}',
    input: { probe: true },
    maxTokens: 256,
    ...(provider ? { providers: [provider] } : {}),
  });
  return {
    status: "WORKING",
    detail:
      r.audit.provider +
      " / " +
      r.audit.model +
      " returned validated JSON" +
      (r.audit.cached ? " (cached probe)" : ""),
  };
}
