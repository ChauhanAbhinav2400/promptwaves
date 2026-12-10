import type { Snapshot, SymbolId } from "../../../packages/shared/index.ts";
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {resolve} from "node:path";
import {createHash} from "node:crypto";
const cacheDir=()=>resolve(process.env.DATA_DIR || '.data','market-cache');
const checksum=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export class MarketFailure extends Error {
  constructor(public category: string) {
    super(category);
  }
}
export type MarketAdapter = {
  id: string;
  configured: () => boolean;
  permitted: () => boolean;
  capabilities: string[];
  load: (symbol: SymbolId) => Promise<Snapshot>;
};
export function fresh(s: Snapshot, now = Date.now()) {
  const last = s.rows.at(-1)?.date;
  return (
    !!last && Date.parse(last) <= now && now - Date.parse(last) < 5 * 86400000
  );
}
export function validateSnapshot(s: Snapshot, symbol: SymbolId) {
  if (
    s.mode !== "Authorized" ||
    s.symbol !== symbol ||
    s.rows.length < 21 ||
    !s.ref.startsWith("https://")
  )
    throw new MarketFailure("INVALID_SNAPSHOT");
  if (s.metadata?.convention !== "split-adjusted price return")
    throw new MarketFailure("INCOMPATIBLE_ADJUSTMENT");
  for (let i = 0; i < s.rows.length; i++) {
    const r = s.rows[i];
    if (
      !Number.isFinite(r.close) ||
      r.close <= 0 ||
      !Number.isFinite(r.benchmark) ||
      r.benchmark <= 0 ||
      !Number.isFinite(Date.parse(r.date)) ||
      (i && r.date <= s.rows[i - 1].date)
    )
      throw new MarketFailure("INVALID_SERIES");
  }
  if (!fresh(s)) throw new MarketFailure("STALE");
  return s;
}
export class MarketDataRouter {
  private cache = new Map<string, { at: number; snapshot: Snapshot }>();
  private pending = new Map<string, Promise<Snapshot>>();
  health = new Map<
    string,
    {
      lastSuccess?: string;
      lastError?: string;
      openUntil: number;
      ms?: number;
      cache?: boolean;
    }
  >();
  constructor(public adapters: MarketAdapter[]) {}
  async get(symbol: SymbolId): Promise<Snapshot> {
    const order = (
      process.env.MARKET_DATA_PROVIDER_ORDER || "bharatstock,indianapi"
    ).split(",");
    const forced = process.env.MARKET_DATA_PROVIDER;
    const reasons: string[] = [];
    for (const id of forced && ["indianapi", "bharatstock"].includes(forced)
      ? [forced]
      : order) {
      const a = this.adapters.find((a) => a.id === id);
      if (!a) continue;
      if (!a.configured()) {
        reasons.push(id + ": UNCONFIGURED");
        continue;
      }
      if (!a.permitted()) {
        reasons.push(id + ": PERMISSION REQUIRED");
        continue;
      }
      const key = id + ":" + symbol,
        h = this.health.get(id) || { openUntil: 0 };
      if(process.env.MARKET_DISK_CACHE === "true" && !this.cache.has(key))try {
        const saved=JSON.parse(await readFile(resolve(cacheDir(),id+'-'+symbol+'.json'),'utf8'));
        if(saved.hash===checksum(saved.snapshot)&&Date.now()-saved.at<86400000)
          this.cache.set(key,{at:saved.at,snapshot:validateSnapshot(saved.snapshot,symbol)});
      } catch { /* Missing or invalid cache must never replace provider validation. */ }
      const cached=this.cache.get(key);
      if (
        cached &&
        Date.now() - cached.at <
          Number(process.env.MARKET_CACHE_MS || 900000) &&
        fresh(cached.snapshot)
      ) {
        h.cache = true;
        this.health.set(id, h);
        return structuredClone(cached.snapshot);
      }
      if (h.openUntil > Date.now()) {
        reasons.push(id + ": COOLDOWN");
        continue;
      }
      if (!a.capabilities.includes("aligned-history")) {
        reasons.push(id + ": MISSING_BENCHMARK");
        continue;
      }
      const run =
        this.pending.get(key) ||
        (async () => {
          const start = Date.now();
          try {
            const s = validateSnapshot(await a.load(symbol), symbol);
            this.cache.set(key, {
              at: Date.now(),
              snapshot: structuredClone(s),
            });
            if(process.env.MARKET_DISK_CACHE === "true")try {await mkdir(cacheDir(),{recursive:true});await writeFile(resolve(cacheDir(),id+'-'+symbol+'.json'),JSON.stringify({at:Date.now(),snapshot:s,hash:checksum(s)}));}catch{/* A cache write failure does not invalidate an accepted provider response. */}
            this.health.set(id, {
              lastSuccess: new Date().toISOString(),
              openUntil: 0,
              ms: Date.now() - start,
              cache: false,
            });
            return s;
          } catch (e) {
            const category =
              e instanceof MarketFailure ? e.category : "PROVIDER_FAILURE";
            this.health.set(id, {
              ...h,
              lastError: category,
              openUntil: Date.now() + 60000,
              ms: Date.now() - start,
            });
            throw e;
          }
        })();
      this.pending.set(key, run);
      try {
        return structuredClone(await run);
      } catch (e) {
        reasons.push(
          id +
            ": " +
            (e instanceof MarketFailure ? e.category : "PROVIDER_FAILURE"),
        );
      } finally {
        this.pending.delete(key);
      }
    }
    // Only recover retained data from a provider whose permission is still active.
    for (const a of this.adapters.filter((a) =>
      (forced && ["indianapi", "bharatstock"].includes(forced)
        ? [forced]
        : order
      ).includes(a.id),
    )) {
      const c = this.cache.get(a.id + ":" + symbol);
      if (
        a.configured() &&
        a.permitted() &&
        c &&
        fresh(c.snapshot) &&
        Date.now() - c.at < Number(process.env.MARKET_CACHE_MAX_MS || 86400000)
      ) {
        this.health.set(a.id, { ...this.health.get(a.id)!, cache: true });
        return structuredClone(c.snapshot);
      }
    }
    throw new MarketFailure(
      "Market research unavailable · " + reasons.join("; "),
    );
  }
  status() {
    return this.adapters.map((a) => ({
      provider: a.id,
      configured: a.configured(),
      permitted: a.permitted(),
      capabilities: a.capabilities,
      ...this.health.get(a.id),
    }));
  }
}
