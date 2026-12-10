import { z } from "zod";
export const tickers = [
  "RELIANCE",
  "TCS",
  "INFY",
  "HDFCBANK",
  "ICICIBANK",
  "ITC",
] as const;
export const symbolSchema = z.enum(tickers);
export type SymbolId = z.infer<typeof symbolSchema>;
export const companies: Record<SymbolId, { name: string; sector: string }> = {
  RELIANCE: { name: "Reliance Industries", sector: "Energy" },
  TCS: { name: "Tata Consultancy Services", sector: "Technology" },
  INFY: { name: "Infosys", sector: "Technology" },
  HDFCBANK: { name: "HDFC Bank", sector: "Financials" },
  ICICIBANK: { name: "ICICI Bank", sector: "Financials" },
  ITC: { name: "ITC Limited", sector: "Consumer staples" },
};
export const iso = z.iso.datetime();
export const rowSchema = z
  .object({
    date: z.iso.date(),
    close: z.number().positive(),
    benchmark: z.number().positive(),
    volume: z.number().nonnegative().optional(),
  })
  .strict();
export type Row = z.infer<typeof rowSchema>;
export const factSchema = z
  .object({
    key: z.enum([
      "close",
      "relative",
      "volatility",
      "drawdown",
      "netInterestIncome",
      "netInterestMargin",
      "grossNpa",
      "netNpa",
      "capitalAdequacy",
      "depositGrowth",
      "loanGrowth",
      "profitGrowth",
      "operatingMargin",
      "revenue",
      "guidance",
      "news",
      "sentiment",
      "rate",
      "baseline",
      "exchange",
      "assets",
      "earnings",
      "profit",
      "penalty",
      "acquisition",
      "corporate",
      "auditor",
      "operational",
      "debt",
      "ma20",
      "ma50",
      "beta",
      "stockReturn",
      "indexReturn",
    ]),
    value: z.number().finite(),
    unit: z.string().min(1).max(30),
    period: z.string().min(1).max(70),
    stance: z.union([z.literal(-1), z.literal(0), z.literal(1)]),
  })
  .strict();
export type Fact = z.infer<typeof factSchema>;
export const docSchema = z
  .object({
    title: z.string().min(1).max(180),
    ref: z.string().min(1).max(500),
    source: z.enum([
      "Price series",
      "Filing",
      "News",
      "Sentiment",
      "Policy release",
      "Calculated metric",
      "Exchange record",
    ]),
    symbol: symbolSchema,
    provider: z.string().min(1).max(80),
    published: iso,
    passage: z.string().min(1).max(2400),
    fact: factSchema,
    page: z.number().int().positive().optional(),
    locator: z.string().max(350).optional(),
  })
  .strict();
export type SourceDoc = z.infer<typeof docSchema>;
export type Status = "VERIFIED" | "QUARANTINED" | "CONTRADICTED" | "REJECTED";
export interface Evidence {
  id: string;
  documentId: string;
  title: string;
  ref: string;
  source: string;
  symbol: SymbolId | "MARKET";
  provider: string;
  published: string;
  retrieved: string;
  raw: string;
  passage: string;
  hash: string;
  status: Status;
  reasons: string[];
  attempts: string[];
  transitions: { state: string; at: string; reason: string; policy: string }[];
  fact?: Fact;
  page?: number;
  offset: number;
  eligible: boolean;
  formula?: string;
  inputs?: string[];
  locator?: string;
  claims?: {
    claim: { text: string; entity: string; event: string };
    verdict: string;
    reason: string;
    url?: string;
    quote?: string;
    published?: string;
    material: boolean;
  }[];
  investigation?: {
    verification: string;
    documents: {
      url: string;
      title: string;
      published: string;
      retrieved: string;
      text: string;
      hash: string;
      threats: string[];
    }[];
  };
  intake?: {
    kind: "URL" | "PDF";
    ref?: string;
    sha256?: string;
    bytes?: number;
  };
}
export interface Argument {
  inference?: {
    role: string;
    provider: string;
    model: string;
    requestId: string;
    tokens: number | null;
    ms: number;
    retries: number;
    fallbackReason: string;
    validated: boolean;
    cached?: boolean;
    upstream?: string;
  };
  role: string;
  evidenceId: string;
  observation: string;
  qualification: string;
  kind: "Observation" | "Challenge" | "Verdict";
  ms: number;
}
export interface Stats {
  n: number;
  wins: number;
  base: number;
  absolute: number;
  relative: number;
  vol: number;
  dd: number;
  ma20: number;
  ma50: number | null;
  beta: number | null;
  stockReturn: number;
  indexReturn: number;
  brier: number | null;
  naive: number | null;
  tested: number;
}
export interface Forecast {
  reliability?: {
    method: string;
    probability: number;
    advantage: boolean;
    windows: number;
    heldOut: number;
    reason: string;
    metrics: {
      method: string;
      sample: number;
      brier: number | null;
      brierSkill: number | null;
      logLoss: number | null;
    }[];
  };
  id: string;
  symbol: SymbolId;
  benchmark: "NIFTY 50";
  snapshotId?: string;
  event: string;
  version: number;
  created: string;
  cutoff: string;
  marketDate: string;
  price: number;
  indexPrice: number;
  horizon: number;
  baseline: number;
  adjustment: number;
  probability: number;
  absolute: number;
  stats: Stats;
  ids: string[];
  fingerprint: string;
  model: string;
  method: string;
  previousHash: string;
  hash: string;
  arguments: Argument[];
  decision?: {
    accepted: string[];
    rejected: string[];
    support: string[];
    opposition: string[];
  };
  explanation: string;
  invalidation: string;
  rejected: number;
  tokens: number;
  calls: number;
  retries: number;
  ms: number;
}
export type AbstentionReasonCode =
  | "insufficient_eligible_evidence"
  | "missing_verified_filing"
  | "insufficient_history"
  | "missing_statistical_baseline"
  | "stale_market_data"
  | "material_contradiction"
  | "judge_insufficient_support";
