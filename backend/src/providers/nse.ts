import { z } from "zod";
import {
  rowSchema,
  companies,
  type Snapshot,
  type SourceDoc,
  type SymbolId,
} from "../../../packages/shared/index.ts";
import { discover, nseUrls, bulletin } from "./external";
import { companyFiling } from "./sec";
const price = z.object({
  date: z.iso.date(),
  close: z.number().positive(),
  volume: z.number().nonnegative().optional(),
});
const equity = z.object({
  symbol: z.string(),
  data: z
    .array(price.extend({ symbol: z.string(), series: z.string() }))
    .min(1),
  next_end_date: z.string().nullable().optional(),
});
const index = z.object({ index: z.string(), data: z.array(price).min(1) });
const actions = z.object({
  symbol: z.string(),
  actions: z.array(
    z.object({
      exDate: z.iso.date(),
      actionType: z.string(),
      purpose: z.string(),
      adjustmentFactor: z.number().nullable().optional(),
    }),
  ),
});
type Action = z.infer<typeof actions>["actions"][number];
export function alignPrices(
  stock: z.infer<typeof price>[],
  bench: z.infer<typeof price>[],
  corporate: Action[],
) {
  // Raw prices can be compared within an uninterrupted share basis. Censor all history before the
  // latest non-cash event, including unknown actions. Never infer a split factor from its description.
  const boundary =
    corporate
      .filter((x) => x.actionType !== "DIVIDEND")
      .map((x) => x.exDate)
      .sort()
      .at(-1) || "";
  const dates = new Map(bench.map((x) => [x.date, x.close]));
  const closes = new Map(stock.map((x) => [x.date, x.close]));
  const volumes = new Map(stock.map((x) => [x.date, x.volume]));
  return [...closes.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([date, close]) =>
      date >= boundary && dates.has(date)
        ? [
            rowSchema.parse({
              date,
              close,
              benchmark: dates.get(date),
              ...(volumes.get(date) === undefined
                ? {}
                : { volume: volumes.get(date) }),
            }),
          ]
        : [],
    );
}
let mcp: ReturnType<typeof discover> | undefined;
const cached = new Map<string, { expires: number; data: Promise<unknown> }>();
function shared<T>(key: string, load: () => Promise<T>): Promise<T> {
  const entry = cached.get(key);
  if (entry && entry.expires > Date.now()) return entry.data as Promise<T>;
  const data = load().catch((e) => {
    cached.delete(key);
    throw e;
  });
  cached.set(key, { expires: Date.now() + 60000, data });
  return data;
}
export async function nseSnapshot(symbol: SymbolId): Promise<Snapshot> {
  if (
    process.env.NSE_LICENSE_CONFIRMED !== "true" ||
    !process.env.JUDGE_ACCESS_CODE
  )
    throw Error(
      "NSE research requires display, storage and paper-simulation rights and restricted judge access",
    );
  return shared("snapshot:" + symbol, async () => {
    mcp ??= discover(nseUrls[1]).catch((e) => {
      mcp = undefined;
      throw e;
    });
    const connection = await mcp;
    async function rpc(name: string, args: Record<string, unknown>) {
      const blocks = await connection.readTool(name, args);
      return JSON.parse(blocks.find((b) => b.type === "text")!.text);
    }
    const end = new Date().toISOString().slice(0, 10),
      yearAgo = new Date(Date.now() - 370 * 86400000)
        .toISOString()
        .slice(0, 10);
    const [i, ca] = await Promise.all([
      shared("nifty", async () =>
        index.parse(
          await rpc("get_index_history", {
            indexName: "Nifty 50",
            months: 12,
            endDate: end,
          }),
        ),
      ),
      rpc("get_corporate_actions", {
        symbol,
        fromDate: yearAgo,
        toDate: end,
      }).then((x) => actions.parse(x)),
    ]);
    if (i.index.toUpperCase() !== "NIFTY 50" || ca.symbol !== symbol)
      throw Error("Provider returned a different entity");
    let cursor = end;
    const quotes: z.infer<typeof price>[] = [];
    for (let chunk = 0; chunk < 4; chunk++) {
      const part = equity.parse(
        await rpc("get_stock_history", { symbol, months: 3, endDate: cursor }),
      );
      if (part.symbol !== symbol || part.data.some((b) => b.symbol !== symbol))
        throw Error("History identity mismatch");
      quotes.push(...part.data.filter((b) => b.series === "EQ"));
      if (!part.next_end_date || part.next_end_date >= cursor) break;
      cursor = part.next_end_date;
    }
    const rows = alignPrices(
      quotes,
      i.data,
      ca.actions.filter((a) => a.exDate <= end),
    );
    if (rows.length < 2)
      throw Error(
        "Insufficient uninterrupted aligned history after corporate actions",
      );
    const provider = "NSE MCP · licensed EOD",
      ref = nseUrls[1] + "#get_stock_history/" + symbol;
    const documents: SourceDoc[] = ca.actions
      .filter((x) => x.exDate <= end)
      .sort((a, b) => b.exDate.localeCompare(a.exDate))
      .slice(0, 1)
      .map((a) => {
        const fields = {
          symbol,
          exDate: a.exDate,
          actionType: a.actionType,
          purpose: a.purpose,
        };
        return {
          symbol,
          provider,
          source: "Exchange record",
          title: "Exchange corporate action record",
          ref: nseUrls[1] + "#get_corporate_actions/" + symbol + "/" + a.exDate,
          published: a.exDate + "T10:00:00.000Z",
          passage: JSON.stringify(fields),
          fact: {
            key: "exchange",
            value: 1,
            unit: "record",
            period: a.exDate,
            stance: 0,
          },
          locator: "get_corporate_actions → actions[exDate=" + a.exDate + "]",
        };
      });
    const f = await companyFiling(symbol);
    if (f) documents.push(f);
    const headlines = await shared("sebi", bulletin).catch(() => []);
    const related = headlines.filter(
      (x) =>
        x.title.toLowerCase().includes(companies[symbol].name.toLowerCase()) ||
        new RegExp("\\b" + symbol + "\\b", "i").test(x.title),
    );
    for (const h of related.slice(0, 2)) {
      const date = new Date(h.published);
      if (!Number.isFinite(date.valueOf())) continue;
      const time = date.toISOString();
      documents.push({
        symbol,
        provider: "SEBI RSS",
        source: "News",
        title: "Regulatory headline",
        ref: h.url,
        published: time,
        passage: h.title,
        fact: {
          key: "news",
          value: 1,
          unit: "headline",
          period: time.slice(0, 10),
          stance: 0,
        },
        locator: "rss.channel.item.title",
      });
      const tone = /penalty|enforcement|default/i.test(h.title)
        ? -1
        : /approval|approved/i.test(h.title)
          ? 1
          : 0;
      documents.push({
        symbol,
        provider: "SEBI RSS · headline lexicon",
        source: "Sentiment",
        title: "Observed headline tone",
        ref: h.url,
        published: time,
        passage: JSON.stringify({
          headline: h.title,
          tone,
          method:
            "penalty/enforcement/default = -1; approval/approved = +1; otherwise 0",
        }),
        fact: {
          key: "sentiment",
          value: tone,
          unit: "lexicon score",
          period: time.slice(0, 10),
          stance: 0,
        },
      });
    }
    return {
      symbol,
      mode: "Authorized",
      provider,
      ref,
      retrieved: new Date().toISOString(),
      rows,
      documents,
      releases: [],
    } satisfies Snapshot;
  });
}
