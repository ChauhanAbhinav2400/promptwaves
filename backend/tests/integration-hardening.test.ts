import { it, expect, vi, afterEach } from "vitest";
import { z } from "zod";
import { structured, probeInference } from "../src/agents/inference";
import { translateBriefing } from "../src/agents/translation";
import { alignPrices } from "../src/providers/nse";
import { createApp } from "../src/routes/api";
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("uses supported strict structured output for the requested model", () => {
  vi.stubEnv("GROQ_MODEL", "openai/gpt-oss-120b");
  const r = structured(z.object({ value: z.number() }).strict(), "probe");
  expect(r.type).toBe("json_schema");
  if (r.type === "json_schema") {
    expect(r.json_schema.strict).toBe(true);
    expect(r.json_schema.schema.additionalProperties).toBe(false);
    expect(r.json_schema.schema.required).toEqual(["value"]);
  }
});
it("reports missing inference credentials without a network call", async () => {
  vi.stubEnv("GROQ_API_KEY", "");
  const f = vi.fn();
  vi.stubGlobal("fetch", f);
  expect((await probeInference()).status).toBe("UNCONFIGURED");
  expect(f).not.toHaveBeenCalled();
});
it("rejects Hindi translations that change financial numbers", async () => {
  vi.stubEnv("GROQ_API_KEY", "test-only");
  vi.stubEnv("GROQ_MODEL", "fixture");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url) => String(url).endsWith("/models")?Response.json({data:[{id:"fixture"}]}):
      Response.json({
        choices: [
          {
            message: { content: JSON.stringify({ text: "INFY 99% E-abcdef" }) },
          },
        ],
      }),
    ),
  );
  await expect(translateBriefing("INFY 50% E-abcdef")).rejects.toThrow(
    "changed numbers",
  );
});
it("retains exact source volume while aligning common sessions", () => {
  const rows = [{ date: "2026-12-01", close: 10, volume: 1234 }];
  expect(alignPrices(rows, [{ date: "2026-12-01", close: 20 }], [])).toEqual([
    { date: "2026-12-01", close: 10, benchmark: 20, volume: 1234 },
  ]);
});
it("requires an access gate before exposing inference in production", () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("GROQ_API_KEY", "test-only");
  vi.stubEnv("JUDGE_ACCESS_CODE", "");
  expect(() => createApp()).toThrow("JUDGE_ACCESS_CODE");
});
