import { aiRouter } from "../agents/adapters";
import { marketRouter } from "../providers/commercial";
import { searchHealth } from "../providers/tavily";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { MongoClient } from "mongodb";
import {
  probeInference,
  inferenceMetrics,
  configuredModel,
} from "../agents/inference";
import { sourceHeadlines } from "../providers/investigation";
import { companyFiling } from "../providers/sec";
import { snapshot } from "../providers/market";
import { parsePdf } from "../security/documents";
import { chain } from "../forecasting/ledger";
import { readDesk } from "./store";
async function deadline<T>(work: Promise<T>, ms: number) {
  let timer: ReturnType<typeof setTimeout>;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Error("Check deadline exceeded")), ms);
        timer.unref();
      }),
    ]);
  } finally {
    clearTimeout(timer!);
  }
}
export type Check = {
  name: string;
  status: string;
  detail: string;
  ms: number;
};
export async function readiness(session?: string) {
  const checks: Check[] = [];
  async function check(
    name: string,
    task: () => Promise<{ status: string; detail: string }>,
  ) {
    const t = performance.now();
    try {
      checks.push({
        name,
        ...(await deadline(task(), 70000)),
        ms: Math.round(performance.now() - t),
      });
    } catch {
      checks.push({
        name,
        status: "FAILED",
        detail:
          "Check failed. Inspect server configuration and provider availability.",
        ms: Math.round(performance.now() - t),
      });
    }
  }
  await Promise.all([
    ...(["groq", "gemini", "openrouter"] as const).map((p) =>
      check(p, () => probeInference(p)),
    ),
    check("MongoDB", async () => {
      if (!process.env.MONGODB_URI)
        return {
          status: "UNCONFIGURED",
          detail: "Session files are active. MONGODB_URI is empty.",
        };
      const c = new MongoClient(process.env.MONGODB_URI, {
        serverSelectionTimeoutMS: 6000,
        connectTimeoutMS: 5000,
        socketTimeoutMS: 5000,
      });
      const id = randomUUID();
      try {
        await c.connect();
        const coll = c
          .db("signalcourt")
          .collection<{ _id: string; created: Date }>("diagnostics");
        await coll.insertOne({ _id: id, created: new Date() });
        const found = await coll.findOne({ _id: id });
        if (!found) throw Error("Readback failed");
        await coll.deleteOne({ _id: id });
        return {
          status: "WORKING",
          detail: "Inserted, read and removed an isolated probe record",
        };
      } finally {
        await c.close();
      }
    }),
    check("Market data", async () => {
      const s = await snapshot("RELIANCE");
      return {
        status: s.mode === "Synthetic" ? "DEGRADED" : "WORKING",
        detail: s.provider + " · last session " + s.rows.at(-1)!.date,
      };
    }),
    ...(["RBI", "SEBI", "NSE"] as const).map((name) =>
      check(name + " connector", async () => {
        if (name === "NSE" && process.env.NSE_LICENSE_CONFIRMED !== "true")
          return {
            status: "PERMISSION REQUIRED",
            detail: "NSE use is disabled pending authorization",
          };
        const rows = await sourceHeadlines(name);
        return {
          status: "WORKING",
          detail: rows.length + " linked feed items parsed",
        };
      }),
    ),
    check("Financial filing", async () => {
      if (!process.env.SEC_USER_AGENT)
        return { status: "UNCONFIGURED", detail: "SEC_USER_AGENT is empty" };
      const doc = await companyFiling("INFY");
      return {
        status: doc ? "WORKING" : "DEGRADED",
        detail: doc
          ? "Retrieved Infosys annual XBRL record"
          : "No matching filing record retrieved",
      };
    }),
    check("PDF processing", async () => {
      const text = await parsePdf(
        await readFile("fixtures/training-filing.pdf"),
      );
      return {
        status: text.includes("RELIANCE") ? "WORKING" : "FAILED",
        detail: "Local PDF extraction probe",
      };
    }),
  ]);
  for (const m of marketRouter.status())
    checks.push({
      name: m.provider,
      status: !m.configured
        ? "UNCONFIGURED"
        : !m.permitted
          ? "PERMISSION REQUIRED"
          : m.lastError
            ? "DEGRADED"
            : m.lastSuccess
              ? "WORKING"
              : "NOT CHECKED",
      detail:
        m.capabilities.join(", ") +
        (m.lastSuccess ? " · last success " + m.lastSuccess : ""),
      ms: m.ms || 0,
    });
  checks.push({
    name: "Tavily discovery",
    status: !searchHealth.configured()
      ? "UNCONFIGURED"
      : searchHealth.lastError
        ? "DEGRADED"
        : searchHealth.lastSuccess
          ? "WORKING"
          : "NOT CHECKED",
    detail:
      searchHealth.lastError ||
      searchHealth.lastSuccess ||
      "No search performed in this process; configuration alone is not a successful probe",
    ms: searchHealth.ms,
  });
  checks.push({
    name: "Active model",
    status: checks.find((c) => c.name === "groq")?.status || "UNCONFIGURED",
    detail: aiRouter
      .health()
      .map((a) => a.provider + ": " + a.model)
      .join(" → "),
    ms: 0,
  });
  if (!session)
    checks.push({
      name: "Forecast persistence",
      status: "DEGRADED",
      detail:
        "No browser session supplied. See docs/live-workflow.json for the isolated persisted commitment probe.",
      ms: 0,
    });
  checks.push({
    name: "Data usage authorization",
    status: marketRouter.status().some((p) => p.permitted)
      ? "PARTIAL"
      : "PERMISSION REQUIRED",
    detail:
      "Operator must establish permission for external judging, forecasts and prize competition. An environment flag records an assertion.",
    ms: 0,
  });
  if (session)
    await check("Forecast persistence", async () => {
      const d = await readDesk(session);
      return {
        status:
          d.forecasts.length && chain(d.forecasts) ? "WORKING" : "DEGRADED",
        detail: d.forecasts.length + " stored commitments inspected",
      };
    });
  try {
    const r = JSON.parse(await readFile("docs/test-results.json", "utf8"));
    for (const name of [
      "Citation validation",
      "Evidence firewall",
      "Portfolio risk engine",
      "Market Shock pipeline",
    ])
      checks.push({
        name,
        status: r.success ? "WORKING" : "FAILED",
        detail:
          "Recorded fixture suite · " +
          r.numPassedTests +
          " passed / " +
          r.numFailedTests +
          " failed · " +
          new Date(r.startTime).toISOString(),
        ms: 0,
      });
  } catch {
    checks.push({
      name: "Recorded tests",
      status: "UNCONFIGURED",
      detail:
        "Generate docs/test-results.json with npm test -- --reporter=json --outputFile=docs/test-results.json",
      ms: 0,
    });
  }
  return {
    at: new Date().toISOString(),
    model: configuredModel(),
    checks,
    metrics: inferenceMetrics(),
    routing: aiRouter.health(),
    market: marketRouter.status(),
  };
}
