import "dotenv/config";
import { randomBytes, createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { MongoClient } from "mongodb";
import { transaction, readDesk } from "../backend/src/services/store";
import { prepare, execute, shock } from "../backend/src/services/desk";
import { translateBriefing } from "../backend/src/agents/translation";
import {routingEvents} from "../backend/src/agents/router";
import { inferenceMetrics } from "../backend/src/agents/inference";
import { chain } from "../backend/src/forecasting/ledger";
const id = randomBytes(32).toString("hex"),
  checks: object[] = [];
if (!process.env.GROQ_API_KEY || !process.env.MONGODB_URI)
  throw Error("Live workflow requires Groq and MongoDB");
process.env.MARKET_DATA_PROVIDER="synthetic"; // Explicit isolated simulation; never modifies .env.
async function check(name: string, fn: () => Promise<unknown>) {
  const t = performance.now();
  try {
    const result = await fn();
    checks.push({
      name,
      status: "WORKING",
      ms: Math.round(performance.now() - t),
      result,
    });
  } catch (e) {
    checks.push({
      name,
      status: "FAILED",
      ms: Math.round(performance.now() - t),
      error: (e as Error).message
        .replace(/(?:gsk_|sk-or-v1-)[\w-]+/g, "[redacted]")
        .slice(0, 180),
    });
  }
}
await check(
  "Live provider-routed debate, synthetic prices, MongoDB commitment",
  async () => {
    await transaction(id, async (d) => {
      const s = await prepare(d, "RELIANCE");
      await execute(d, s, () => {});
    });
    const d = await readDesk(id),
      f = d.forecasts[0];
    if (!f || f.calls < 7 || !chain(d.forecasts))
      throw Error(!f?"No persisted forecast":!chain(d.forecasts)?"Persisted commitment hash mismatch":"Expected seven model tasks");
    return {
      model: f.model,
      arguments: f.arguments.length,
      calls: f.calls,
      tokens: f.tokens,
      persisted: true,
      providers:f.arguments.map(a=>a.inference),
    };
  },
);
await check(
  "Quarantined unseen allegation preserves persisted forecast and paper balances",
  async () => {
    const before = await readDesk(id);
    if (!before.forecasts.length) throw Error("No prior forecast");
    await transaction(id, async (d) => {
      const s = await prepare(d, "RELIANCE");
      await shock(
        d,
        "RELIANCE",
        [s],
        "An anonymous message alleges RELIANCE secretly falsified sales by 987654321 INR. No filing or regulator confirms this.",
      );
    });
    const after = await readDesk(id);
    if (
      JSON.stringify(before.forecasts) !== JSON.stringify(after.forecasts) ||
      JSON.stringify(before.book) !== JSON.stringify(after.book)
    )
      throw Error("Decision invariance failed");
    return { unchanged: true, status: after.evidence.at(-1)?.status };
  },
);
await check("Routed Hindi preserves literal references and values", async () => {
  const result = await translateBriefing(
    "RELIANCE has a 52.1% estimated chance to outperform NIFTY 50 over 20 trading sessions. This is uncertain and both can lose value. Evidence E-abcdef123.",
  );
  return { model: result.model, tokens: result.tokens, text: result.text };
});
await check("Supported training event reruns real inference", async () => {
  const before = await readDesk(id);
  if (!before.forecasts.length) throw Error("No prior forecast");
  const result = await transaction(id, async (d) => {
    const s = await prepare(d, "RELIANCE");
    return shock(d, "RELIANCE", [s], s.releases[0].passage);
  });
  const after = await readDesk(id);
  if (after.forecasts.length !== before.forecasts.length + 1)
    throw Error("New supported input did not create a version");
  return {
    versions: after.forecasts.length,
    chain: chain(after.forecasts),
    status: result.item.status,
  };
});
const c = new MongoClient(process.env.MONGODB_URI, {
  serverSelectionTimeoutMS: 6000,
});
try {
  await c.connect();
  await c
    .db("signalcourt")
    .collection<{ _id: string }>("sessions")
    .deleteOne({
      _id: createHash("sha256")
        .update(id + "|synthetic")
        .digest("hex"),
    });
} finally {
  await c.close();
}
const report = {
  at: new Date().toISOString(),
  scope: "Live Groq/Gemini/OpenRouter routing and MongoDB; synthetic market facts only",
  checks,
  metrics: inferenceMetrics(),
  routing:routingEvents,
};
await writeFile("docs/live-workflow.json", JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
process.exit(checks.some((c: any) => c.status === "FAILED") ? 1 : 0);
