import { XMLParser } from "fast-xml-parser";
import { fetchDocument, parsePdf } from "../security/documents";
import { clean, indicators, digest } from "../evidence/firewall";
import { searchOfficial } from "./tavily";
import { companyFiling } from "./sec";
import { discoverFinancials } from "./sec-filings";
import type { SourceDoc } from "../../../packages/shared/index.ts";
import { isOfficialDocument } from "./catalog";
import { feedPages, catalog } from "./catalog";
import { companies, type SymbolId } from "../../../packages/shared/index.ts";
export function normalizeFeedUrl(raw: string) {
  try {
    const u = new URL(raw),
      prefix = "/https://" + u.host + "/";
    return u.pathname.startsWith(prefix)
      ? u.href.slice(u.origin.length + 1)
      : u.href;
  } catch {
    return raw;
  }
}
export function documentText(raw: string) {
  // Scripts/styles are never executed or supplied to models. Hidden HTML text and comments remain inspectable.
  return raw.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ");
}
export type SourceName = keyof typeof feedPages;
const feedCache = new Map<SourceName, { at: number; items: Headline[] }>();
const deniedOrigins = new Map<string, number>();
export function clearInvestigationCache() {
  feedCache.clear();
  deniedOrigins.clear();
}
export type Headline = {
  title: string;
  url: string;
  published: string;
  provider: SourceName | "Official discovery";
};
const allowed = (url: string, source: SourceName | "Official discovery") => {
  if (source === "Official discovery") return isOfficialDocument(url);
  try {
    const h = new URL(url).hostname;
    return source === "RBI"
      ? ["rbi.org.in", "www.rbi.org.in", "rbidocs.rbi.org.in"].includes(h)
      : source === "SEBI"
        ? ["sebi.gov.in", "www.sebi.gov.in"].includes(h)
        : ["www.nseindia.in", "nsearchives.nseindia.com"].includes(h);
  } catch {
    return false;
  }
};
export async function sourceHeadlines(source: SourceName): Promise<Headline[]> {
  if (source === "NSE" && process.env.NSE_LICENSE_CONFIRMED !== "true")
    throw Error("PERMISSION REQUIRED");
  const cached = feedCache.get(source);
  if (cached && Date.now() - cached.at < 900000) return cached.items;
  const landing = feedPages[source];
  let url =
    source === "SEBI"
      ? "https://www.sebi.gov.in/sebirss.xml"
      : source === "RBI"
        ? "https://rbi.org.in/pressreleases_rss.xml"
        : "";
  if (!url) {
    const { data } = await fetchDocument(landing, [landing]);
    const links = [
      ...data
        .toString()
        .matchAll(/(?:href|src)\s*=\s*["']([^"']+\.xml(?:\?[^"']*)?)["']/gi),
    ]
      .map((m) => new URL(m[1].replaceAll("&amp;", "&"), landing).href)
      .filter((u) => allowed(u, source));
    url = links.find((u) => /announcement/i.test(u)) || "";
    if (!url)
      throw Error("No announcement RSS link discovered on official page");
  }
  const { data } = await fetchDocument(url, [url]),
    xml = new XMLParser({ processEntities: false }).parse(data.toString());
  const input = xml?.rss?.channel?.item ?? xml?.["rdf:RDF"]?.item;
  const rows = Array.isArray(input) ? input : input ? [input] : [];
  const items = rows
    .slice(0, 60)
    .map((r: Record<string, unknown>) => ({
      title: clean(String(r.title || "")),
      url: normalizeFeedUrl(String(r.link || "")),
      published: String(r.pubDate || r["dc:date"] || ""),
      provider: source,
    }))
    .filter((r) => r.title && allowed(r.url, source));
  if (!items.length) throw Error("Feed did not contain valid linked documents");
  feedCache.set(source, { at: Date.now(), items });
  return items;
}
export async function investigate(query: string, symbol: SymbolId | "MARKET") {
  const requested = new Set(
    (query.match(/https:\/\/[^\s<>"']+/g) || [])
      .filter(isOfficialDocument)
      .slice(0, 5),
  );
  const attempts: string[] = [],
    documents: {
      url: string;
      title: string;
      published: string;
      retrieved: string;
      text: string;
      hash: string;
      threats: string[];
      record?: SourceDoc;
    }[] = [];
  const words =
    clean(query)
      .toLowerCase()
      .match(/[a-z]{4,}/g) || [];
  const score = (h: Headline) =>
    requested.has(h.url)
      ? 2000
      : h.provider === "Official discovery"
        ? 1001
        : clean(h.title).toLowerCase() === clean(query).toLowerCase()
          ? 1000
          : words.filter((w) => h.title.toLowerCase().includes(w)).length;
  const company =
    symbol === "MARKET" ? "" : companies[symbol].name.toLowerCase();
  // EDGAR is an independent official alternative when issuer IR denies access.
  if (symbol !== "MARKET") {
    const filing = await companyFiling(symbol);
    if (filing) {
      documents.push({
        url: filing.ref,
        title: filing.title,
        published: filing.published,
        retrieved: new Date().toISOString(),
        text: filing.passage,
        hash: digest(filing.passage),
        threats: indicators(filing.passage),
        record: filing,
      });
      attempts.push(
        "SEC EDGAR · independently retrieved structured filing record; exact fields retained at " +
          filing.locator,
      );
    }
  }
  if (symbol !== "MARKET") {
    const filings = await discoverFinancials(symbol);
    attempts.push(...filings.attempts);
    for (const filing of filings.documents)
      documents.push({
        url: filing.ref,
        title: filing.title,
        published: filing.published,
        retrieved: new Date().toISOString(),
        text: filing.passage,
        hash: digest(filing.passage),
        threats: indicators(filing.passage),
        record: filing,
      });
  }
  const feeds = await Promise.allSettled(
    (["RBI", "SEBI", "NSE"] as const).map(async (name) => ({
      name,
      items: await sourceHeadlines(name),
    })),
  );
  const candidates: Headline[] = [];
  if (process.env.TAVILY_API_KEY)
    try {
      const search = await searchOfficial(query, symbol);
      attempts.push(
        "Tavily · " +
          search.query +
          " · " +
          search.results.length +
          " original-source candidates" +
          (search.cached ? " · cached" : ""),
      );
      candidates.push(
        ...search.results.map((r) => ({
          ...r,
          published: "",
          provider: "Official discovery" as const,
        })),
      );
    } catch (e) {
      attempts.push((e as Error).message + " · falling back to official feeds");
    }
  for (const url of requested)
    candidates.unshift({
      url,
      title: "Submitted official source",
      published: "",
      provider: "Official discovery",
    });
  feeds.forEach((r, i) => {
    const name = (["RBI", "SEBI", "NSE"] as const)[i];
    if (r.status === "rejected") {
      attempts.push(
        name +
          " · " +
          (r.reason?.message === "PERMISSION REQUIRED"
            ? "PERMISSION REQUIRED"
            : "feed unavailable"),
      );
      return;
    }
    attempts.push(
      name + " · searched " + r.value.items.length + " recent source headlines",
    );
    candidates.push(
      ...r.value.items.filter((h) => {
        const title = h.title.toLowerCase();
        return (
          requested.has(h.url) ||
          (company && title.includes(company)) ||
          (/\bpolicy|\brepo|\bmonetary/i.test(query) &&
            /monetary policy|repo rate/i.test(title)) ||
          words.filter((w) => title.includes(w)).length >=
            Math.max(2, Math.ceil(new Set(words).size * 0.5))
        );
      }),
    );
  });
  let retrievals = 0;
  const maxDocuments = Math.min(
    5,
    Number(process.env.INVESTIGATION_MAX_DOCUMENTS || 5),
  );
  for (const h of [...new Map(candidates.map((x) => [x.url, x])).values()].sort(
    (a, b) => score(b) - score(a),
  )) {
    if (retrievals >= maxDocuments) break;
    const origin = new URL(h.url).origin;
    if ((deniedOrigins.get(origin) || 0) > Date.now()) {
      attempts.push(
        origin + " · recent HTTP 403; using alternative official sources",
      );
      continue;
    }
    try {
      retrievals++;
      let r = await fetchDocument(h.url, [h.url]),
        ref = h.url;
      if (!r.pdf) {
        const html = r.data.toString("utf8");
        const links = [
          ...html.matchAll(/(?:src|href)\s*=\s*["']([^"']+\.pdf[^"']*)["']/gi),
        ]
          .map((m) => {
            const u = new URL(m[1].replaceAll("&amp;", "&"), h.url);
            return u.searchParams.get("file") || u.href;
          })
          .filter((u) => allowed(u, h.provider));
        if (links.length && retrievals < maxDocuments) {
          try {
            retrievals++;
            const linked = await fetchDocument(links[0], [links[0]]);
            if (!linked.pdf) throw Error("Expected PDF");
            ref = links[0];
            r = linked;
          } catch {
            attempts.push(
              links[0] +
                " · linked PDF unavailable; checking original HTML document",
            );
            if (
              !clean(documentText(html))
                .toLowerCase()
                .includes(clean(h.title).toLowerCase())
            )
              throw Error("Original document text unavailable");
          }
        }
      }
      if (/\.pdf(?:[?#]|$)/i.test(ref) && !r.pdf)
        throw Error("PDF link returned a non-PDF response");
      const raw = r.pdf ? await parsePdf(r.data) : r.data.toString("utf8"),
        inspect = r.pdf ? raw : documentText(raw);
      const text = clean(inspect);
      if (!text) throw Error("Empty document");
      documents.push({
        ...h,
        url: ref,
        retrieved: new Date().toISOString(),
        text: text.slice(0, 24000),
        hash: digest(raw),
        threats: indicators(inspect),
      });
      attempts.push(
        h.url +
          " · retrieved full document (" +
          text.length +
          " text characters; retained at most 24000)",
      );
    } catch (e) {
      if (/HTTP 403/.test((e as Error).message))
        deniedOrigins.set(origin, Date.now() + 900000);
      attempts.push(
        h.url +
          " · document retrieval failed or exceeded limits: " +
          ((e as Error).name === "AbortError"
            ? "TIMEOUT"
            : (e as Error).message.slice(0, 100)),
      );
    }
  }
  if (symbol !== "MARKET")
    attempts.push("Issuer resource catalog · " + catalog[symbol].ir);
  return { query, verification: "UNVERIFIED", attempts, documents };
}
