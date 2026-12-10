import { it, expect } from "vitest";
import {
  checkExtraction,
  checkSupport,
  sourceMatches,
  type AtomicClaim,
} from "../src/evidence/claims";
const c: AtomicClaim = {
  text: "INFY revenue was INR 123 crore in Q2 FY2026.",
  entity: "INFY",
  aliases: [],
  event: "revenue",
  metric: "revenue",
  value: 123,
  unit: "crore",
  currency: "INR",
  period: "Q2 FY2026",
  eventDate: "",
  comparisonPeriod: "",
  requiredSource: "issuer",
  material: true,
};
const quote = c.text,
  document = "2026-11-13. " + quote;
it("validates literal claim fields and an exact dated original passage", () => {
  expect(checkExtraction(c, c.text)).toBe("");
  expect(checkSupport(c, quote, document, "2026-11-13")).toBe("");
  expect(sourceMatches(c, "https://www.infosys.com/investors/report.pdf")).toBe(
    true,
  );
});
it.each([
  { value: 124 },
  { unit: "million" },
  { currency: "USD" as const },
  { period: "Q3 FY2026" },
  { comparisonPeriod: "Q2 FY2025" },
  { eventDate: "2026-11-14" },
])("rejects changed extraction fields %j", (patch) => {
  expect(checkExtraction({ ...c, ...patch }, c.text)).not.toBe("");
  expect(
    checkSupport({ ...c, ...patch }, quote, document, "2026-11-13"),
  ).not.toBe("");
});
it("does not accept a valid date invented outside original text", () =>
  expect(checkSupport(c, quote, document, "2026-11-12")).not.toBe(""));
it("does not accept another issuer's domain or a discovery snippet", () => {
  expect(sourceMatches(c, "https://www.ril.com/investors/report.pdf")).toBe(
    false,
  );
  expect(
    checkSupport(c, quote, "Search result without original", "2026-11-13"),
  ).not.toBe("");
});
it("does not turn an investigation or negation into guilt", () => {
  const claim = {
    ...c,
    text: "INFY committed revenue fraud of INR 123 crore in Q2 FY2026.",
  };
  const q = "INFY denies revenue fraud of INR 123 crore in Q2 FY2026.";
  expect(checkSupport(claim, q, "2026-11-13 " + q, "2026-11-13")).toMatch(
    /qualification/,
  );
});
