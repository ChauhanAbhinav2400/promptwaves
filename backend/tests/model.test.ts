import { it, expect, vi, afterEach } from "vitest";
import { debate, semantic } from "../src/agents/court";
import { seedEvidence } from "../src/evidence/firewall";
import { demo } from "../src/providers/market";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it("uses separate model requests, challenges, validated dispositions and measured usage (mock transport)", async () => {
  vi.stubEnv("GROQ_API_KEY", "local-test-placeholder");
  vi.stubEnv("GROQ_MODEL", "fixture-model");
  const evidence = seedEvidence(demo("INFY")),
    ids = evidence.map((e) => e.id);
  const prompts: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, opts: RequestInit) => {
      if (String(url).endsWith("/models"))
        return Response.json({ data: [{ id: "fixture-model" }] });
      const body = JSON.parse(String(opts.body)),
        sys = body.messages[0].content as string,
        ctx = JSON.parse(body.messages[1].content);
      prompts.push(sys);
      const e = ctx.opponents?.length
        ? evidence.find((e) => e.id === ctx.opponents[0].id)!
        : evidence.find(e=>e.id===ctx.evidence[0].id)!;
      const choice = {
        id: e.id,
        key: e.fact!.key,
        qualification: "sample",
        sufficient: true,
        ...(sys.startsWith("Weigh") ? { accepted: [e.id] } : {}),
      };
      return Response.json({
        choices: [{ message: { content: JSON.stringify(choice) } }],
        usage: { total_tokens: 11 },
      });
    }),
  );
  const result = await debate(evidence, new Date().toISOString(), () => {});
  expect(new Set(prompts).size).toBe(7);
  expect(result.calls).toBe(7);
  expect(result.tokens).toBe(77);
  expect(result.args.every((a) => ids.includes(a.evidenceId))).toBe(true);
});
it("stops an invalid model output after bounded retries", async () => {
  vi.stubEnv("GROQ_API_KEY", "local-test-placeholder");
  vi.stubEnv("GROQ_MODEL", "bad-fixture");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      String(url).endsWith("/models")
        ? Response.json({ data: [{ id: "bad-fixture" }] })
        : Response.json({ choices: [{ message: { content: "{}" } }] }),
    ),
  );
  await expect(
    debate(seedEvidence(demo("TCS")), new Date().toISOString(), () => {}),
  ).rejects.toThrow(/failed validated/);
});
it("isolates semantic classification and excludes suspicious content", async () => {
  vi.stubEnv("GROQ_API_KEY", "local-test-placeholder");
  vi.stubEnv("GROQ_MODEL", "semantic-fixture");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, opts: RequestInit) => {
      if (String(url).endsWith("/models"))
        return Response.json({ data: [{ id: "semantic-fixture" }] });
      const b = JSON.parse(String(opts.body));
      expect(b.tools).toBeUndefined();
      expect(JSON.parse(b.messages[1].content)).toEqual({
        untrusted: "Example document",
      });
      return Response.json({
        choices: [{ message: { content: '{"category":"suspicious"}' } }],
      });
    }),
  );
  expect(await semantic("Example document")).toEqual([
    "Semantic review flagged suspicious",
  ]);
});
