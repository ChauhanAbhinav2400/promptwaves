import "dotenv/config";
import { writeFile } from "node:fs/promises";
import {
  sourceHeadlines,
  investigate,
} from "../backend/src/providers/investigation";
import { discover, nseUrls } from "../backend/src/providers/external";
const checks: object[] = [];
for (const source of ["RBI", "SEBI"] as const) {
  try {
    const h = await sourceHeadlines(source);
    const r = await investigate(h[0].title, "MARKET");
    checks.push({
      source,
      status: r.documents.some((d) => d.title === h[0].title)
        ? "WORKING"
        : "DEGRADED",
      headlines: h.length,
      query: h[0].title,
      documents: r.documents.map((d) => ({
        url: d.url,
        title: d.title,
        published: d.published,
        retrieved: d.retrieved,
        characters: d.text.length,
        hash: d.hash,
        threats: d.threats,
      })),
      attempts: r.attempts,
      verification: r.verification,
    });
  } catch {
    checks.push({
      source,
      status: "FAILED",
      detail: "Feed or full-document request failed",
    });
  }
}
for (const url of nseUrls) {
  try {
    const r = await discover(url);
    checks.push({
      source: url,
      status: "WORKING",
      tools: r.tools.length,
      scope: "Protocol discovery only; no licensed prices requested",
    });
  } catch {
    checks.push({
      source: url,
      status: "FAILED",
      detail: "Protocol discovery failed",
    });
  }
}
const r = { at: new Date().toISOString(), checks };
await writeFile("docs/source-smoke.json", JSON.stringify(r, null, 2));
console.log(JSON.stringify(r, null, 2));
process.exit(0);
