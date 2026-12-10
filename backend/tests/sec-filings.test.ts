import { it, expect } from "vitest";
import {
  archiveUrl,
  extractFinancial,
  filingText,
} from "../src/providers/sec-filings";
it("validates archive components", () => {
  expect(() =>
    archiveUrl("0001144967", "0001193125-26-424680", "../bad.htm"),
  ).toThrow();
  expect(
    archiveUrl("0001144967", "0001193125-26-424680", "ex99.htm"),
  ).toContain("/1144967/000119312526424680/ex99.htm");
});
it("extracts literal bank observations with units and rejects wrong issuer", () => {
  const text = filingText(
    "<p>HDFC Bank standalone results for the quarter ended September 30, 2026.</p><p>Net interest income grew by 9.7% to &#8377; 346.2 billion from &#8377; 315.5 billion. Net interest margin was at 3.16% on total assets.</p>",
  );
  const docs = extractFinancial(
    text,
    "HDFCBANK",
    "https://www.sec.gov/x",
    "2026-10-19",
  );
  expect(docs.find((d) => d.fact.key === "netInterestIncome")?.fact.value).toBe(
    346.2,
  );
  expect(docs.find((d) => d.fact.key === "netInterestMargin")?.fact.value).toBe(
    3.16,
  );
  expect(docs.every((d) => text.includes(d.passage))).toBe(true);
  expect(
    extractFinancial(text, "ICICIBANK", "https://www.sec.gov/x", "2026-10-19"),
  ).toEqual([]);
});
