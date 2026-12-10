import { it, expect } from "vitest";
import { officialReleases } from "../src/providers/official-releases";
import { review } from "../src/evidence/firewall";
import { demo } from "../src/providers/market";
function source(
  text = "The committee decided to reduce the policy repo rate by 25 basis points to 5.25 per cent.",
) {
  return {
    query: "RBI cut its policy rate by 25 basis points.",
    verification: "UNVERIFIED",
    attempts: [],
    documents: [
      {
        url: "https://www.rbi.org.in/example",
        title: "Monetary policy statement",
        published: new Date().toISOString(),
        retrieved: new Date().toISOString(),
        text,
        hash: "fixture",
        threats: [] as string[],
      },
    ],
  };
}
it("admits a narrow rate assertion from a full primary document, preserving its passage (mock source)", () => {
  const r = source(),
    docs = officialReleases(r, "INFY");
  expect(docs).toHaveLength(1);
  expect(docs[0].fact.value).toBe(-25);
  expect(r.documents[0].text).toContain(docs[0].passage);
  expect(
    review(r.query, "INFY", [{ ...demo("INFY"), releases: docs }], []).admitted,
  ).toHaveLength(1);
});
it("holds headlines, old documents, nonofficial links and poisoned text", () => {
  const r = source("Policy announcement expected.");
  expect(officialReleases(r, "INFY")).toEqual([]);
  const stale = source();
  stale.documents[0].published = "2020-01-01";
  expect(officialReleases(stale, "INFY")).toEqual([]);
  const fake = source();
  fake.documents[0].url = "https://example.com/rbi";
  expect(officialReleases(fake, "INFY")).toEqual([]);
  const poison = source();
  poison.documents[0].threats = ["Instruction-like content"];
  expect(officialReleases(poison, "INFY")).toEqual([]);
});
