import type { Row } from "../../../packages/shared/index.ts";
const clamp = (p: number) => Math.max(0.02, Math.min(0.98, p));
type Method = "neutral" | "frequency" | "shrinkage" | "momentum";
export function predictions(
  rows: Row[],
  end: number,
  wins: number,
  n: number,
): Record<Method, number> {
  const last = rows[end],
    prior = rows[Math.max(0, end - 20)],
    relative = last.close / prior.close - last.benchmark / prior.benchmark;
  return {
    neutral: 0.5,
    frequency: (wins + 1) / (n + 2),
    shrinkage: (wins + 10) / (n + 20),
    momentum: clamp(0.5 + Math.max(-0.1, Math.min(0.1, relative * 0.5))),
  };
}
export function reliability(rows: Row[]) {
  const methods: Method[] = ["neutral", "frequency", "shrinkage", "momentum"];
  const records: {
    end: string;
    outcome: number;
    p: Record<Method, number>;
    selected: Method;
  }[] = [];
  const losses = Object.fromEntries(methods.map((m) => [m, 0])) as Record<
    Method,
    number
  >;
  let wins = 0,
    n = 0,
    selected: Method = "neutral";
  // First 5 outcomes warm up, next 5 select a frozen method, remaining outcomes are held out.
  for (let end = 20; end < rows.length; end += 20) {
    const start = end - 20,
      prob = predictions(rows, start, wins, n);
    const a = rows[start],
      b = rows[end],
      outcome = Number(b.close / a.close > b.benchmark / a.benchmark);
    if (n >= 5 && n < 10)
      for (const m of methods) losses[m] += (prob[m] - outcome) ** 2;
    if (n === 10)
      selected = methods.reduce(
        (best, m) => (losses[m] < losses[best] ? m : best),
        "neutral",
      );
    if (n >= 10) records.push({ end: b.date, outcome, p: prob, selected });
    wins += outcome;
    n++;
  }
  const metrics = methods.map((method) => {
    const sample = records.length,
      brier = sample
        ? records.reduce((s, r) => s + (r.p[method] - r.outcome) ** 2, 0) /
          sample
        : null;
    const logLoss = sample
      ? records.reduce(
          (s, r) =>
            s -
            (r.outcome * Math.log(r.p[method]) +
              (1 - r.outcome) * Math.log(1 - r.p[method])),
          0,
        ) / sample
      : null;
    return {
      method,
      sample,
      brier,
      brierSkill: brier === null ? null : 1 - brier / 0.25,
      logLoss,
    };
  });
  const held = metrics.find((m) => m.method === selected)!;
  // Small samples never establish predictive advantage. Require >=30 independent held-out windows.
  const advantage =
    held.sample >= 30 &&
    held.brier !== null &&
    held.brier < 0.245 &&
    selected !== "neutral";
  const current = predictions(rows, rows.length - 1, wins, n);
  const probability = advantage
    ? current[selected]
    : 0.5 + (current.shrinkage - 0.5) * Math.min(0.25, n / 100);
  return {
    method: selected,
    probability,
    advantage,
    windows: n,
    heldOut: records.length,
    metrics,
    coverage: n ? records.length / n : 0,
    abstention: n < 5 ? 1 : 0,
    reliabilityBins:
      records.length >= 50
        ? [0, 0.4, 0.6].map((lo, i) => {
            const hi = [0.4, 0.6, 1.01][i],
              r = records.filter(
                (r) => r.p[selected] >= lo && r.p[selected] < hi,
              );
            return {
              from: lo,
              to: hi,
              n: r.length,
              observed: r.length
                ? r.reduce((s, v) => s + v.outcome, 0) / r.length
                : null,
            };
          })
        : [],
    reason: advantage
      ? "Held-out advantage observed; still uncertain"
      : "Predictive advantage not established; estimate strongly shrunk toward neutral",
  };
}
