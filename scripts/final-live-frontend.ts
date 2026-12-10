import "dotenv/config";
import { chromium, expect } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
const browser = await chromium.launch({
  executablePath:
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  headless: true,
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  ...(existsSync(".data/final-browser.json")
    ? { storageState: ".data/final-browser.json" }
    : {}),
});
await context.addInitScript((code) => {
  sessionStorage.setItem("judge-code", code);
  sessionStorage.setItem("research-context", "market");sessionStorage.setItem("selected-company","INFY");
}, process.env.JUDGE_ACCESS_CODE!);
const page = await context.newPage();
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
const headers = {
  "X-Judge-Code": process.env.JUDGE_ACCESS_CODE!,
  "X-Research-Context": "market",
};
const report: any = {
  at: new Date().toISOString(),
  phase: process.argv[2] || "INFY",
  errors,
};
const api = async (path: string) => {
  const r = await context.request.get("http://127.0.0.1:5188/api/" + path, {
    headers,
  });
  if (!r.ok()) throw Error(path + " HTTP " + r.status());
  return r.json();
};
try {
  await page.goto("http://127.0.0.1:5188");
  await page.getByLabel("Selected company").selectOption(report.phase);
  await expect(
    page.getByRole("button", { name: "Start research", exact: true }),
  ).toBeEnabled({ timeout: 90000 });
  await page
    .getByRole("button", { name: "Start research", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Start research", exact: true }),
  ).toBeEnabled({ timeout: 240000 });
  report.view = await api("desk/" + report.phase);
  const f = report.view.desk.forecasts.findLast(
    (f: any) => f.symbol === report.phase,
  );
  if (!f)
    throw Error(
      "No committed forecast: " +
        (await page.locator("body").innerText()).slice(-3500),
    );
  report.snapshot = await api("forecasts/" + f.id + "/snapshot");
  await page.screenshot({
    path: "docs/screenshots/live-" + report.phase + ".png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Evidence Vault", exact: true })
    .click();
  await page
    .getByPlaceholder("Search passage, symbol or ID")
    .fill("Financial results");
  await page
    .getByRole("button", { name: /Financial results/ })
    .first()
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  report.citationDrawer = true;
  await page.getByRole("button", { name: "Close evidence" }).click();
  await page
    .getByRole("button", { name: "Paper Portfolio", exact: true })
    .click();
  await page.getByRole("button", { name: "Apply forecast sizing" }).click();
  await expect(page.getByRole("status")).toContainText(
    /recorded|At target weight|veto|Veto|limit|neutral|edge/,
    { timeout: 45000 },
  );
  report.portfolioMessage = await page.getByRole("status").innerText();
  report.portfolio = await api("portfolio");
  console.log(
    JSON.stringify({
      symbol: report.phase,
      provider: report.view.provider,
      mode: report.view.mode,
      rows: report.view.rows.length,
      forecast: {
        version: f.version,
        probability: f.probability,
        hash: f.hash,
        roles: f.arguments.map((a: any) => a.role),
        tokens: f.tokens,
      },
      integrity: report.view.integrity,
      citationDrawer: report.citationDrawer,
      portfolio: report.portfolioMessage,
    }),
  );
} catch (e) {
  report.error = (e as Error).message;
  console.log(JSON.stringify({ error: report.error }));
} finally {
  await context.storageState({ path: ".data/final-browser.json" });
  await writeFile(
    "docs/final-live-" + report.phase + ".json",
    JSON.stringify(report, null, 2),
  );
  await browser.close();
}
