import { marketMode } from "../services/context";
import { z } from "zod";
import { marketRouter } from "./commercial";
import { nseSnapshot } from "./nse";
import {
  companies,
  docSchema,
  rowSchema,
  tickers,
  type SourceDoc,
  type Snapshot,
  type SymbolId,
  type Row,
} from "../../../packages/shared/index.ts";
const demoCache = new Map<SymbolId, Snapshot>();
export function demo(symbol: SymbolId): Snapshot {
  const existing = demoCache.get(symbol);
  if (existing) return existing;
  const k = tickers.indexOf(symbol),
    rows: Row[] = [];
  let seed = 337 + k * 172,
    common = 4731,
    price = [1210, 3100, 1370, 810, 900, 420][k],
    benchmark = 20340;
  const draw = (s: number) => (s * 16807) % 2147483647;
  const dates: string[] = [];
  for (
    const d = new Date("2026-12-08T00:00:00Z");
    dates.length < 521;
    d.setUTCDate(d.getUTCDate() - 1)
  )
    if (d.getUTCDay() % 6 !== 0) dates.push(d.toISOString().slice(0, 10));
  dates.reverse().forEach((date, i) => {
    seed = draw(seed);
    common = draw(common);
    const m = (common / 2147483647 - 0.48) * 0.022;
    price *= Math.exp(
      m * 0.9 +
        (seed / 2147483647 - 0.486) * 0.036 +
        Math.sin(i / 31 + k) * 0.0007,
    );
    benchmark *= Math.exp(m);
    rows.push({
      date,
      close: +price.toFixed(2),
      benchmark: +benchmark.toFixed(2),
    });
  });
  const date = rows.at(-1)!.date,
    published = date + "T10:00:00.000Z";
  function doc(
    source: SourceDoc["source"],
    key: SourceDoc["fact"]["key"],
    title: string,
    passage: string,
    value: number,
    unit: string,
    stance: -1 | 0 | 1,
  ): SourceDoc {
    return {
      source,
      title,
      passage,
      symbol,
      provider: "SignalCourt fixture archive",
      ref: "fixture://" + symbol + "/" + key,
      published,
      page: 1,
      fact: { key, value, unit, period: date, stance },
    };
  }
  const growth = 4 + k;
  const documents = [
    doc(
      "Filing",
      "revenue",
      "Quarterly results extract",
      symbol +
        " reported " +
        growth +
        "% year-on-year revenue growth in the simulated quarter.",
      growth,
      "%",
      1,
    ),
    doc(
      "News",
      "news",
      "Operating update",
      symbol + " reported one operating-cost review in the simulated session.",
      1,
      "review",
      -1,
    ),
    doc(
      "Sentiment",
      "sentiment",
      "Headline tone sample",
      "Two of five supplied " +
        symbol +
        " headlines used positive language in the simulated sample.",
      40,
      "% positive",
      0,
    ),
  ];
  const releases = [
    doc(
      "Filing",
      "guidance",
      "Supplemental exchange filing",
      symbol +
        " reduced its simulated revenue growth guidance by 2 percentage points.",
      -2,
      "percentage points",
      -1,
    ),
    doc(
      "Policy release",
      "rate",
      "Training monetary policy bulletin",
      "The simulated central bank raised its policy rate by 25 basis points.",
      25,
      "basis points",
      -1,
    ),
  ];
  const snapshot: Snapshot = {
    symbol,
    mode: "Synthetic",
    provider: "SignalCourt synthetic feed",
    ref: "fixture://" + symbol + "/aligned-prices",
    retrieved: new Date().toISOString(),
    rows,
    documents,
    releases,
  };
  demoCache.set(symbol, snapshot);
  return snapshot;
}
export const feedSchema = z
  .object({
    provider: z.string().min(1).max(80),
    symbol: z.enum(tickers),
    currency: z.literal("INR"),
    benchmark: z.literal("NIFTY 50"),
    convention: z.literal("split-adjusted price return"),
    ref: z.url(),
    rows: z.array(rowSchema).min(21).max(2400),
    documents: z.array(docSchema).max(24),
    releases: z.array(docSchema).max(24),
  })
  .strict();
const liveCache = new Map<SymbolId, { at: number; value: Snapshot }>();
export function providerMode() {
  const mode = marketMode();
  if (mode === "synthetic") return "Synthetic";
  if (
    ["auto", "indianapi", "bharatstock", "authorized", "nse-licensed"].includes(
      mode,
    )
  )
    return "Authorized";
  throw Error("Unknown MARKET_DATA_PROVIDER");
}
export async function snapshot(symbol: SymbolId): Promise<Snapshot> {
  if (providerMode() === "Synthetic") return demo(symbol);
  if (["auto", "indianapi", "bharatstock"].includes(marketMode()))
    return marketRouter.get(symbol);
  if (marketMode() === "nse-licensed") return nseSnapshot(symbol);
  const cached = liveCache.get(symbol);
  if (cached && Date.now() - cached.at < 60000) return cached.value;
  const url = new URL(process.env.AUTHORIZED_FEED_URL || "");
  if (url.protocol !== "https:") throw Error("Authorized feed requires HTTPS");
  url.searchParams.set("symbol", symbol);
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++)
    try {
      const res = await fetch(url, {
        headers: process.env.FEED_TOKEN
          ? { Authorization: "Bearer " + process.env.FEED_TOKEN }
          : {},
        redirect: "error",
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok)
        throw Error("Authorized feed unavailable (" + res.status + ")");
      const reader = res.body!.getReader(),
        chunks: Uint8Array[] = [];
      let bytes = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.length;
          if (bytes > 1250000) throw Error("Oversized market response");
          chunks.push(value);
        }
      } finally {
        await reader.cancel();
      }
      const data = feedSchema.parse(
        JSON.parse(Buffer.concat(chunks).toString()),
      );
      if (
        data.symbol !== symbol ||
        data.rows.some(
          (r, i) =>
            r.date > new Date().toISOString().slice(0, 10) ||
            (i && r.date <= data.rows[i - 1].date),
        ) ||
        [...data.documents, ...data.releases].some((d) => d.symbol !== symbol)
      )
        throw Error("Provider identity or session ordering mismatch");
      const value: Snapshot = {
        ...data,
        mode: "Authorized",
        retrieved: new Date().toISOString(),
      };
      liveCache.set(symbol, { at: Date.now(), value });
      return value;
    } catch (e) {
      lastError = e;
    }
  throw lastError;
}
export const watchlist = (selected?: SymbolId) =>
  Promise.all(
    (providerMode() === "Synthetic"
      ? tickers
      : selected
        ? [selected]
        : ["INFY" as SymbolId]
    ).map(async (symbol) => {
      const s = await snapshot(symbol),
        last = s.rows.at(-1)!,
        prev = s.rows.at(-2)!;
      return {
        symbol,
        ...companies[symbol],
        price: s.metadata?.mark ?? last.close,
        change: 100 * (last.close / prev.close - 1),
        series: s.rows.slice(-30).map((r) => r.close),
        date: last.date,
        ref: s.ref,
        provider: s.provider,
      };
    }),
  );
