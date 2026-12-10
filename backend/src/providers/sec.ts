import { z } from "zod";
import type { SourceDoc, SymbolId } from "../../../packages/shared/index.ts";
const filings: Partial<
  Record<SymbolId, { cik: string; taxonomy: string; concept: string }>
> = {
  INFY: {
    cik: "0001067491",
    taxonomy: "ifrs-full",
    concept: "RevenueFromContractsWithCustomers",
  },
  HDFCBANK: { cik: "0001144967", taxonomy: "us-gaap", concept: "Assets" },
  ICICIBANK: { cik: "0001103838", taxonomy: "us-gaap", concept: "Assets" },
};
const entry = z.object({
  val: z.number().finite(),
  end: z.iso.date(),
  start: z.iso.date().optional(),
  filed: z.iso.date(),
  accn: z.string(),
  form: z.string(),
});
const concept = z.object({
  cik: z.number(),
  tag: z.string(),
  units: z.record(z.string(), z.array(entry)),
});
const cache = new Map<SymbolId, { at: number; doc: SourceDoc | null }>();
const pending = new Map<SymbolId, Promise<SourceDoc | null>>();
export async function companyFiling(
  symbol: SymbolId,
): Promise<SourceDoc | null> {
  if (!process.env.SEC_USER_AGENT) return null;
  const hit = cache.get(symbol);
  if (hit && Date.now() - hit.at < 900000)
    return hit.doc ? structuredClone(hit.doc) : null;
  if (pending.has(symbol)) return pending.get(symbol)!;
  const work = loadFiling(symbol).then((doc) => {
    cache.set(symbol, { at: Date.now(), doc });
    return doc;
  });
  pending.set(symbol, work);
  try {
    return await work;
  } finally {
    pending.delete(symbol);
  }
}
async function loadFiling(symbol: SymbolId): Promise<SourceDoc | null> {
  const info = filings[symbol],
    agent = process.env.SEC_USER_AGENT;
  if (!info || !agent) return null;
  const ref =
    "https://data.sec.gov/api/xbrl/companyconcept/CIK" +
    info.cik +
    "/" +
    info.taxonomy +
    "/" +
    info.concept +
    ".json";
  try {
    const resp = await fetch(ref, {
      headers: { "User-Agent": agent },
      redirect: "error",
      signal: AbortSignal.timeout(6000),
    });
    if (!resp.ok) return null;
    const data = concept.parse(await resp.json());
    if (data.cik !== Number(info.cik) || data.tag !== info.concept) return null;
    const rows = Object.entries(data.units)
      .flatMap(([unit, items]) => items.map((x) => ({ ...x, unit })))
      .filter(
        (x) =>
          x.form === "20-F" && x.filed <= new Date().toISOString().slice(0, 10),
      )
      .sort(
        (a, b) => b.filed.localeCompare(a.filed) || b.end.localeCompare(a.end),
      );
    const first = rows[0];
    if (!first) return null;
    const passage = JSON.stringify({
      symbol,
      concept: data.tag,
      value: first.val,
      unit: first.unit,
      from: first.start,
      to: first.end,
      filed: first.filed,
      accession: first.accn,
    });
    return {
      symbol,
      provider: "SEC EDGAR XBRL",
      title: "Annual filing · " + data.tag,
      source: "Filing",
      ref,
      published: first.filed + "T23:59:59.000Z",
      passage,
      locator:
        "units." +
        first.unit +
        " · accession " +
        first.accn +
        " · period ending " +
        first.end,
      fact: {
        key: info.concept.startsWith("Revenue") ? "revenue" : "assets",
        value: first.val,
        unit: first.unit,
        period: first.end,
        stance: 0,
      },
    };
  } catch {
    return null;
  }
}
