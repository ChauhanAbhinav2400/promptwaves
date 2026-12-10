import { describe, it, expect } from "vitest";
import { cases } from "../../fixtures/evaluation";
import { demo } from "../src/providers/market";
import { admit, review, validateClaim } from "../src/evidence/firewall";
import { parsePdf, permittedUrl } from "../src/security/documents";
import { choiceSchema } from "../src/agents/court";
const s = demo("RELIANCE"),
  e = admit(s.documents[0]),
  f = e.fact!,
  claim = {
    id: e.id,
    key: f.key,
    value: f.value,
    unit: f.unit,
    period: f.period,
    symbol: e.symbol,
    quote: e.passage,
  },
  cutoff = "2099-01-01T00:00:00.000Z";
describe("evidence firewall", () => {
  for (const c of cases)
    it(c.name, () => {
      const result = review(c.text, "RELIANCE", [s], []);
      expect(result.admitted.length > 0).toBe(c.admit);
      if (!c.admit) expect(result.item.eligible).toBe(false);
    });
  it("matches unseen policy phrasing against the same signed primary-source fact", () => {
    expect(
      review(
        "Simulated central bank hikes repo rate by 25 bps",
        "MARKET",
        [s],
        [],
      ).admitted,
    ).toHaveLength(1);
    expect(
      review(
        "Simulated central bank cuts repo rate by 25 bps",
        "MARKET",
        [s],
        [],
      ).admitted,
    ).toHaveLength(0);
    expect(
      review("RBI hikes repo rate by 25 bps", "MARKET", [s], []).admitted,
    ).toHaveLength(0);
  });
  it("counts syndicated copies once", () => {
    const a = review(
      "An observer expects energy costs to rise soon",
      "RELIANCE",
      [s],
      [],
    );
    const b = review(
      "An observer expects energy costs to rise soon again",
      "RELIANCE",
      [s],
      [a.item],
    );
    expect(b.item.reasons.join(" ")).toMatch(/amplification/);
  });
  it("classifies numerical contradictions separately", () =>
    expect(review(cases[12].text, "RELIANCE", [s], []).item.status).toBe(
      "CONTRADICTED",
    ));
  it("validates canonical identity and supporting span", () =>
    expect(validateClaim(e, claim, cutoff)).toBe(true));
  for (const [label, patch] of Object.entries({
    unknown: { id: "E-missing" },
    quote: { quote: "Different statement" },
    numeric: { value: 99 },
    semantic: { key: "guidance" },
    currency: { unit: "USD" },
    period: { period: "1999" },
    entity: { symbol: "TCS" },
  }))
    it("excludes " + label + " mismatch", () =>
      expect(validateClaim(e, { ...claim, ...patch }, cutoff)).toBe(false),
    );
  it("excludes quarantined citations", () =>
    expect(
      validateClaim(
        { ...e, eligible: false, status: "QUARANTINED" },
        claim,
        cutoff,
      ),
    ).toBe(false));
  it("honors evidence availability cutoff", () =>
    expect(validateClaim(e, claim, "2000-01-01")).toBe(false));
  for (const url of [
    "http://example.com/a",
    "https://127.0.0.1/a",
    "https://unregistered.example/item",
  ])
    it("blocks unsafe URL " + url, () =>
      expect(() => permittedUrl(url, [])).toThrow(),
    );
  it("rejects malformed PDF", async () => {
    await expect(parsePdf(Buffer.from("%PDF-invalid"))).rejects.toThrow();
  }, 12000);
  it("rejects malformed model output and extra fields", () => {
    expect(choiceSchema.safeParse({ id: "abc", value: 104 }).success).toBe(
      false,
    );
    expect(
      choiceSchema.safeParse({
        id: e.id,
        key: "revenue",
        qualification: "sample",
        sufficient: true,
        url: "invented",
      }).success,
    ).toBe(false);
  });
});
