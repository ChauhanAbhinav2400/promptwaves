import { afterEach, it, expect, vi } from "vitest";
import { alignPrices, nseSnapshot } from "../src/providers/nse";
import { snapshot, demo } from "../src/providers/market";
import { empty } from "../src/services/store";
import { execute, insert, shock } from "../src/services/desk";
import { admit, seedEvidence } from "../src/evidence/firewall";
import { parsePdf } from "../src/security/documents";
import { readFile } from "node:fs/promises";
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("aligns sessions and censors unknown non-cash actions", () => {
  const stock = [
    { date: "2026-10-01", close: 80 },
    { date: "2026-10-02", close: 40 },
    { date: "2026-10-03", close: 45 },
  ];
  expect(
    alignPrices(
      stock,
      [stock[0], stock[2]],
      [
        {
          exDate: stock[1].date,
          actionType: "OTHER",
          purpose: "Share basis changed",
        },
      ],
    ),
  ).toEqual([{ date: stock[2].date, close: 45, benchmark: 45 }]);
  expect(
    alignPrices(stock, stock, [
      {
        exDate: stock[1].date,
        actionType: "DIVIDEND",
        purpose: "Cash distribution",
      },
    ]),
  ).toHaveLength(3);
});
it("requires NSE usage entitlement for paper research", async () => {
  vi.stubEnv("NSE_LICENSE_CONFIRMED", "false");
  await expect(nseSnapshot("INFY")).rejects.toThrow(/rights/);
});
it("reads an authorized provider contract without substituting fixture prices", async () => {
  vi.stubEnv("MARKET_DATA_PROVIDER", "authorized");
  vi.stubEnv("AUTHORIZED_FEED_URL", "https://feed.example/data");
  const s = demo("INFY");
  const response = {
    provider: "Contract test provider",
    symbol: "INFY",
    currency: "INR",
    benchmark: "NIFTY 50",
    convention: "split-adjusted price return",
    ref: "https://feed.example/prices",
    rows: s.rows,
    documents: [],
    releases: [],
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(response)),
  );
  expect((await snapshot("INFY")).mode).toBe("Authorized");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("down", { status: 503 })),
  );
  await expect(snapshot("TCS")).rejects.toThrow(/unavailable/);
});
it("pins a prior forecast against a provider refresh during a quarantined event", async () => {
  const d = empty(),
    s = demo("RELIANCE");
  insert(d, seedEvidence(s));
  const initial = await execute(d, s, () => {});
  const fresh = {
    ...s,
    rows: s.rows.map((r, i) =>
      i === s.rows.length - 1 ? { ...r, close: r.close * 1.07 } : r,
    ),
  };
  const result = await shock(
    d,
    s.symbol,
    [fresh],
    "Anonymous comment without a verifiable source.",
  );
  expect(result.results[0].before).toBe(initial.fingerprint);
  expect(result.results[0].after).toBe(initial.fingerprint);
  expect(d.forecasts).toHaveLength(1);
});
it("rejects numeric and predicate mismatches even in configured source metadata", () => {
  const doc = demo("RELIANCE").documents[0];
  expect(admit({ ...doc, fact: { ...doc.fact, value: 40 } }).eligible).toBe(
    false,
  );
  expect(admit({ ...doc, fact: { ...doc.fact, key: "assets" } }).eligible).toBe(
    false,
  );
});
it("extracts a real PDF and corroborates the extracted passage", async () => {
  const text = await parsePdf(await readFile("fixtures/training-filing.pdf"));
  expect(text.trim()).toBe(demo("RELIANCE").releases[0].passage);
}, 12000);
