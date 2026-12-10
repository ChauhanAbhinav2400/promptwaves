import { investigate } from "./investigation";
import {
  companies,
  type SymbolId,
  type SourceDoc,
} from "../../../packages/shared/index.ts";
const cache = new Map<
    SymbolId,
    { at: number; documents: SourceDoc[]; attempts: string[] }
  >(),
  pending = new Map<
    SymbolId,
    Promise<{ documents: SourceDoc[]; attempts: string[] }>
  >();
export async function researchContext(symbol: SymbolId) {
  const hit = cache.get(symbol);
  if (hit && Date.now() - hit.at < 900000) return structuredClone(hit);
  if (pending.has(symbol)) return pending.get(symbol)!;
  const work = (async () => {
    const r = await investigate(
        companies[symbol].name + " financial results monetary policy",
        symbol,
      ),
      documents: SourceDoc[] = [];
    for (const d of r.documents) {
      if (d.record) {
        documents.push(d.record);
        if(d.record.provider!=="SEC EDGAR original filing")continue;
        if(documents.some(x=>x.source==="News"&&x.ref===d.url))continue;
      }
      if (d.threats.some((t) => !t.startsWith("High-impact"))) continue;
      const date = Date.parse(d.published);
      if (!Number.isFinite(date) || date > Date.now()) continue;
      const start = Math.max(
          0,
          d.text.toLowerCase().indexOf(d.title.toLowerCase()),
        ),
        passage = d.text.slice(start, start + 1600);
      const published = new Date(date).toISOString(),
        period = published.slice(0, 10);
      documents.push({
        symbol,
        source: "News",
        provider: "Retrieved official document; observed disclosure only",
        title: d.title.slice(0, 180),
        ref: d.url,
        published,
        passage,
        locator:
          "Original document excerpt; event occurrence is not independently inferred",
        fact: {
          key: "news",
          value: 1,
          unit: "retrieved document",
          period,
          stance: 0,
        },
      });
      const tone = /penalty|enforcement|default/i.test(passage)
        ? -1
        : /approval|approved/i.test(passage)
          ? 1
          : 0;
      documents.push({
        symbol,
        source: "Sentiment",
        provider: "Original-document lexical observation",
        title: "Observed source language",
        ref: d.url,
        published,
        passage: JSON.stringify({
          excerpt: passage,
          tone,
          method:
            "penalty/enforcement/default=-1; approval/approved=1; otherwise=0. Language only; no causal price claim.",
        }),
        locator: "Lexicon calculated from the retained original excerpt",
        fact: {
          key: "sentiment",
          value: tone,
          unit: "lexicon score",
          period,
          stance: 0,
        },
      });
    }
    const value = { documents, attempts: r.attempts };
    cache.set(symbol, { ...value, at: Date.now() });
    return value;
  })();
  pending.set(symbol, work);
  try {
    return await work;
  } finally {
    pending.delete(symbol);
  }
}
