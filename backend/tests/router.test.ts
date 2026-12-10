import { it, expect, vi, afterEach } from "vitest";
import { z } from "zod";
import {
  AIRouter,
  ProviderError,
  type Adapter,
  type ProviderId,
} from "../src/agents/router";
afterEach(() => vi.unstubAllEnvs());
const task = {
  role: "Bear",
  system: "Choose a fact",
  input: { ids: ["E-1"] },
  schema: z.object({ sufficient: z.boolean() }).strict(),
};
function adapter(id: ProviderId, fn?: Adapter["generate"]): Adapter {
  return {
    id,
    model: () => id + "-test",
    configured: () => true,
    freeEligible: () => true,
    generate:
      fn ||
      vi.fn(async () => ({
        content: '{"sufficient":true}',
        model: id + "-actual",
        requestId: id + "-request",
        tokens: 12,
      })),
  };
}
it.each([
  "RATE_LIMIT",
  "TIMEOUT",
  "AUTH",
  "BILLING",
  "MODEL_UNAVAILABLE",
  "CONTRACT",
  "PROVIDER",
] as const)("routes %s to the next eligible provider", async (kind) => {
  const a = adapter("groq", async () => {
      throw new ProviderError(kind);
    }),
    b = adapter("gemini"),
    r = new AIRouter([a, b]);
  const out = await r.generate(task);
  expect(out.audit.provider).toBe("gemini");
  expect(out.audit.model).toBe("gemini-actual");
  expect(out.audit.fallbackReason).toContain(kind);
});
it("uses OpenRouter only after both primary providers fail", async () => {
  const fail = async () => {
    throw new ProviderError("AUTH");
  };
  expect(
    (
      await new AIRouter([
        adapter("groq", fail),
        adapter("gemini", fail),
        adapter("openrouter"),
      ]).generate(task)
    ).audit.provider,
  ).toBe("openrouter");
});
it("does not change provider to reverse a valid abstention", async () => {
  const b = adapter("gemini");
  const r = new AIRouter([
    adapter("groq", async () => ({
      content: '{"sufficient":false}',
      model: "g",
      requestId: "r",
    })),
    b,
  ]);
  expect((await r.generate(task)).data.sufficient).toBe(false);
  expect(b.generate).not.toHaveBeenCalled();
});
it("does not change provider to reverse a refusal", async () => {
  const b = adapter("gemini");
  const r = new AIRouter([
    adapter("groq", async () => ({
      content: "",
      refusal: true,
      model: "g",
      requestId: "r",
    })),
    b,
  ]);
  await expect(r.generate(task)).rejects.toThrow("REFUSAL");
  expect(b.generate).not.toHaveBeenCalled();
});
it("rejects all-provider failures and never creates local AI success", async () => {
  await expect(
    new AIRouter([
      adapter("groq", async () => {
        throw new ProviderError("AUTH");
      }),
    ]).generate(task),
  ).rejects.toThrow("unavailable");
});
it("opens on quota errors, respects Retry-After and recovers half-open", async () => {
  let now = 100000,
    fail = true;
  const fn = vi.fn(async () => {
    if (fail) throw new ProviderError("RATE_LIMIT", 120000);
    return { content: '{"sufficient":true}', model: "g", requestId: "r" };
  });
  const r = new AIRouter([adapter("groq", fn)], () => now);
  await expect(r.generate(task)).rejects.toThrow();
  await expect(r.generate(task)).rejects.toThrow();
  expect(fn).toHaveBeenCalledTimes(1);
  now += 120001;
  fail = false;
  expect((await r.generate(task)).data.sufficient).toBe(true);
  expect(r.health()[0].circuit).toBe("CLOSED");
});
it("coalesces duplicates and does not reuse after context changes", async () => {
  const a = adapter("groq"),
    r = new AIRouter([a]);
  await Promise.all([
    r.generate({ ...task, context: { cutoff: "a" } }),
    r.generate({ ...task, context: { cutoff: "a" } }),
  ]);
  expect(a.generate).toHaveBeenCalledTimes(1);
  await r.generate({ ...task, context: { cutoff: "b" } });
  expect(a.generate).toHaveBeenCalledTimes(2);
});
it("keeps a completed Bull task when Bear fails over", async () => {
  const a = adapter("groq", async (t) => {
    if (t.role === "Bear") throw new ProviderError("RATE_LIMIT");
    return { content: '{"sufficient":true}', model: "g", requestId: "r" };
  });
  const r = new AIRouter([a, adapter("gemini")]);
  const bull = await r.generate({ ...task, role: "Bull" });
  await r.generate(task);
  expect((await r.generate({ ...task, role: "Bull" })).audit.requestId).toBe(
    bull.audit.requestId,
  );
});
it("enforces free-only permission and estimated token budget", async () => {
  vi.stubEnv("GROQ_TPM", "1");
  const r = new AIRouter([adapter("groq")]);
  await expect(r.generate(task)).rejects.toThrow("RATE_LIMIT");
  const a = adapter("gemini");
  a.freeEligible = () => false;
  await expect(new AIRouter([a]).generate(task)).rejects.toThrow("PERMISSION");
});
it("coalesced callers both receive fallback after the shared primary fails", async () => {
  const a = adapter("groq", async () => {
      await new Promise((ok) => setTimeout(ok, 20));
      throw new ProviderError("RATE_LIMIT");
    }),
    b = adapter("gemini"),
    r = new AIRouter([a, b]);
  const out = await Promise.all([r.generate(task), r.generate(task)]);
  expect(out.every((v) => v.audit.provider === "gemini")).toBe(true);
  expect(b.generate).toHaveBeenCalledTimes(1);
});
it("waits briefly for a concurrency slot without spending backup quota", async () => {
  vi.stubEnv("GROQ_CONCURRENCY", "1");
  const a = adapter("groq", async () => {
      await new Promise((ok) => setTimeout(ok, 50));
      return { content: '{"sufficient":true}', model: "g", requestId: "r" };
    }),
    b = adapter("gemini"),
    r = new AIRouter([a, b]);
  const out = await Promise.all([
    r.generate({ ...task, role: "Bull" }),
    r.generate(task),
  ]);
  expect(out.every((v) => v.audit.provider === "groq")).toBe(true);
  expect(b.generate).not.toHaveBeenCalled();
});
it("honors pre-request cancellation without provider calls", async () => {
  const a = adapter("groq"),
    c = new AbortController();
  c.abort();
  await expect(
    new AIRouter([a]).generate({ ...task, signal: c.signal }),
  ).rejects.toThrow("CANCELLED");
  expect(a.generate).not.toHaveBeenCalled();
});
it("caps a stalled provider and preserves time for fallback", async () => {
  vi.stubEnv("AI_PROVIDER_TIMEOUT_MS", "25");
  const stalled = adapter(
    "groq",
    async (_task, signal) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason), {
          once: true,
        });
      }),
  );
  const out = await new AIRouter([stalled, adapter("openrouter")]).generate(
    task,
  );
  expect(out.audit.provider).toBe("openrouter");
  expect(out.audit.fallbackReason).toContain("groq:TIMEOUT");
});
it("queues local token pressure until the next window without falling back", async () => {
  vi.stubEnv("GROQ_TPM", "2000");
  const a=adapter("groq"), b=adapter("openrouter"), r=new AIRouter([a,b]);
  r.states.set("groq",{active:0,window:Date.now()-59900,requests:1,tokens:1900,failures:0,openUntil:0,halfOpen:false});
  const queued=vi.fn();
  const out=await r.generate({...task,onQueue:queued});
  expect(out.audit.provider).toBe("groq");
  expect(queued).toHaveBeenCalled();
  expect(b.generate).not.toHaveBeenCalled();
  expect(r.states.get("groq")?.failures).toBe(0);
});
it("retains field types and supplies a bounded schema correction without response bodies", async () => {
  let calls=0;const systems:string[]=[];
  const a=adapter("openrouter",async(t)=>{systems.push(t.system);return {content:++calls===1?'{"sufficient":"private-response-text"}':'{"sufficient":true}',model:"actual-free",requestId:"r",tokens:10}});
  const out=await new AIRouter([a]).generate({...task,providers:["openrouter"]});
  expect(calls).toBe(2);
  expect(systems[1]).toContain("sufficient");
  expect(systems[1]).not.toContain("private-response-text");
  expect(out.audit.diagnostics?.issues[0]).toMatchObject({path:"sufficient",receivedType:"string"});
});
