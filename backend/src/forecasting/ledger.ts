import { reliability } from "../quant/reliability";
import { randomUUID } from "node:crypto";
import type {
  Desk,
  Evidence,
  Forecast,
  Snapshot,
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
export async function research(
  d: Desk,
  s: Snapshot,
  progress: (step: string) => void,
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
  if (
    s.mode === "Authorized" &&
    Date.now() - Date.parse(s.rows.at(-1)!.date) > 5 * 86400000
  )
    throw Error("Abstained · stale market reference");
  if (previous?.fingerprint === fingerprint) {
    progress("Reused pinned commitment");
    return previous;
  }
  const last = s.rows.at(-1)!,
    q = stats(s.rows);
  if (s.mode === "Authorized" && ["HDFCBANK", "ICICIBANK"].includes(s.symbol)) {
    const keys = new Set(
      ev
        .filter(
          (e) =>
            e.source === "Filing" &&
            Date.parse(e.published) >= Date.now() - 200 * 86400000,
        )
        .map((e) => e.fact?.key)
        .filter((k) =>
          [
            "netInterestIncome",
            "netInterestMargin",
            "profit",
            "profitGrowth",
            "grossNpa",
            "netNpa",
            "capitalAdequacy",
            "depositGrowth",
            "loanGrowth",
          ].includes(k || ""),
        ),
    );
    if (keys.size < 2)
      throw Error(
        "Abstained · need two recent verified banking financial observations",
      );
  }
  if (
    q.n < 5 ||
    !ev.some((e) => ["Filing", "Exchange record"].includes(e.source)) ||
    !ev.some((e) => e.fact?.key === "baseline")
  )
    throw Error(
      "Abstained · need a filing and five completed non-overlapping windows",
    );

  const court = await debate(ev, cutoff, progress);
  if (!court.sufficient) throw Error("Judge abstained · insufficient evidence");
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
