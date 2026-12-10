import { z } from "zod";
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import { catalog } from "./catalog";
import { fetchDocument } from "../security/documents";
import { clean, indicators } from "../evidence/firewall";
import type {
  SourceDoc,
  SymbolId,
  Fact,
} from "../../../packages/shared/index.ts";
export function filingText(html: string) {
  return clean(
    html
      .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
      .replace(/<[^>]*>/g, " ")
      .replace(/&#(x[\da-f]+|\d+);/gi, (_, n) => {
        const v =
          n[0].toLowerCase() === "x" ? parseInt(n.slice(1), 16) : Number(n);
        return v > 0 && v <= 0x10ffff ? String.fromCodePoint(v) : " ";
      })
      .replace(/&nbsp;/gi, " ")
      .replace(/&middot;/gi,"\u00b7")
      .replace(/&amp;/gi, "&")
      .replace(/&(?:ldquo|rdquo);/gi, '"')
      .replace(/&(?:lsquo|rsquo);/gi, "'")
      .replace(/&(?:ndash|mdash);/gi, "-"),
  );
}
const cache = new Map<string, { at: number; text: string }>();
let queue = Promise.resolve();
let deniedUntil = 0;
async function get(url: string) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < 900000) return hit.text;
  const dir=resolve(process.env.DATA_DIR||'.data','sec-cache'),path=resolve(dir,createHash('sha256').update(url).digest('hex')+'.json');
  try{const saved=JSON.parse(await readFile(path,'utf8'));if(saved.url===url&&Date.now()-saved.at<86400000&&saved.hash===createHash('sha256').update(saved.text).digest('hex')){cache.set(url,saved);return saved.text as string}}catch{/* Missing or invalid cache is retrieved again. */}
  if (url.startsWith("https://www.sec.gov/") && Date.now() < deniedUntil)
    throw Error("SEC archive access denied; cooldown");
  const task = queue.then(async () => {
    await new Promise((r) => setTimeout(r, 150));
    try {
      const r = await fetchDocument(url, [url]);
      const text = r.data.toString("utf8");
      cache.set(url, { at: Date.now(), text });
      await mkdir(dir,{recursive:true});await writeFile(path,JSON.stringify({url,at:Date.now(),text,hash:createHash('sha256').update(text).digest('hex')}));
      return text;
    } catch (e) {
      if (/HTTP 403|HTTP 429/.test(String(e)))
        deniedUntil = Date.now() + 900000;
      throw e;
    }
  });
  queue = task.then(
    () => {},
    () => {},
  );
  return task;
}
export function archiveUrl(cik: string, accession: string, file: string) {
  if (
    !/^\d{10}$/.test(cik) ||
    !/^\d{10}-\d{2}-\d{6}$/.test(accession) ||
    !/^[a-zA-Z0-9_.-]+\.html?$/.test(file)
  )
    throw Error("Invalid SEC archive identity");
  return `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accession.replaceAll("-", "")}/${file}`;
}
export function extractFinancial(
  text: string,
  symbol: SymbolId,
  url: string,
  filed: string,
): SourceDoc[] {
  const name =
    symbol === "INFY"
      ? /Infosys/i
      : symbol === "HDFCBANK"
        ? /HDFC\s+Bank/i
        : /ICICI\s+Bank/i;
  if (!name.test(text)) return [];
  const period = text.match(
    /(?:quarter|half.year|six months)[^.!?]{0,60}?(?:September|June|March|December)\s+\d{1,2},?\s+20\d{2}/i,
  )?.[0];
  if (!period) return [];
  const definitions: [Fact["key"], RegExp][] = [
    [
      "netInterestIncome",
      /Net interest income.{0,280}?\bto\s*\u20b9\s*([\d,]+(?:\.\d+)?)\s*(billion|crore)/i,
    ],
    ["netInterestMargin", /Net interest margin was(?: at)?\s*([\d.]+)\s*(%)/i],
    ["grossNpa", /Gross non-performing assets were at\s*([\d.]+)\s*(%)/i],
    ["netNpa", /Net non-performing assets were at\s*([\d.]+)\s*(%)/i],
    [
      "capitalAdequacy",
      /(?:total )capital adequacy ratio (?:was|stood at)\s*([\d.]+)\s*(%)/i,
    ],
    [
      "depositGrowth",
      /(?:total|period-end) deposits grew by\s*([\d.]+)\s*(%)/i,
    ],
    ["loanGrowth", /(?:total loans|loan portfolio) grew by\s*([\d.]+)\s*(%)/i],
    ["profitGrowth", /Profit after tax increased by\s*([\d.]+)\s*(%)/i],
    [
      "operatingMargin",
      /Operating margin was(?: stable)?(?: at)?\s*([\d.]+)\s*(%)/i,
    ],
    ["revenue", /Reported revenues at\s*\$([\d,]+(?:\.\d+)?)\s*(million)/i],
  ];
  const out: SourceDoc[] = [];
  for (const [key, re] of definitions) {
    const m = re.exec(text);
    if (!m) continue;
    const begin = m.index;
    const passage = text.slice(begin, Math.min(text.length, begin + 650));
    if (indicators(passage).length) continue;
    const value = Number(m[1].replaceAll(",", ""));
    if (!Number.isFinite(value)) continue;
    const basis=passage.slice(0,180).match(/on a (standalone|consolidated) basis/i);
    const classification=basis?.[1].toLowerCase()||'unspecified';
    const point=['grossNpa','netNpa','capitalAdequacy','depositGrowth','loanGrowth'].includes(key);
    const date=period.match(/(?:September|June|March|December)\s+\d{1,2},?\s+20\d{2}/i)?.[0];
    const localPeriod=point?passage.match(/(?:as on|at)\s+((?:September|June|March|December)\s+\d{1,2},?\s+20\d{2})/i)?.[0]:passage.match(/Q[1-4]-20\d{2}|quarter ended (?:September|June|March|December)\s+\d{1,2},?\s+20\d{2}/i)?.[0];
    const metricPeriod=localPeriod||(point?'As of ':'Quarter ended ')+date;
    out.push({
      symbol,
      source: "Filing",
      provider: "SEC EDGAR original filing",
      ref: url,
      published: filed + "T23:59:59.000Z",
      title: "Financial results - " + key,
      passage,
      locator: (
        "Original text offset " +
        begin +
        "; " +
        classification +
        " section; " +
        metricPeriod
      ).slice(0, 350),
      fact: {
        key,
        value,
        unit: m[2] === "%" ? "%" : (key === "revenue" ? "USD " : "INR ") + m[2],
        period: metricPeriod.slice(0, 70),
        stance: 0,
      },
    });
  }
  return out;
}
const submissions = z.object({
  cik: z.union([z.string(), z.number()]),
  name: z.string(),
  filings: z.object({
    recent: z.object({
      form: z.array(z.string()),
      filingDate: z.array(z.string()),
      accessionNumber: z.array(z.string()),
      primaryDocument: z.array(z.string()),
      primaryDocDescription: z.array(z.string()).optional(),
    }),
  }),
});
export async function discoverFinancials(symbol: SymbolId) {
  const cik = catalog[symbol].cik,
    documents: SourceDoc[] = [],
    attempts: string[] = [];
  if (!cik || !process.env.SEC_USER_AGENT) return { documents, attempts };
  try {
    const data = submissions.parse(
      JSON.parse(
        await get("https://data.sec.gov/submissions/CIK" + cik + ".json"),
      ),
    );
    if (
      Number(data.cik) !== Number(cik) ||
      !(
        symbol === "INFY"
          ? /infosys/i
          : symbol === "HDFCBANK"
            ? /hdfc\s+bank/i
            : /icici\s+bank/i
      ).test(data.name)
    )
      throw Error("SEC issuer identity mismatch");
    const r = data.filings.recent,
      today = new Date().toISOString().slice(0, 10);
    const candidates = r.form
      .map((form, i) => ({ form, i }))
      .filter(
        ({ form, i }) =>
          ["6-K", "20-F"].includes(form) &&
          r.filingDate[i] <= today &&
          Date.now() - Date.parse(r.filingDate[i]) < 550 * 86400000,
      )
      .sort((a, b) => r.filingDate[b.i].localeCompare(r.filingDate[a.i]))
      .slice(0, 30);
    for (const { i, form } of candidates) {
      const url = archiveUrl(cik, r.accessionNumber[i], r.primaryDocument[i]);
      try {
        const html = await get(url),
          text = filingText(html);
        documents.push(...extractFinancial(text, symbol, url, r.filingDate[i]));
        if (documents.length >= 2) break;
        if (
          /financial results|results of operations|press release|earnings/i.test(
            text,
          )
        ) {
          const links = [
            ...html.matchAll(/href\s*=\s*["']([^"'#]+\.htm[l]?)["']/gi),
          ]
            .map((m) => m[1])
            .filter((s) => /^[\w.-]+$/.test(s) && /ex|99/i.test(s))
            .slice(0, 3);
          for (const link of links) {
            const ref = archiveUrl(cik, r.accessionNumber[i], link);
            const body = filingText(await get(ref));
            documents.push(
              ...extractFinancial(body, symbol, ref, r.filingDate[i]),
            );
            if (documents.length >= 2) break;
          }
        }
        attempts.push(form + " " + r.accessionNumber[i] + " inspected");
        if (documents.length >= 2) break;
      } catch (e) {
        attempts.push(url + " � " + String(e).slice(0, 150));
        if (/403|429|cooldown/.test(String(e))) break;
      }
    }
  } catch (e) {
    attempts.push(String(e));
  }
  return { documents, attempts };
}
