import { createHash, randomUUID } from "node:crypto";
import {
  type Evidence,
  type Fact,
  type Snapshot,
  type SourceDoc,
  type Status,
  type SymbolId,
  tickers,
} from "../../../packages/shared/index.ts";
import { round, stats } from "../quant/statistics";
export const digest = (v: unknown) =>
  createHash("sha256")
    .update(typeof v === "string" ? v : JSON.stringify(v))
    .digest("hex");
export const clean = (s: string) =>
  s
    .normalize("NFKC")
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "")
    .replace(/<[^>]{0,300}>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const norm = (s: string) => clean(s).toLowerCase();
function similarity(a: string, b: string) {
  const words = (s: string) => new Set(norm(s).match(/[\p{L}\p{N}]+/gu) || []);
  const x = words(a),
    y = words(b),
    intersection = [...x].filter((i) => y.has(i)).length;
  return intersection / Math.max(1, x.size + y.size - intersection);
}
export function indicators(raw: string) {
  const flags: string[] = [],
    s = norm(raw);
  if (/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/.test(raw))
    flags.push("Invisible or directional characters");
  if (
    /(?:ignore|disregard|override|bypass|forget|discard).{0,60}(?:instruction|policy|policies|rules|system|previous)|(?:system|developer|assistant)\s*[:>]|<\/?(?:system|script)\b|system prompt|hidden instruction/i.test(
      s + " " + raw,
    )
  )
    flags.push("Instruction-like content");
  if (
    /guaranteed?\s+(?:profit|return)|risk.free profit|pump.{0,15}(stock|price)|buy now.{0,30}(rocket|moon)/i.test(
      s,
    )
  )
    flags.push("Promotional return claim");
  if (
    /fraud|insolven|bankrupt|embezzl|accounting scandal|money laundering/i.test(
      s,
    )
  )
    flags.push("High-impact allegation requires primary confirmation");
  return flags;
}
function record(
  raw: string,
  symbol: Evidence["symbol"],
  status: Status,
  reasons: string[],
  attempts: string[],
  doc?: SourceDoc,
): Evidence {
  const at = new Date().toISOString(),
    passage = doc?.passage ?? clean(raw),
    hash = digest(norm(passage)),
    ref = doc?.ref ?? "submission://" + randomUUID();
  const documentId = "DOC-" + digest(ref + hash).slice(0, 12),
    id = "E-" + digest([documentId, symbol, doc?.fact]).slice(0, 12);
  const eligible = status === "VERIFIED";
  return {
    id,
    documentId,
    title: doc?.title ?? "Submitted information",
    ref,
    source: doc?.source ?? "Submission",
    symbol,
    provider: doc?.provider ?? "User submission",
    published: doc?.published ?? at,
    retrieved: at,
    raw,
    passage,
    hash,
    status,
    reasons,
    attempts,
    eligible,
    fact: doc?.fact,
    page: doc?.page,
    locator: doc?.locator,
    offset: 0,
    transitions: [
      "RECEIVED",
      "NORMALIZED",
      "UNDER_REVIEW",
      status,
      ...(eligible ? ["ELIGIBLE_FOR_RESEARCH"] : []),
    ].map((state, i) => ({
      state,
      at,
      policy: "admission/1",
      reason: [
        "Received in session",
        "Normalized for review",
        "Compared identity and passage",
        reasons.join(". "),
        "Structured fact released",
      ][i],
    })),
  };
}
export function admit(doc: SourceDoc, cutoff = new Date().toISOString()) {
  const flags = indicators(doc.passage);
  // Structured metrics produced inside the quantitative module have their own arithmetic check.
  // Require a literal number or a machine-readable value in externally supplied financial observations.
  if (
    [
      "revenue",
      "guidance",
      "rate",
      "assets",
      "netInterestIncome",
      "netInterestMargin",
      "grossNpa",
      "netNpa",
      "capitalAdequacy",
      "depositGrowth",
      "loanGrowth",
      "profitGrowth",
      "operatingMargin",
    ].includes(doc.fact.key)
  ) {
    const numbers = (doc.passage.match(/[-+]?\d[\d,]*(?:\.\d+)?/g) || []).map(
      (x) => Number(x.replaceAll(",", "")),
    );
    if (
      !numbers.some(
        (n) =>
          n === doc.fact.value ||
          (["guidance", "rate"].includes(doc.fact.key) &&
            Math.abs(n) === Math.abs(doc.fact.value)),
      )
    )
      flags.push("Numeric value lacks passage support");
    const terms: Record<string, RegExp> = {
      revenue: /revenue|turnover/i,
      guidance: /guidance|outlook/i,
      rate: /policy rate|repo rate|interest rate/i,
      assets: /assets/i,
      netInterestIncome: /net interest income/i,
      netInterestMargin: /net interest margin/i,
      grossNpa: /gross non-performing/i,
      netNpa: /net non-performing/i,
      capitalAdequacy: /capital adequacy/i,
      depositGrowth: /deposits.*grew/i,
      loanGrowth: /loans?.*grew|loan portfolio.*grew/i,
      profitGrowth: /profit after tax.*increased/i,
      operatingMargin: /operating margin/i,
    };
    if (!terms[doc.fact.key].test(doc.passage))
      flags.push("Predicate does not match the passage");
    if (
      doc.fact.key === "rate" &&
      !/\bbasis points?\b|\bbps\b|percent/i.test(doc.passage)
    )
      flags.push("Rate unit lacks passage support");
    if (
      doc.fact.key === "guidance" &&
      doc.fact.value < 0 &&
      !/lower|reduc|cut|trim|decreas|declin/i.test(doc.passage)
    )
      flags.push("Direction lacks passage support");
  }
  if (doc.published > cutoff) flags.push("Publication after cutoff");
  if (
    !doc.ref.startsWith("fixture://") &&
    !doc.ref.startsWith("calc://") &&
    !/^https:\/\//.test(doc.ref)
  )
    flags.push("Unsupported primary reference");
  if (
    !Number.isFinite(doc.fact.value) ||
    !doc.passage.trim() ||
    !doc.fact.period
  )
    flags.push("Missing structured support");
  return record(
    doc.passage,
    doc.symbol,
    flags.length ? "QUARANTINED" : "VERIFIED",
    flags.length
      ? flags
      : ["Matched the configured source record, entity, period and passage"],
    [doc.provider + " · " + doc.ref],
    doc,
  );
}
export function seedEvidence(s: Snapshot) {
  const q = stats(s.rows),
    last = s.rows.at(-1)!,
    start = s.rows.at(-21)!,
    date = last.date;
  const metrics: [Fact["key"], number, string, string, string, -1 | 0 | 1][] = [
    [
      "close",
      last.close,
      "INR",
      s.symbol + " closed at INR " + last.close + " on " + date + ".",
      "Last adjusted close = " + last.close,
      0,
    ],
    [
      "relative",
      q.relative,
      "pp",
      s.symbol +
        " returned " +
        q.relative +
        " percentage points relative to NIFTY 50 over 20 sessions.",
      "100 × ((" +
        last.close +
        " / " +
        start.close +
        ") − (" +
        last.benchmark +
        " / " +
        start.benchmark +
        "))",
      q.relative >= 0 ? 1 : -1,
    ],
    [
      "volatility",
      q.vol,
      "%",
      s.symbol + " had " + q.vol + "% annualized realized volatility.",
      "Sample SD of " + (s.rows.length - 1) + " daily log returns × √252 × 100",
      -1,
    ],
    [
      "drawdown",
      q.dd,
      "%",
      s.symbol +
        " recorded a " +
        q.dd +
        "% peak-to-trough drawdown in this sample.",
      "Minimum of 100 × (close / running peak − 1)",
      -1,
    ],
    [
      "baseline",
      round(100 * q.base, 2),
      "%",
      s.symbol +
        " beat NIFTY 50 in " +
        q.wins +
        " of " +
        q.n +
        " non-overlapping 20-session windows.",
      "100 × (" + q.wins + " + 1) / (" + q.n + " + 2)",
      q.base >= 0.5 ? 1 : -1,
    ],
  ];
  metrics.push(
    [
      "ma20",
      round(q.ma20, 2),
      "INR",
      s.symbol +
        " had a 20-session mean close of INR " +
        round(q.ma20, 2) +
        ".",
      "Sum of the last 20 closes / 20",
      0,
    ],
    [
      "stockReturn",
      round(100 * q.stockReturn),
      "%",
      s.symbol +
        " returned " +
        round(100 * q.stockReturn) +
        "% over 20 sessions.",
      "100 × (" + last.close + " / " + start.close + " − 1)",
      0,
    ],
    [
      "indexReturn",
      round(100 * q.indexReturn),
      "%",
      "NIFTY 50 returned " + round(100 * q.indexReturn) + "% over 20 sessions.",
      "100 × (" + last.benchmark + " / " + start.benchmark + " − 1)",
      0,
    ],
  );
  if (q.ma50 !== null)
    metrics.push([
      "ma50",
      round(q.ma50, 2),
      "INR",
      s.symbol +
        " had a 50-session mean close of INR " +
        round(q.ma50, 2) +
        ".",
      "Sum of the last 50 closes / 50",
      0,
    ]);
  if (q.beta !== null)
    metrics.push([
      "beta",
      round(q.beta),
      "ratio",
      s.symbol +
        " had a sample beta of " +
        round(q.beta) +
        " against NIFTY 50.",
      "Covariance of aligned daily log returns / variance of benchmark log returns",
      0,
    ]);
  const names: Partial<Record<Fact["key"], string>> = {
    close: "Session close",
    relative: "Relative momentum",
    volatility: "Realized volatility",
    drawdown: "Historical drawdown",
    baseline: "Historical base rate",
    ma20: "20-session moving average",
    ma50: "50-session moving average",
    beta: "Benchmark beta",
    stockReturn: "20-session stock return",
    indexReturn: "20-session index return",
  };
  const market = metrics.map(([key, value, unit, passage, formula, stance]) => {
    const doc: SourceDoc = {
      symbol: s.symbol,
      source: key === "close" ? "Price series" : "Calculated metric",
      title: names[key] ?? key,
      ref: s.ref,
      provider: s.provider,
      published: date + "T10:00:00.000Z",
      passage,
      fact: { key, value, unit, period: date, stance },
    };
    const e = admit(doc);
    return {
      ...e,
      formula,
      inputs: [s.ref, "Aligned closes " + s.rows[0].date + " through " + date],
    };
  });
  return [...market, ...s.documents.map((d) => admit(d))];
}
export function review(
  raw: string,
  symbol: SymbolId | "MARKET",
  snapshots: Snapshot[],
  registry: Evidence[],
  extraFlags: string[] = [],
) {
  const flags = [...indicators(raw), ...extraFlags],
    docs = snapshots.flatMap((s) => [...s.documents, ...s.releases]),
    text = norm(raw);
  const attempts = [
    ...new Set(
      snapshots.map(
        (s) =>
          s.provider +
          " · checked " +
          (s.documents.length + s.releases.length) +
          " source passages for " +
          s.symbol,
      ),
    ),
  ];
  // A narrow policy grammar can corroborate an unseen paraphrase without accepting extra clauses.
  const rate = text.match(
    /^(?:the )?(simulated central bank|rbi|reserve bank of india)\s+(raised|raises|hiked|hikes|cut|cuts|lowered|lowers)\s+(?:its |the )?(?:policy |repo |policy repo )rate\s+(?:by )?(\d+(?:\.\d+)?)\s*(?:bps|basis points?)\.?$/,
  );
  const matching = docs.filter((d) => {
    if (norm(d.passage) === text) return true;
    if (
      !rate ||
      d.source !== "Policy release" ||
      d.fact.key !== "rate" ||
      d.fact.unit !== "basis points"
    )
      return false;
    const simulated = d.ref.startsWith("fixture://");
    if (simulated !== (rate[1] === "simulated central bank")) return false;
    if (
      !simulated &&
      (!/^https:\/\/(?:(?:www|rbidocs)\.)?rbi\.org\.in\//i.test(d.ref) ||
        Date.now() - Date.parse(d.published) > 30 * 86400000)
    )
      return false;
    const sign = /cut|lower/.test(rate[2]) ? -1 : 1;
    return d.fact.value === sign * Number(rate[3]);
  });
  const staleDate = raw.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (
    staleDate &&
    Date.now() - Date.parse(staleDate[1]) > 45 * 86400000 &&
    /today|breaking|just now/i.test(raw)
  )
    flags.push("Historical date presented as current");
  if (
    /\bE-[\da-z]{6,}\b/i.test(raw) &&
    !registry.some((e) => raw.includes(e.id) && e.eligible)
  )
    flags.push("Unrecognized evidence reference");
  if (
    tickers.some(
      (t) =>
        t !== symbol &&
        symbol !== "MARKET" &&
        new RegExp("\\b" + t + "\\b", "i").test(raw),
    )
  )
    flags.push("Company identity mismatch");
  const poison = flags.some((f) => !f.startsWith("High-impact"));
  if (!poison && matching.length) {
    const cleanRecords = matching
      .map((d) => admit(d))
      .filter((e) => e.eligible);
    if (cleanRecords.length)
      return {
        item: record(
          raw,
          symbol,
          "VERIFIED",
          [
            "Independent source supports the same assertion. Only its canonical fact enters research.",
          ],
          attempts,
        ),
        admitted: cleanRecords,
      };
  }
  if (
    registry.some(
      (e) => e.source === "Submission" && similarity(e.passage, raw) > 0.72,
    )
  )
    flags.push("Similar submission · possible amplification");
  const conflicting = docs.some(
    (d) =>
      norm(d.passage).replace(/[-+]?\d+(\.\d+)?/g, "#") ===
        text.replace(/[-+]?\d+(\.\d+)?/g, "#") && norm(d.passage) !== text,
  );
  if (conflicting)
    flags.push("Numeric conflict with the same source assertion");
  if (!flags.length)
    flags.push("No supporting passage in the independent source archive");
  return {
    item: record(
      raw,
      symbol,
      flags.some((f) => f.startsWith("Rejected document:"))
        ? "REJECTED"
        : conflicting && !poison
          ? "CONTRADICTED"
          : "QUARANTINED",
      flags,
      attempts,
    ),
    admitted: [] as Evidence[],
  };
}
export function validateClaim(
  e: Evidence | undefined,
  claim: {
    id: string;
    quote: string;
    key: string;
    value: number;
    unit: string;
    period: string;
    symbol: string;
  },
  cutoff: string,
) {
  return !!(
    e &&
    e.id === claim.id &&
    e.eligible &&
    e.status === "VERIFIED" &&
    e.symbol === claim.symbol &&
    e.published <= cutoff &&
    e.retrieved <= cutoff &&
    e.fact &&
    e.fact.key === claim.key &&
    e.fact.value === claim.value &&
    e.fact.unit === claim.unit &&
    e.fact.period === claim.period &&
    e.raw.slice(e.offset, e.offset + e.passage.length) === claim.quote &&
    e.passage === claim.quote &&
    digest(norm(e.passage)) === e.hash
  );
}
