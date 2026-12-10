import { z } from "zod";
import { catalog, isOfficialDocument } from "./catalog";
import { companies, type SymbolId } from "../../../packages/shared/index.ts";
const cache = new Map<
  string,
  { at: number; results: { url: string; title: string }[] }
>();
const pending = new Map<string, Promise<{ url: string; title: string }[]>>();
export const searchHealth = {
  configured: () => !!process.env.TAVILY_API_KEY,
  lastSuccess: "",
  lastError: "",
  requests: 0,
  ms: 0,
};
const events = [
  "revenue",
  "profit",
  "earnings",
  "guidance",
  "policy",
  "repo",
  "rate",
  "penalty",
  "acquisition",
  "split",
  "bonus",
  "auditor",
  "disruption",
  "debt",
  "credit",
  "fraud",
  "results",
  "annual",
];
export function controlledQuery(raw: string, symbol: SymbolId | "MARKET") {
  const types = events
      .filter((w) => new RegExp("\\b" + w + "\\b", "i").test(raw))
      .slice(0, 3),
    years = raw.match(/\b20[12]\d\b/g) || [];
  const name = /\brbi\b|reserve bank|\brepo\b/i.test(raw)
    ? "Reserve Bank of India"
    : /\bsebi\b/i.test(raw)
      ? "SEBI"
      : symbol === "MARKET"
        ? "Indian regulatory announcement"
        : companies[symbol].name;
  return [name, ...types, ...new Set(years), "official disclosure"].join(" ");
}
export async function searchOfficial(raw: string, symbol: SymbolId | "MARKET") {
  if (!process.env.TAVILY_API_KEY) throw Error("Tavily UNCONFIGURED");
  const query = controlledQuery(raw, symbol),
    cached = cache.get(query);
  if (cached && Date.now() - cached.at < 900000)
    return { query, results: cached.results, cached: true };
  if (pending.has(query))
    return { query, results: await pending.get(query)!, cached: true };
  const work = (async () => {
    const start = Date.now();
    searchHealth.requests++;
    try {
      const domains = [
        "rbi.org.in",
        "sebi.gov.in",
        "sec.gov",
        ...(symbol === "MARKET"
          ? Object.values(catalog).map((c) => new URL(c.ir).hostname)
          : [new URL(catalog[symbol].ir).hostname]),
        ...(process.env.NSE_LICENSE_CONFIRMED === "true"
          ? ["nseindia.in", "nsearchives.nseindia.com"]
          : []),
      ];
      const r = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + process.env.TAVILY_API_KEY,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          query,
          search_depth: "basic",
          max_results: Math.min(
            5,
            Number(process.env.INVESTIGATION_MAX_DOCUMENTS || 5),
          ),
          include_domains: domains,
          include_answer: false,
          include_raw_content: false,
        }),
        signal: AbortSignal.timeout(12000),
      });
      if (!r.ok) throw Error("HTTP " + r.status);
      const data = z
        .object({
          results: z.array(z.object({ url: z.url(), title: z.string() })),
        })
        .parse(await r.json());
      const results = data.results.filter((r) => isOfficialDocument(r.url));
      cache.set(query, { at: Date.now(), results });
      if (cache.size > 100) cache.delete(cache.keys().next().value!);
      searchHealth.lastSuccess = new Date().toISOString();
      searchHealth.lastError = "";
      return results;
    } catch (e) {
      searchHealth.lastError =
        (e as Error).name === "ZodError"
          ? "INVALID_RESPONSE"
          : /^HTTP \d+$/.test((e as Error).message)
            ? (e as Error).message
            : "NETWORK";
      throw Error("Tavily " + searchHealth.lastError);
    } finally {
      searchHealth.ms = Date.now() - start;
    }
  })();
  pending.set(query, work);
  try {
    return { query, results: await work, cached: false };
  } finally {
    pending.delete(query);
  }
}
