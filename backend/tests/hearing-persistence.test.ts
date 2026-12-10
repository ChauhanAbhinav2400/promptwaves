import { afterEach, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { demo } from "../src/providers/market";
import { seedEvidence } from "../src/evidence/firewall";
import * as court from "../src/agents/court";
import { coverageFor, ResearchAbstentionError } from "../src/forecasting/ledger";
import { execute } from "../src/services/desk";
import { empty, readDesk, transaction } from "../src/services/store";

const originalDataDir = process.env.DATA_DIR;
const originalMongo = process.env.MONGODB_URI;
let temp = "";
afterEach(async () => {
  vi.restoreAllMocks();
  if (temp) await rm(temp, { recursive: true, force: true });
  temp = "";
  if (originalDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = originalDataDir;
  if (originalMongo === undefined) delete process.env.MONGODB_URI;
  else process.env.MONGODB_URI = originalMongo;
});

it("builds objective Judge coverage from eligible evidence and market history", () => {
  const s = demo("INFY"), evidence = seedEvidence(s).filter(e => e.eligible && e.fact);
  const coverage = coverageFor(s, evidence);
  expect(coverage.eligibleEvidenceCount).toBeGreaterThan(0);
  expect(coverage.historicalSampleSize).toBeGreaterThanOrEqual(5);
  expect(coverage.benchmarkAvailable).toBe(true);
  expect(coverage.objectivelySufficient).toBe(true);
  expect(coverage.baselineProbability).toBeGreaterThan(0);
  expect(coverage.verifiedFinancialFiling.present).toBe(true);
});

it("records a successful forecast hearing with its commitment reference", async () => {
  const s = demo("INFY"), d = empty();
  d.evidence = seedEvidence(s);
  const forecast = await execute(d, s, () => {}, "run-committed");
  expect(d.forecasts).toHaveLength(1);
  expect(d.hearings).toHaveLength(1);
  expect(d.hearings?.[0]).toMatchObject({ status: "committed", runId: "run-committed", forecastId: forecast.id });
});

it("persists an explicit Judge abstention without changing forecast or portfolio ledgers", async () => {
  temp = await mkdtemp(join(tmpdir(), "signalcourt-hearing-"));
  process.env.DATA_DIR = temp;
  delete process.env.MONGODB_URI;
  const id = "a".repeat(64), s = demo("INFY"), d = empty();
  d.evidence = seedEvidence(s);
  const citations = d.evidence.filter(e => e.eligible && e.fact).slice(0, 6);
  vi.spyOn(court, "debate").mockResolvedValue({
    args: ["Bull", "Bear", "Quant", "Forensic", "Bull rebuttal", "Bear rebuttal", "Judge"].map((role, i) => ({
      role,
      evidenceId: citations[i % citations.length].id,
      observation: citations[i % citations.length].passage,
      qualification: "The observed fact does not remove uncertainty.",
      kind: role === "Judge" ? "Verdict" as const : role.includes("rebuttal") ? "Challenge" as const : "Observation" as const,
      ms: 1,
    })),
    accepted: citations.map(e => e.id), sufficient: false,
    abstention: { code: "material_contradiction", explanation: "Verified records contain an unresolved material contradiction." },
    calls: 7, tokens: 0, retries: 0, rejected: 0,
  });
  const priorBook = structuredClone(d.book);
  await transaction(id, async saved => {
    saved.evidence = d.evidence;
    try { await execute(saved, s, () => {}, "run-abstained"); }
    catch (error) { expect(error).toBeInstanceOf(ResearchAbstentionError); }
  });
  const restored = await readDesk(id);
  expect(restored.hearings).toHaveLength(1);
  expect(restored.hearings?.[0].status).toBe("abstained");
  expect(restored.hearings?.[0].arguments).toHaveLength(7);
  expect(restored.hearings?.[0].abstention?.code).toBe("material_contradiction");
  expect(restored.evidence.length).toBeGreaterThan(0);
  expect(restored.forecasts).toHaveLength(0);
  expect(restored.book).toEqual(priorBook);
});

it("keeps Judge abstention schema structured and explanation-bearing", () => {
  const ids = ["evidence-one"] as [string, ...string[]];
  const schema = court.selectionSchema([
    { id: ids[0], eligible: true, status: "VERIFIED", fact: { key: "baseline" } } as never,
  ], true);
  expect(schema.safeParse({ id: ids[0], accepted: ids, qualification: "sample", sufficient: false, abstentionReason: "insufficient_history", abstentionExplanation: "Only two completed windows are available." }).success).toBe(true);
  expect(schema.safeParse({ id: ids[0], accepted: ids, qualification: "sample", sufficient: false, abstentionReason: null, abstentionExplanation: "" }).success).toBe(false);
  expect(schema.safeParse({ id: ids[0], accepted: ids, qualification: "sample", sufficient: true, abstentionReason: "insufficient_history", abstentionExplanation: "" }).success).toBe(false);
});
