import { it, expect, vi, afterEach } from "vitest";
import * as claimVerifier from "../src/evidence/claims";
import * as investigationProvider from "../src/providers/investigation";
import * as courtProvider from "../src/agents/court";
afterEach(() => vi.restoreAllMocks());
import { demo } from "../src/providers/market";
import { stats } from "../src/quant/statistics";
import { execute, prepare, shock } from "../src/services/desk";
import { empty } from "../src/services/store";
import { chain, settle, research } from "../src/forecasting/ledger";
import {
  allocate,
  newBook,
  stress,
  value,
  type Prices,
} from "../src/portfolio/risk";
import {
  tickers,
  type Forecast,
  type SymbolId,
} from "../../packages/shared/index.ts";
const s = demo("RELIANCE");
const make = async () => {
  const d = empty();
  await prepare(d, s.symbol);
  const f = await execute(d, s, () => {});
  return { d, f };
};
it("reproduces smoothed probabilities in bounds", () => {
  const a = stats(s.rows);
  expect(a).toEqual(stats(s.rows));
  expect(a.n).toBe(26);
  expect(a.base).toBe((a.wins + 1) / 28);
  expect(a.base).toBeGreaterThan(0);
  expect(a.base).toBeLessThan(1);
});
it("reports admitted original evidence separately from quarantined submitted text (mock verification)", async () => {
  const { d } = await make();
  const doc = {
    ...s.releases[0],
    ref: "https://www.rbi.org.in/scripts/BS_PressReleaseDisplay.aspx?prid=123",
    passage: "RBI cash balances were 123 on December 09, 2026.",
    fact: {
      key: "operational" as const,
      value: 123,
      unit: "record",
      period: "December 09, 2026",
      stance: 0 as const,
    },
  };
  vi.spyOn(courtProvider, "semantic").mockResolvedValue([]);
  vi.spyOn(investigationProvider, "investigate").mockResolvedValue({
    query: "test",
    verification: "UNVERIFIED",
    documents: [],
    attempts: [],
  });
  vi.spyOn(claimVerifier, "verifyClaims").mockResolvedValue({
    verdicts: [],
    releases: [doc],
    status: "SUPPORTED",
    detail: "Mock independent verification",
  });
  const result = await shock(
    d,
    s.symbol,
    [{ ...s, mode: "Authorized" }],
    "A submitted summary requiring independent verification.",
  );
  expect(result.item.status).toBe("QUARANTINED");
  expect(result.item.investigation?.verification).toBe("VERIFIED");
  expect(result.item.reasons.join(" ")).not.toContain("did not establish");
  expect(d.evidence.some((e) => e.ref === doc.ref && e.eligible)).toBe(true);
});
it("scores each window using only previous completed outcomes", () => {
  const rows = s.rows.map((r, i) => ({ ...r, close: 100 + i, benchmark: 100 }));
  const q = stats(rows.slice(0, 121));
  expect(q.tested).toBe(1);
  expect(q.brier).toBeCloseTo((6 / 7 - 1) ** 2);
  expect(q.naive).toBe(0.25);
});
it("holds a hearing, validates sources and preserves original commitment", async () => {
  const { d, f } = await make();
  expect(f.arguments.map((a) => a.role)).toEqual([
    "Bull",
    "Bear",
    "Quant",
    "Forensic",
    "Bull rebuttal",
    "Bear rebuttal",
    "Judge",
  ]);
  expect(
    f.ids.every((id) => d.evidence.some((e) => e.id === id && e.eligible)),
  ).toBe(true);
  await execute(d, s, () => {});
  expect(d.forecasts).toHaveLength(1);
  await shock(d, s.symbol, [s], s.releases[0].passage);
  expect(d.forecasts).toHaveLength(2);
  expect(d.forecasts[1].previousHash).toBe(f.hash);
  expect(d.forecasts[1].probability).toBeLessThan(f.probability);
  expect(chain(d.forecasts)).toBe(true);
  d.forecasts[0].adjustment += 0.1;
  expect(chain(d.forecasts)).toBe(false);
});
it("settles exactly at the twentieth future aligned session", async () => {
  const { d, f } = await make();
  expect(settle(d, s)).toHaveLength(0);
  const future = Array.from({ length: 20 }, (_, i) => ({
    date: "2027-01-" + String(i + 1).padStart(2, "0"),
    close: f.price * 1.2,
    benchmark: f.indexPrice,
  }));
  expect(
    settle(d, { ...s, rows: [...s.rows, ...future.slice(0, 19)] }),
  ).toHaveLength(0);
  const settled = settle(d, { ...s, rows: [...s.rows, ...future] });
  expect(settled[0].win).toBe(true);
  expect(settled[0].brier).toBeCloseTo((1 - f.probability) ** 2);
  expect(settled[0].date).toBe("2027-01-20");
});
it("abstains when source support or sample is inadequate", async () => {
  await expect(research(empty(), s, () => {})).rejects.toThrow(/Abstained/);
  const { d } = await make();
  await expect(
    research(d, { ...s, rows: s.rows.slice(0, 21) }, () => {}),
  ).rejects.toThrow(/Abstained/);
});
const prices = Object.fromEntries(tickers.map((t) => [t, 100])) as Prices;
const signal = (symbol: SymbolId = "RELIANCE") =>
  ({
    symbol,
    id: "risk-fixture",
    probability: 0.75,
    stats: { vol: 20 },
  }) as Forecast;
