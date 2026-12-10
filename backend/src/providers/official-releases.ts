import {
  tickers,
  type SourceDoc,
  type SymbolId,
} from "../../../packages/shared/index.ts";
import type { investigate } from "./investigation";
// Deliberately narrow. Every released fact retains the literal official passage.
// No inference from headlines or unsupported free-form financial claims.
export function officialReleases(
  result: Awaited<ReturnType<typeof investigate>>,
  scope: SymbolId | "MARKET",
): SourceDoc[] {
  const releases: SourceDoc[] = [];
  for (const d of result.documents) {
    const host = new URL(d.url).hostname;
    if (
      !["www.rbi.org.in", "rbi.org.in", "rbidocs.rbi.org.in"].includes(host) ||
      d.threats.length
    )
      continue;
    if (!/(?:Z|GMT|UTC|[+-]\\d{2}:?\\d{2})$/i.test(d.published.trim()))
      continue;
    const at = Date.parse(d.published);
    if (
      !Number.isFinite(at) ||
      at > Date.now() ||
      Date.now() - at > 30 * 86400000
    )
      continue;
    const match = d.text.match(
      /[^.!?]{0,120}\b(?:raise[ds]?|increase[ds]?|reduce[ds]?|cut|lower(?:ed|s)?)\s+(?:the\s+)?policy repo rate[^.!?]{0,120}?by\s+(\d+(?:\.\d+)?)\s+basis points\b[^!?]{0,100}/i,
    );
    if (!match) continue;
    const amount = Number(match[1]);
    if (!(amount > 0 && amount <= 500)) continue;
    const direction = /\b(?:reduce|cut|lower)/i.test(match[0]) ? -1 : 1;
    for (const symbol of scope === "MARKET" ? tickers : [scope])
      releases.push({
        symbol,
        source: "Policy release",
        provider: "RBI official document",
        title: d.title.slice(0, 180),
        ref: d.url,
        published: new Date(at).toISOString(),
        passage: match[0].trim().slice(0, 2400),
        locator: "Literal policy repo rate change passage",
        fact: {
          key: "rate",
          value: direction * amount,
          unit: "basis points",
          period: new Date(at).toISOString().slice(0, 10),
          stance: direction === 1 ? -1 : 1,
        },
      });
  }
  return releases;
}
