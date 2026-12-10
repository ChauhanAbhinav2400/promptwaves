import { afterEach, expect, it, vi } from "vitest";
import { permittedPinnedSnapshot } from "../src/services/desk";
import { demo } from "../src/providers/market";
import type { Desk, Snapshot } from "../../packages/shared/index.ts";

afterEach(() => vi.unstubAllEnvs());

function deskWithPinnedSnapshot(): Desk {
  const snapshot = structuredClone(demo("INFY")) as Snapshot;
  snapshot.mode = "Authorized";
  snapshot.provider = "BharatStock · EOD";
  snapshot.ref = "https://bharatstockapi.com/v1/stocks/INFY/prices";
  snapshot.rows = snapshot.rows.map((row, index) => ({
    ...row,
    date: new Date(Date.now() - (snapshot.rows.length - index - 1) * 86400000)
      .toISOString()
      .slice(0, 10),
  }));
  snapshot.metadata = {
    isin: "TESTONLY",
    exchange: "NSE",
    company: "Infosys",
    sector: "Technology",
    convention: "split-adjusted price return",
    priceKind: "EOD",
    mark: snapshot.rows.at(-1)!.close,
    markDate: snapshot.rows.at(-1)!.date,
    actionsHash: "test",
    sourceRefs: [snapshot.ref],
    coverage: [],
  };
  return {
    evidence: [],
    forecasts: [{ symbol: "INFY", snapshotId: "pinned" }] as Desk["forecasts"],
    snapshots: { pinned: snapshot },
    book: { cash: 1000000, peak: 1000000, trades: [], vetoes: [] },
    shocks: [],
    settlements: [],
  };
}

it("uses a fresh pinned snapshot only while its source permission remains active", () => {
  vi.stubEnv("MARKET_DATA_PROVIDER", "auto");
  vi.stubEnv("MARKET_DATA_PROVIDER_ORDER", "bharatstock,indianapi");
  vi.stubEnv("BHARATSTOCK_API_KEY", "configured-test-key");
  vi.stubEnv("BHARATSTOCK_USAGE_CONFIRMED", "true");
  const desk = deskWithPinnedSnapshot();
  expect(permittedPinnedSnapshot(desk, "INFY")?.provider).toContain(
    "BharatStock",
  );

  vi.stubEnv("BHARATSTOCK_USAGE_CONFIRMED", "false");
  expect(permittedPinnedSnapshot(desk, "INFY")).toBeUndefined();
});

it("rejects a stale pinned market snapshot", () => {
  vi.stubEnv("MARKET_DATA_PROVIDER", "auto");
  vi.stubEnv("MARKET_DATA_PROVIDER_ORDER", "bharatstock,indianapi");
  vi.stubEnv("BHARATSTOCK_API_KEY", "configured-test-key");
  vi.stubEnv("BHARATSTOCK_USAGE_CONFIRMED", "true");
  const desk = deskWithPinnedSnapshot();
  desk.snapshots!.pinned.rows = desk.snapshots!.pinned.rows.map((row) => ({
    ...row,
    date: "2020-01-01",
  }));
  expect(permittedPinnedSnapshot(desk, "INFY")).toBeUndefined();
});