it("vetoes oversized, stale and negative targets", () => {
  const b = newBook();
  expect(allocate(b, prices, signal(), 0.5, true)).toContain("15%");
  expect(allocate(b, prices, signal(), 0.1, false)).toContain("Stale");
  expect(allocate(b, prices, signal(), -1, true)).toContain("Invalid");
  expect(b.cash).toBe(1000000);
  expect(b.trades).toHaveLength(0);
});
it("keeps cash, holdings and concentrations within limits at all six targets", () => {
  const b = newBook();
  for (const t of tickers) allocate(b, prices, signal(t), 0.15, true);
  const v = value(b, prices);
  expect(b.cash).toBeGreaterThanOrEqual(0.1 * v.nav);
  expect(v.holdings.every((h) => h.qty >= 0 && h.amount <= 0.15 * v.nav)).toBe(
    true,
  );
  expect(Object.values(v.sectors).every((x) => x <= 0.3 * v.nav)).toBe(true);
  expect(v.nav).toBe(1000000);
  expect(
    allocate(b, { ...prices, INFY: 150 }, signal("TCS"), 0.15, true),
  ).toMatch(/sector limit/);
});
it("enforces cash reserve even for a risk-increasing order within position cap", () => {
  const b = newBook();
  for (const t of tickers) allocate(b, prices, signal(t), 0.15, true);
  const marks = { ...prices, RELIANCE: 80, TCS: 150 };
  expect(allocate(b, marks, signal(), 0.15, true)).toContain("cash reserve");
});
it("blocks added risk after drawdown and allows a sale", () => {
  const b = newBook();
  allocate(b, prices, signal(), 0.15, true);
  const marks = { ...prices, RELIANCE: 20 };
  expect(value(b, marks).drawdown).toBeCloseTo(0.12);
  expect(allocate(b, marks, signal("INFY"), 0.05, true)).toContain("breaker");
  expect(allocate(b, marks, signal(), 0, true)).toContain("recorded");
  expect(value(b, marks).realized).toBe(-120000);
  expect(value(b, marks).holdings[0].qty).toBe(0);
});
it("computes deterministic stressed NAV and affected holdings", () => {
  const b = newBook();
  allocate(b, prices, signal(), 0.1, true);
  const r = stress(b, prices, "market", "", -0.2);
  expect(r.nav).toBe(980000);
  expect(r.loss).toBe(20000);
  expect(r.affected).toEqual(["RELIANCE"]);
  expect(stress(b, prices, "rates", "", 0).loss).toBe(3000);
});
it("rejects invalid marks", () =>
  expect(() => value(newBook(), { ...prices, TCS: 0 })).toThrow());
it("requires marks for held instruments while permitting an unheld watchlist to remain unfetched", () => {
  const b = newBook();
  expect(value(b, {} as Prices).nav).toBe(1000000);
  allocate(b, prices, signal(), 0.1, true);
  expect(() => value(b, {} as Prices)).toThrow("Invalid mark");
  expect(value(b, { RELIANCE: prices.RELIANCE } as Prices).nav).toBe(1000000);
  expect(
    stress(b, { RELIANCE: prices.RELIANCE } as Prices, "market", "", -0.2).loss,
  ).toBe(20000);
});
