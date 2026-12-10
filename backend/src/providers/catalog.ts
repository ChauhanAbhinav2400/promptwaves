import type { SymbolId } from "../../../packages/shared/index.ts";
export const catalog: Record<SymbolId, { ir: string; cik?: string }> = {
  RELIANCE: { ir: "https://www.ril.com/investors" },
  TCS: { ir: "https://www.tcs.com/who-we-are/investor-relations" },
  INFY: { ir: "https://www.infosys.com/investors.html", cik: "0001067491" },
  HDFCBANK: {
    ir: "https://www.hdfcbank.com/personal/about-us/investor-relations",
    cik: "0001144967",
  },
  ICICIBANK: {
    ir: "https://www.icicibank.com/about-us/investor-relations",
    cik: "0001103838",
  },
  ITC: { ir: "https://www.itcportal.com/investor" },
};
export function isOfficialDocument(input: string) {
  try {
    const u = new URL(input);
    if (u.protocol !== "https:" || u.username || u.password || u.port || u.hash)
      return false;
    const h = u.hostname;
    if (["www.nseindia.in", "nsearchives.nseindia.com"].includes(h))
      return process.env.NSE_LICENSE_CONFIRMED === "true";
    return [
      "www.rbi.org.in",
      "rbi.org.in",
      "rbidocs.rbi.org.in",
      "www.sebi.gov.in",
      "sebi.gov.in",
      "www.sec.gov",
      "data.sec.gov",
      ...Object.values(catalog).map((c) => new URL(c.ir).hostname),
    ].includes(h);
  } catch {
    return false;
  }
}
export const feedPages = {
  RBI: "https://www.rbi.org.in/Scripts/rss.aspx",
  SEBI: "https://www.sebi.gov.in/rss.html",
  NSE: "https://www.nseindia.in/static/rss-feed",
};
