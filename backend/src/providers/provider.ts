import { snapshot } from "./market";
import type { Snapshot, SymbolId } from "../../../packages/shared/index.ts";
export type MarketField =
  | "quote"
  | "history"
  | "benchmark"
  | "corporate-actions"
  | "fundamentals"
  | "source";
export interface MarketProvider {
  getSnapshot(symbol: SymbolId): Promise<Snapshot>;
  getQuote(s: Snapshot): {
    date: string;
    price: number;
    previous: number;
    currency: "INR";
  };
  getHistory(s: Snapshot): { date: string; close: number }[];
  getBenchmark(s: Snapshot): { date: string; points: number }[];
  getCorporateActions(
    s: Snapshot,
  ): Snapshot["documents"] | NonNullable<Snapshot["corporateActions"]>;
  getFundamentals(s: Snapshot): Snapshot["documents"];
  getSource(s: Snapshot): {
    provider: string;
    ref: string;
    retrieved: string;
    marketDate: string;
    instrument: SymbolId;
    classification: string;
    freshness: string;
    currency: "INR";
  };
}
export const market: MarketProvider = {
  getSnapshot: snapshot,
  getQuote(s) {
    return {
      date: s.rows.at(-1)!.date,
      price: s.metadata?.mark ?? s.rows.at(-1)!.close,
      previous: s.rows.at(-2)!.close,
      currency: "INR",
    };
  },
  getHistory: (s) => s.rows.map(({ date, close }) => ({ date, close })),
  getBenchmark: (s) =>
    s.rows.map(({ date, benchmark }) => ({ date, points: benchmark })),
  getCorporateActions: (s) =>
    s.corporateActions ??
    s.documents.filter((d) => d.source === "Exchange record"),
  getFundamentals: (s) => s.documents.filter((d) => d.source === "Filing"),
  getSource: (s) => ({
    provider: s.provider,
    ref: s.ref,
    retrieved: s.retrieved,
    marketDate: s.rows.at(-1)!.date,
    instrument: s.symbol,
    classification: s.mode,
    freshness:
      s.mode === "Synthetic"
        ? "Fixed simulation session"
        : "Latest available provider close",
    currency: "INR",
  }),
};
export function marketField(s: Snapshot, field: MarketField) {
  return {
    quote: market.getQuote,
    history: market.getHistory,
    benchmark: market.getBenchmark,
    "corporate-actions": market.getCorporateActions,
    fundamentals: market.getFundamentals,
    source: market.getSource,
  }[field](s);
}
