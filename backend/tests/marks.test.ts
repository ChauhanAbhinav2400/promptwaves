import { it, expect } from "vitest";
import { empty } from "../src/services/store";
import { demo } from "../src/providers/market";
import { prepare, execute } from "../src/services/desk";
import { comparableMarks } from "../src/portfolio/marks";
it("blocks unknown lot basis and preserves the book", () => {
  const d = empty();
  d.book.trades.push({
    symbol: "INFY",
    qty: 10,
    price: 100,
    forecast: "missing",
    at: "2026-12-09",
    reason: "fixture",
  });
  const before = JSON.stringify(d.book);
  expect(() => comparableMarks(d, [demo("INFY")])).toThrow(/suspended/);
  expect(JSON.stringify(d.book)).toBe(before);
});
it("permits unchanged synthetic basis but rejects context mixing", async () => {
  const d = empty(),
    s = await prepare(d, "INFY"),
    f = await execute(d, s, () => {});
  d.book.trades.push({
    symbol: "INFY",
    qty: 10,
    price: 100,
    forecast: f.id,
    at: "2026-12-09",
    reason: "fixture",
  });
  expect(() => comparableMarks(d, [s])).not.toThrow();
  expect(() => comparableMarks(d, [{ ...s, mode: "Authorized" }])).toThrow(
    /context/,
  );
});
it("blocks changed corporate action basis and unreconciled provider marks", async () => {
  const d = empty(),
    s = await prepare(d, "INFY"),
    f = await execute(d, s, () => {});
  const old = d.snapshots![f.snapshotId!]!;
  old.mode = "Authorized";
  old.metadata = {
    isin: "TEST",
    exchange: "NSE",
    company: "Test",
    sector: "Test",
    convention: "split-adjusted price return",
    priceKind: "EOD",
    mark: 100,
    markDate: "2026-12-09",
    actionsHash: "one",
    sourceRefs: [],
    coverage: [],
  };
  d.book.trades.push({
    symbol: "INFY",
    qty: 10,
    price: 100,
    forecast: f.id,
    at: "2026-12-09",
    reason: "fixture",
  });
  const changed = structuredClone(old);
  changed.metadata!.actionsHash = "two";
  expect(() => comparableMarks(d, [changed])).toThrow(/basis/);
  changed.metadata!.actionsHash = "one";
  changed.provider = "new provider";
  expect(() => comparableMarks(d, [changed])).toThrow(/overlapping/);
});
