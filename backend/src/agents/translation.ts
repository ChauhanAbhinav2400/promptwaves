import { z } from "zod";
import { generate } from "./adapters";
import { hasAI } from "./router";
const schema = z.object({ text: z.string() }).strict();
export async function translateBriefing(text: string) {
  if (!hasAI()) throw Error("AI translation is unconfigured");
  const identifiers =
    text.match(/E-[a-f0-9]+|\b[A-Z]{2,}\b|\d+(?:\.\d+)?/g) || [];
  const r = await generate({
    role: "Hindi explanation",
    schema,
    maxTokens: 2048,
    system:
      "Translate the educational briefing into Hindi. Preserve every number, English ticker and evidence ID literally. Preserve uncertainty, assumptions and qualifications. Add no facts. Return JSON {text}.",
    input: { text },
  });
  const outputIds =
    r.data.text.match(/E-[a-f0-9]+|\b[A-Z]{2,}\b|\d+(?:\.\d+)?/g) || [];
  if (JSON.stringify(identifiers.sort()) !== JSON.stringify(outputIds.sort()))
    throw Error("Translation changed numbers or references");
  return {
    text: r.data.text,
    model: r.audit.model,
    tokens: r.audit.tokens,
    provider: r.audit.provider,
    audit: r.audit,
  };
}
