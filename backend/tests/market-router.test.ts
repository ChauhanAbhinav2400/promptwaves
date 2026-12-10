import { it, expect, vi, afterEach } from "vitest";
import {
  MarketDataRouter,
  MarketFailure,
  type MarketAdapter,
} from "../src/providers/market-router";
import { demo } from "../src/providers/market";
import type { Snapshot } from "../../packages/shared/index.ts";
afterEach(() => vi.unstubAllEnvs());
function snap(): Snapshot {
  const s = structuredClone(demo("INFY"));
  s.mode = "Authorized";
  s.ref = "https://provider.example/history";
  s.provider = "fixture transport";
  s.rows = s.rows.map((r, i) => ({
    ...r,
    date: new Date(Date.now() - (s.rows.length - 1 - i) * 86400000)
      .toISOString()
      .slice(0, 10),
  }));
  s.metadata = {
    isin: "TESTONLY",
    exchange: "NSE",
    company: "Infosys",
    sector: "Technology",
    convention: "split-adjusted price return",
    priceKind: "EOD",
    mark: s.rows.at(-1)!.close,
    markDate: s.rows.at(-1)!.date,
    actionsHash: "x",
    sourceRefs: [s.ref],
    coverage: [],
  };
  return s;
}
function adapter(id: string, load = async () => snap()): MarketAdapter {
  return {
    id,
    load: vi.fn(load),
    configured: () => true,
    permitted: () => true,
    capabilities: ["aligned-history"],
  };
}
it("uses the primary complete snapshot without redundant backup calls", async () => {
  const a = adapter("bharatstock"),
    b = adapter("indianapi");
  await new MarketDataRouter([a, b]).get("INFY");
  expect(b.load).not.toHaveBeenCalled();
});
it.each(["RATE_LIMIT", "EMPTY_HISTORY", "CAPABILITY"])(
  "falls back on %s",
  async (category) => {
    const a = adapter("bharatstock", async () => {
        throw new MarketFailure(category);
      }),
      b = adapter("indianapi");
    expect((await new MarketDataRouter([a, b]).get("INFY")).mode).toBe(
      "Authorized",
    );
    expect(b.load).toHaveBeenCalledTimes(1);
  },
);
it.each(["symbol", "stale", "adjustment", "malformed"])(
  "rejects %s in an HTTP-success-equivalent snapshot",
  async (kind) => {
    const s = snap();
    if (kind === "symbol") s.symbol = "TCS";
    if (kind === "stale")
      s.rows = s.rows.map((r) => ({ ...r, date: "2020-01-01" }));
    if (kind === "adjustment") s.metadata!.convention = "total return";
    if (kind === "malformed") s.rows[0].close = NaN;
    await expect(
      new MarketDataRouter([adapter("indianapi", async () => s)]).get("INFY"),
    ).rejects.toThrow();
  },
);
it("coalesces requests and never mutates retained snapshots", async () => {
  const a = adapter("indianapi"),
    r = new MarketDataRouter([a]);
  const [s] = await Promise.all([r.get("INFY"), r.get("INFY")]);
  s.rows[0].close = 999999;
  expect((await r.get("INFY")).rows[0].close).not.toBe(999999);
  expect(a.load).toHaveBeenCalledTimes(1);
});
it("revoking permission also excludes cached data", async () => {
  let permitted = true;
  const a = adapter("indianapi");
  a.permitted = () => permitted;
  const r = new MarketDataRouter([a]);
  await r.get("INFY");
  permitted = false;
  await expect(r.get("INFY")).rejects.toThrow("PERMISSION");
});
it("uses permitted retained cache after failure but rejects an expired cache", async () => {
  vi.stubEnv("MARKET_CACHE_MS", "0");
  const a = adapter("indianapi"),
    r = new MarketDataRouter([a]);
  await r.get("INFY");
  a.load = async () => {
    throw new MarketFailure("RATE_LIMIT");
  };
  expect((await r.get("INFY")).symbol).toBe("INFY");
  vi.stubEnv("MARKET_CACHE_MAX_MS", "0");
  await expect(r.get("INFY")).rejects.toThrow();
});
it("never silently replaces missing market data with synthetic data", async () => {
  const a = adapter("indianapi");
  a.capabilities = ["quote"];
  await expect(new MarketDataRouter([a]).get("INFY")).rejects.toThrow(
    "MISSING_BENCHMARK",
  );
});
it("reuses an intact permitted disk snapshot across router instances", async()=>{
 const {mkdtemp,rm,readFile,writeFile}=await import('node:fs/promises');const {tmpdir}=await import('node:os');const {join}=await import('node:path');
 const dir=await mkdtemp(join(tmpdir(),'sc-market-cache-'));vi.stubEnv('DATA_DIR',dir);vi.stubEnv('MARKET_DISK_CACHE','true');
 try{const a=adapter('bharatstock');await new MarketDataRouter([a]).get('INFY');await new MarketDataRouter([a]).get('INFY');expect(a.load).toHaveBeenCalledTimes(1);
 const p=join(dir,'market-cache','bharatstock-INFY.json');const saved=JSON.parse(await readFile(p,'utf8'));saved.snapshot.rows[0].close=1;await writeFile(p,JSON.stringify(saved));await new MarketDataRouter([a]).get('INFY');expect(a.load).toHaveBeenCalledTimes(2);
 a.permitted=()=>false;await expect(new MarketDataRouter([a]).get('INFY')).rejects.toThrow('PERMISSION');
 }finally{await rm(dir,{recursive:true,force:true})}
});
