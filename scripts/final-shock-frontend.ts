import "dotenv/config";
import { chromium, expect } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
const phase = process.argv[2] || "genuine";
const original = JSON.parse(
  await readFile(".data/judging-current-money.json", "utf8"),
).documents.find((d: any) => d.url.endsWith("prid=64163"));
const span = original.text.match(
  /Cash balances with RBI as on.{0,80}8,60,272\.84/,
)?.[0];
if (!span) throw Error("Original passage unavailable");
const submitted =
  (phase === "genuine" ? span : span.replace("8,60,272.84", "9,99,999.99")) +
  "\nSource: " +
  original.url;
const browser = await chromium.launch({
  executablePath:
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  headless: true,
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  storageState: ".data/final-browser.json",
});
await context.addInitScript((code) => {
  sessionStorage.setItem("judge-code", code);
  sessionStorage.setItem("research-context", "market");
  sessionStorage.setItem("selected-company", "INFY");
}, process.env.JUDGE_ACCESS_CODE!);
const page = await context.newPage();
const headers = {
  "X-Judge-Code": process.env.JUDGE_ACCESS_CODE!,
  "X-Research-Context": "market",
};
const get = async (path: string) => {
  const r = await context.request.get("http://127.0.0.1:5188/api/" + path, {
    headers,
  });
  if (!r.ok()) throw Error(path + " HTTP " + r.status());
  return r.json();
};
const report: any = { at: new Date().toISOString(), phase, submitted };
try {
  await page.goto("http://127.0.0.1:5188");
  await expect(
    page.getByRole("button", { name: "Start research", exact: true }),
  ).toBeEnabled({ timeout: 90000 });
  report.before = await get("desk/INFY");
  await page
    .getByRole("button", { name: "Market Shock Arena", exact: true })
    .click();
  if(phase==="poisoned")await page.locator("input[type=file]").setInputFiles("fixtures/final-poisoned.pdf");else await page.getByLabel("Headline, source URL or passage").fill(submitted);
  await page.getByRole("button", { name: "Verify and reanalyze" }).click();
  await expect(
    page.getByText("Review recorded in the evidence vault.", { exact: true }),
  ).toBeVisible({ timeout: 300000 });
  report.after = await get("desk/INFY");
  const shock = report.after.desk.shocks.at(-1),
    item = report.after.desk.evidence.find((e: any) => e.id === shock.evidence);
  report.result = {
    shock,
    item,
    bookUnchanged:
      JSON.stringify(report.before.desk.book) ===
      JSON.stringify(report.after.desk.book),
    forecastUnchanged:
      JSON.stringify(report.before.desk.forecasts) ===
      JSON.stringify(report.after.desk.forecasts),
    integrity: report.after.integrity,
  };
  await page.screenshot({
    path: "docs/screenshots/live-shock-" + phase + ".png",
    fullPage: true,
  });
  console.log(
    JSON.stringify({
      phase,
      status: item.status,
      claims: item.claims,
      shock,
      bookUnchanged: report.result.bookUnchanged,
      forecastUnchanged: report.result.forecastUnchanged,
      integrity: report.after.integrity,
    }),
  );
} catch (e) {
  report.error = (e as Error).message;
  console.log(JSON.stringify({ phase, error: report.error }));
} finally {
  await context.storageState({ path: ".data/final-browser.json" });
  await writeFile(
    "docs/final-shock-" + phase + ".json",
    JSON.stringify(report, null, 2),
  );
  await browser.close();
}
