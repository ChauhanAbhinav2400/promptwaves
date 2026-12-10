import { z } from "zod";
import { createHash } from "node:crypto";
import {
  type Snapshot,
  type SymbolId,
  companies,
} from "../../../packages/shared/index.ts";
import { MarketFailure, MarketDataRouter } from "./market-router";
import { companyFiling } from "./sec";
const cap = new Map<string, { at: number; value: unknown }>(),
  pending = new Map<string, Promise<unknown>>();
const daily = new Map<string, { date: string; count: number }>();
export const marketRequests:{provider:string;path:string;at:string;status?:number}[]=[];
export async function providerGet(
  provider: "indianapi" | "bharatstock",
  path: string,
  ttl = 900000,
): Promise<unknown> {
  const prefix = provider === "indianapi" ? "INDIAN_API" : "BHARATSTOCK",
    base =
      provider === "indianapi"
        ? "https://stock.indianapi.in"
        : "https://bharatstockapi.com";
  const configured =
    process.env[
      prefix + (provider === "indianapi" ? "_BASE_URL" : "_BASE_URL")
    ] || base;
  if (new URL(configured).origin !== base)
    throw new MarketFailure("UNTRUSTED_ENDPOINT");
  const key = process.env[prefix + "_KEY"] || process.env[prefix + "_API_KEY"];
  if (!key) throw new MarketFailure("UNCONFIGURED");
  const url = base + path,
    c = cap.get(url);
  if (c && Date.now() - c.at < ttl) return c.value;
  if (pending.has(url)) return pending.get(url)!;
  const work = (async () => {
    const date = new Date().toISOString().slice(0, 10),
      used =
        daily.get(provider)?.date === date
          ? daily.get(provider)!
          : { date, count: 0 };
    const max = Number(
      process.env[provider.toUpperCase() + "_DAILY_LIMIT"] ||
        (provider === "bharatstock" ? 50 : 50),
    );
    if (used.count >= max) throw new MarketFailure("LOCAL_DAILY_BUDGET");
    used.count++;
    daily.set(provider, used);
    const audit={provider,path,at:new Date().toISOString(),status:undefined as number|undefined};marketRequests.push(audit);
    const r = await fetch(url, {
      headers: { "X-API-Key": key },
      signal: AbortSignal.timeout(12000),
      redirect: "error",
    });
    audit.status=r.status;
    if (!r.ok)
      throw new MarketFailure(
        r.status === 429
          ? "RATE_LIMIT"
          : r.status === 401
            ? "AUTH"
            : r.status === 402 || r.status === 403
              ? "ENTITLEMENT"
              : r.status === 404
                ? "CAPABILITY"
                : "PROVIDER",
      );
    if (!r.body) throw new MarketFailure("EMPTY_RESPONSE");
    const reader = r.body.getReader(),
      chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 2000000) {
        await reader.cancel();
        throw new MarketFailure("OVERSIZE");
      }
      chunks.push(value);
    }
    const text = Buffer.concat(chunks).toString("utf8");
    const data = JSON.parse(text);
    if (data.error || data.detail || data.success === false)
      throw new MarketFailure("ERROR_RESPONSE");
    cap.set(url, { at: Date.now(), value: data });
    if (cap.size > 150) cap.delete(cap.keys().next().value!);
    return data;
  })();
  pending.set(url, work);
  try {
    return await work;
  } finally {
    pending.delete(url);
  }
}
const numeric = z
  .union([z.number(), z.string().regex(/^\d+(\.\d+)?$/)])
  .transform(Number)
  .pipe(z.number().finite().nonnegative());
const indianQuote = z.object({
  companyName: z.string(),
  companyProfile: z.object({ exchangeCodeNse: z.string(), isInId: z.string() }),
  currentPrice: z.object({ NSE: numeric }),
  industry: z.string(),
});
export async function indianData(symbol: SymbolId) {
  const q = indianQuote.parse(
    await providerGet("indianapi", "/stock?name=" + symbol),
  );
  if (q.companyProfile.exchangeCodeNse !== symbol)
    throw new MarketFailure("WRONG_SYMBOL");
  const h = z
    .object({
      datasets: z.array(
        z.object({
          metric: z.string(),
          label: z.string(),
          values: z.array(z.tuple([z.string(), numeric]).rest(z.unknown())),
          meta: z.object({ is_weekly: z.boolean().optional() }).passthrough(),
        }),
      ),
    })
    .parse(
      await providerGet(
        "indianapi",
        "/historical_data?stock_name=" + symbol + "&period=1yr&filter=price",
        86400000,
      ),
    );
  const p = h.datasets.find(
    (d) => d.metric === "Price" && /NSE/.test(d.label) && !d.meta.is_weekly,
  );
  if (!p?.values.length) throw new MarketFailure("EMPTY_HISTORY");
  return {
    identity: q,
    history: p.values,
    capability:
      "Stock history only; no documented permitted NIFTY 50 history or verified adjustment convention",
  };
}
const identity = z.object({
  symbol: z.string(),
  isin: z.string().min(6),
  exchange: z.literal("NSE"),
  company_name: z.string(),
  sector: z.string().nullable(),
  latest_price: z
    .object({ trade_date: z.iso.date(), close: z.number().positive() })
    .passthrough(),
});
const price = z.object({
  trade_date: z.iso.date(),
  close: z.number().positive(),
  open: z.number().positive().optional(),
  high: z.number().positive().optional(),
  low: z.number().positive().optional(),
  volume: z.number().nonnegative().optional(),
  adjusted_close: z.number().positive(),
  adjustment_factor: z.number().positive(),
});
const indexPrice = z.object({
  trade_date: z.iso.date(),
  close: z.number().positive(),
});
const action = z
  .object({
    action_type: z.string(),
    ex_date: z.iso.date().nullable(),
    subject: z.string(),
  })
  .passthrough();
