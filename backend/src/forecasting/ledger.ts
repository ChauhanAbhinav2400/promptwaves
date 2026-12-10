import { reliability } from "../quant/reliability";
import { randomUUID } from "node:crypto";
import type {
  Desk,
  Argument,
  Evidence,
  Forecast,
  Snapshot,
  ResearchCoverage,
  ResearchHearing,
  AbstentionReasonCode,
} from "../../../packages/shared/index.ts";
import { digest } from "../evidence/firewall";
import { debate, modelName } from "../agents/court";
import { stats, round } from "../quant/statistics";
export const method = "aligned-price-return/reliability-2";
export const snapshotId = (s: Snapshot) =>
  digest([
    s.provider,
    s.symbol,
    s.rows,
    s.documents,
    s.releases,
    s.metadata,
    s.ohlcv,
    s.corporateActions,
  ]);
export function inputs(s: Snapshot, ev: Evidence[]) {
  return digest({
    mode: s.mode,
    symbol: s.symbol,
    source: s.ref,
    provider: s.provider,
    metadata: s.metadata,
    rows: s.rows,
    evidence: ev
      .filter((e) => e.symbol === s.symbol && e.eligible && e.fact)
      .map((e) => [e.id, e.hash, e.fact])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    policy: "decision/2",
    method,
  });
}
export function chain(records: Forecast[]) {
  const heads = new Map<string, string>();
  return records.every((f) => {
    const { hash, ...data } = f,
      ok =
        hash === digest(data) &&
        f.previousHash === (heads.get(f.symbol) || "GENESIS");
    heads.set(f.symbol, hash);
    return ok;
  });
}
export function coverageFor(s: Snapshot, ev: Evidence[]): ResearchCoverage {
  const q = stats(s.rows),
    fresh = s.rows.at(-1)!,
    filing = ev.filter(e => e.source === "Filing"),
    periods = (items: Evidence[]) => [...new Set(items.map(e => e.fact?.period).filter((x): x is string => !!x))].sort(),
    metrics: string[] = [...new Set(filing.map(e => e.fact?.key).filter((x) => !!x) as string[])].sort(),
    categories = [...new Set(ev.map(e => e.source))].sort().map(source => {
      const items = ev.filter(e => e.source === source);
      return { source, count: items.length, periods: periods(items) };
    }),
    stale = s.mode === "Authorized" && Date.now() - Date.parse(fresh.date) > 5 * 86400000,
    hasFiling = ev.some(e => ["Filing", "Exchange record"].includes(e.source)),
    hasBaseline = ev.some(e => e.fact?.key === "baseline"),
    bankMetrics = new Set(["netInterestIncome", "netInterestMargin", "profit", "profitGrowth", "grossNpa", "netNpa", "capitalAdequacy", "depositGrowth", "loanGrowth"]),
    bankRequired = s.mode === "Authorized" && ["HDFCBANK", "ICICIBANK"].includes(s.symbol),
    bankMetricCount = new Set(filing.filter(e => Date.parse(e.published) >= Date.now() - 200 * 86400000).map(e => e.fact?.key).filter(k => bankMetrics.has(k || ""))).size,
    bankCoverage = !bankRequired || bankMetricCount >= 2,
    unresolvedContradictions = [...new Map(ev.filter(e => e.fact).reduce((out, e) => {
      const key = e.fact!.key + "|" + e.fact!.period;
      const group = out.get(key) || [];
      group.push(e);
      out.set(key, group);
      return out;
    }, new Map<string, Evidence[]>())).entries()]
      .filter(([, group]) => new Set(group.map(e => e.fact!.value)).size > 1)
      .map(([key, group]) => key.replace("|", " in ") + " has differing verified values across " + group.length + " records."),
    sampleSufficient = q.n >= 5,
    benchmarkAvailable = s.rows.length >= 5 && s.rows.every(r => Number.isFinite(r.benchmark) && r.benchmark > 0);
  return {
    eligibleEvidenceCount: ev.length,
    categories,
    verifiedFinancialFiling: { present: filing.length > 0, metrics, periods: periods(filing) },
    bankingMetricCoverage: { required: bankRequired, presentCount: bankMetricCount, sufficient: bankCoverage },
    unresolvedContradictions,
    historicalSampleSize: q.n,
    baselineProbability: reliability(s.rows).probability,
    marketData: { latestDate: fresh.date, retrieved: s.retrieved, stale },
    benchmarkAvailable,
    objectivelySufficient: ev.length > 0 && hasFiling && hasBaseline && sampleSufficient && benchmarkAvailable && !stale && bankCoverage,
    limitations: [
      ...(q.n < 30 ? ["Historical sample is limited; probability estimates remain uncertain."] : []),
      ...(s.mode === "Synthetic" ? ["Market and filing data are synthetic training fixtures."] : []),
      ...(filing.length ? [] : ["No verified financial filing or exchange record is available."]),
    ],
  };
}
export class ResearchAbstentionError extends Error {
  constructor(readonly hearing: ResearchHearing, message: string) { super(message); }
}
function abstentionCode(c: ResearchCoverage): AbstentionReasonCode {
  if (!c.eligibleEvidenceCount) return "insufficient_eligible_evidence";
  if (c.marketData.stale) return "stale_market_data";
  if (!c.verifiedFinancialFiling.present) return "missing_verified_filing";
  if (c.bankingMetricCoverage.required && !c.bankingMetricCoverage.sufficient) return "missing_verified_filing";
  if (c.historicalSampleSize < 5) return "insufficient_history";
  if (!c.benchmarkAvailable) return "insufficient_history";
  return "missing_statistical_baseline";
}
export async function research(
  d: Desk,
  s: Snapshot,
  progress: (step: string) => void,
  runId: string = randomUUID(),
) {
  const start = performance.now(),
    cutoff = new Date().toISOString(),
    ev = d.evidence.filter(
      (e) =>
        e.eligible &&
        e.symbol === s.symbol &&
        e.fact &&
        e.published <= cutoff &&
        e.retrieved <= cutoff,
    );
  const fingerprint = inputs(s, ev),
    previous = d.forecasts.findLast((f) => f.symbol === s.symbol);
  if (previous?.fingerprint === fingerprint) {
    progress("Reused pinned commitment");
    return previous;
  }
  const last = s.rows.at(-1)!,
    q = stats(s.rows);
  const coverage = coverageFor(s, ev);
  const hearingBase = (args: Argument[], accepted: string[], status: "committed" | "abstained", forecastId?: string, abstention?: ResearchHearing["abstention"]): ResearchHearing => ({
    id: randomUUID(), runId, symbol: s.symbol, at: new Date().toISOString(), cutoff, status,
    evidenceIds: [...new Set(ev.map(e => e.id))], arguments: args, coverage, accepted,
    ...(forecastId ? { forecastId } : {}), ...(abstention ? { abstention } : {}),
  });
  if (!coverage.objectivelySufficient) {
    const code = abstentionCode(coverage), explanation = coverage.marketData.stale
      ? "Latest market reference is stale for the authorized research policy."
      : !coverage.verifiedFinancialFiling.present
        ? "No eligible verified financial filing or exchange record was available."
        : coverage.historicalSampleSize < 5 || !coverage.benchmarkAvailable
          ? "The aligned stock and benchmark history does not meet the minimum sample requirement."
          : !ev.some(e => e.fact?.key === "baseline")
            ? "No verified statistical probability baseline was available."
            : "Required recent banking financial coverage is incomplete.";
    progress("Research abstained · " + code);
    throw new ResearchAbstentionError(hearingBase([], [], "abstained", undefined, { code, explanation }), "Abstained · " + explanation);
  }
  const court = await debate(ev, cutoff, progress, coverage);
  if (!court.sufficient) {
    const abstention = court.abstention || { code: "judge_insufficient_support" as const, explanation: "The Judge found that the verified record does not support a conditional estimate." };
    progress("Judge abstained · " + abstention.code);
    throw new ResearchAbstentionError(hearingBase(court.args, court.accepted, "abstained", undefined, abstention), abstention.explanation);
  }
  const accepted = new Set(court.accepted);
  const factors = ev.filter(
    (e) =>
      accepted.has(e.id) &&
      ["guidance", "rate", "revenue", "relative", "news"].includes(e.fact!.key),
  );
  const adjustment = round(
    Math.max(
      -0.06,
      Math.min(
        0.06,
        factors.reduce(
          (sum, e) =>
            sum +
            e.fact!.stance *
              (["rate", "guidance"].includes(e.fact!.key) ? 0.03 : 0.01),
          0,
        ),
      ),
    ),
  );
  const reliable = reliability(s.rows);
  const p = round(
    Math.max(0.02, Math.min(0.98, reliable.probability + adjustment)),
  );
  const record: Omit<Forecast, "hash"> = {
    id: randomUUID(),
    symbol: s.symbol,
    benchmark: "NIFTY 50",
    snapshotId: snapshotId(s),
    event: "Outperform NIFTY 50 over the next 20 trading sessions",
    version: (previous?.version ?? 0) + 1,
    created: new Date().toISOString(),
    cutoff,
    marketDate: last.date,
    price: last.close,
    indexPrice: last.benchmark,
    horizon: 20,
    baseline: reliable.probability,
    reliability: reliable,
    probability: p,
    absolute: q.absolute,
    adjustment,
    stats: q,
    ids: [...accepted],
    fingerprint,
    model: [
      ...new Set(
        court.args.map((a) =>
          a.inference
            ? a.inference.provider + "/" + a.inference.model
            : modelName(),
        ),
      ),
    ].join(", "),
    method,
    previousHash: previous?.hash ?? "GENESIS",
    arguments: court.args,
    decision: {
      accepted: [...accepted],
      rejected: court.args
        .filter((a) => !accepted.has(a.evidenceId))
        .map((a) => a.evidenceId),
      support: ev
        .filter((e) => accepted.has(e.id) && e.fact!.stance > 0)
        .map((e) => e.id),
      opposition: ev
        .filter((e) => accepted.has(e.id) && e.fact!.stance < 0)
        .map((e) => e.id),
    },
    explanation:
      p >= 0.5
        ? "The balance of evidence favors relative outperformance."
        : "The balance of evidence favors relative underperformance.",
    invalidation:
      "A new filing, a change in relative momentum or a material policy announcement can change this estimate.",
    rejected: court.rejected,
    tokens: court.tokens,
    calls: court.calls,
    retries: court.retries,
    ms: Math.round(performance.now() - start),
  };
  const f = { ...record, hash: digest(record) };
  d.forecasts.push(f);
  d.hearings ??= [];
  d.hearings.push(hearingBase(court.args, [...accepted], "committed", f.id));
  progress("Forecast committed");
  return f;
}
export function settle(d: Desk, s: Snapshot) {
  for (const f of d.forecasts.filter(
    (f) => f.symbol === s.symbol && !d.settlements.some((x) => x.id === f.id),
  )) {
    const end = s.rows.filter((r) => r.date > f.marketDate)[f.horizon - 1];
    if (!end) continue;
    const ref = s.rows.find((r) => r.date === f.marketDate);
    if (!ref) continue;
    const win = end.close / ref.close > end.benchmark / ref.benchmark;
    d.settlements.push({
      id: f.id,
      date: end.date,
      win,
      brier: (f.probability - Number(win)) ** 2,
      baselineBrier: (f.baseline - Number(win)) ** 2,
    });
  }
  return d.settlements;
}