export interface ResearchCoverage {
  eligibleEvidenceCount: number;
  categories: { source: string; count: number; periods: string[] }[];
  verifiedFinancialFiling: { present: boolean; metrics: string[]; periods: string[] };
  bankingMetricCoverage: { required: boolean; presentCount: number; sufficient: boolean };
  unresolvedContradictions: string[];
  historicalSampleSize: number;
  baselineProbability: number;
  marketData: { latestDate: string; retrieved: string; stale: boolean };
  benchmarkAvailable: boolean;
  objectivelySufficient: boolean;
  limitations: string[];
}
export interface ResearchHearing {
  id: string;
  runId: string;
  symbol: SymbolId;
  at: string;
  cutoff: string;
  status: "committed" | "abstained";
  evidenceIds: string[];
  arguments: Argument[];
  coverage: ResearchCoverage;
  accepted: string[];
  forecastId?: string;
  abstention?: { code: AbstentionReasonCode; explanation: string };
}
export interface Trade {
  at: string;
  symbol: SymbolId;
  qty: number;
  price: number;
  forecast: string;
  reason: string;
}
export interface Book {
  cash: number;
  peak: number;
  trades: Trade[];
  vetoes: { at: string; reason: string; symbol: SymbolId }[];
}
export interface Shock {
  id: string;
  at: string;
  symbol: SymbolId | "MARKET";
  evidence: string;
  before: string;
  after: string;
  oldProbability: number | null;
  newProbability: number | null;
  oldHash: string;
  newHash: string;
  oldVersion?: number;
  newVersion?: number;
  beforeNav: number;
  afterNav: number;
  message: string;
}
export interface Settlement {
  id: string;
  date: string;
  win: boolean;
  brier: number;
  baselineBrier: number;
}
export interface Desk {
  snapshots?: Record<string, Snapshot>;
  hearings?: ResearchHearing[];
  evidence: Evidence[];
  forecasts: Forecast[];
  book: Book;
  shocks: Shock[];
  settlements: Settlement[];
}
export interface Snapshot {
  ohlcv?: {
    date: string;
    open?: number;
    high?: number;
    low?: number;
    close: number;
    volume?: number;
    adjustedClose: number;
    adjustmentFactor: number;
  }[];
  corporateActions?: { type: string; date: string | null; subject: string }[];
  metadata?: {
    isin: string;
    exchange: string;
    company: string;
    sector: string;
    convention: string;
    priceKind: string;
    mark: number;
    markDate: string;
    actionsHash: string;
    sourceRefs: string[];
    coverage: string[];
  };
  mode: "Synthetic" | "Authorized";
  provider: string;
  symbol: SymbolId;
  ref: string;
  retrieved: string;
  rows: Row[];
  documents: SourceDoc[];
  releases: SourceDoc[];
}
export const disclosure =
  "This is AI-assisted financial research for educational purposes. Forecasts are uncertain. All portfolio activity is simulated. This is not investment advice.";