async function pages<T>(path: string, schema: z.ZodType<T>, max = 4) {
  const out: T[] = [];
  for (let page = 1; page <= max; page++) {
    const r = z
      .object({
        data: z.array(schema),
        pagination: z.object({ total_pages: z.number().int().nonnegative() }),
      })
      .parse(
        await providerGet(
          "bharatstock",
          path +
            (path.includes("?") ? "&" : "?") +
            "page_size=100&page=" +
            page,
          86400000,
        ),
      );
    out.push(...r.data);
    if (page >= r.pagination.total_pages) return out;
  }
  throw new MarketFailure("PAGINATION_LIMIT");
}
export async function bharatSnapshot(symbol: SymbolId): Promise<Snapshot> {
  const q = identity.parse(
    await providerGet("bharatstock", "/v1/stocks/" + symbol + "?exchange=NSE"),
  );
  if (q.symbol !== symbol) throw new MarketFailure("WRONG_SYMBOL");
  const start = new Date(Date.now() - 365 * 86400000)
    .toISOString()
    .slice(0, 10);
  const stock = await pages(
    "/v1/stocks/" + symbol + "/prices?exchange=NSE&from=" + start,
    price,
  );
  const benchmark = await pages(
    "/v1/indices/NIFTY%2050/prices?from=" + start,
    indexPrice,
  );
  const actions = await pages(
    "/v1/stocks/" + symbol + "/corporate-actions?exchange=NSE",
    action,
  );
  const boundary =
    actions
      .filter(
        (a) =>
          ![
            "dividend",
            "split",
            "bonus",
            "meeting",
            "interest_payment",
            "preference_bonus",
            "buyback",
          ].includes(a.action_type),
      )
      .map((a) => a.ex_date || "9999-12-31")
      .sort()
      .at(-1) || "";
  const b = new Map(benchmark.map((r) => [r.trade_date, r.close]));
  const rows = stock
    .filter((r) => r.trade_date >= boundary && b.has(r.trade_date))
    .sort((a, b) => a.trade_date.localeCompare(b.trade_date))
    .map((r) => {
      if (
        Math.abs(r.adjusted_close - r.close * r.adjustment_factor) >
        Math.max(0.02, r.adjusted_close * 0.0001)
      )
        throw new MarketFailure("ADJUSTMENT_MISMATCH");
      return {
        date: r.trade_date,
        close: r.adjusted_close,
        benchmark: b.get(r.trade_date)!,
        volume: r.volume,
      };
    });
  if (!rows.length) throw new MarketFailure("MISSING_ALIGNED_HISTORY");
  const asOf = rows.at(-1)!,
    last = stock.find((r) => r.trade_date === q.latest_price.trade_date);
  // Intraday quote and NIFTY EOD feeds can publish on different schedules.
  // Research uses only the latest stock/NIFTY date common to both histories;
  // a newer quote remains a separate display mark and never enters returns.
  if (
    q.latest_price.trade_date < asOf.date ||
    q.latest_price.trade_date > new Date().toISOString().slice(0, 10)
  )
    throw new MarketFailure("AS_OF_MISMATCH");
  if (last && Math.abs(last.close - q.latest_price.close) > Math.max(0.02, last.close * 0.001))
    throw new MarketFailure("MARK_MISMATCH");
  const ref = "https://bharatstockapi.com/v1/stocks/" + symbol + "/prices";
  const doc = await companyFiling(symbol);
  return {
    symbol,
    mode: "Authorized",
    provider: "BharatStock · EOD",
    ref,
    retrieved: new Date().toISOString(),
    rows,
    documents: doc ? [doc] : [],
    releases: [],
    ohlcv: stock.map((r) => ({
      date: r.trade_date,
      open: r.open,
      high: r.high,
      low: r.low,
      close: r.close,
      volume: r.volume,
      adjustedClose: r.adjusted_close,
      adjustmentFactor: r.adjustment_factor,
    })),
    corporateActions: actions.map((a) => ({
      type: a.action_type,
      date: a.ex_date,
      subject: a.subject,
    })),
    metadata: {
      isin: q.isin,
      exchange: q.exchange,
      company: q.company_name,
      sector: q.sector || companies[symbol].sector,
      convention: "split-adjusted price return",
      priceKind: "Latest completed trading session; raw volume",
      mark: q.latest_price.close,
      markDate: q.latest_price.trade_date,
      actionsHash: createHash("sha256")
        .update(JSON.stringify(actions))
        .digest("hex"),
      sourceRefs: [
        ref,
        "https://bharatstockapi.com/v1/indices/NIFTY%2050/prices",
      ],
      coverage: [
        "identity",
        "OHLCV retrieved; adjusted close normalized",
        "corporate actions",
        "NIFTY 50",
        "SEC filing when mapped",
      ],
    },
  };
}
export const marketRouter = new MarketDataRouter([
  {
    id: "indianapi",
    configured: () => !!process.env.INDIAN_API_KEY,
    permitted: () => process.env.INDIAN_API_USAGE_CONFIRMED === "true",
    capabilities: ["quote", "stock-history", "fundamentals"],
    load: async () => {
      throw new MarketFailure("MISSING_BENCHMARK_AND_ADJUSTMENT");
    },
  },
  {
    id: "bharatstock",
    configured: () => !!process.env.BHARATSTOCK_API_KEY,
    permitted: () => process.env.BHARATSTOCK_USAGE_CONFIRMED === "true",
    capabilities: [
      "aligned-history",
      "quote",
      "OHLCV",
      "corporate-actions",
      "fundamentals",
    ],
    load: bharatSnapshot,
  },
]);
