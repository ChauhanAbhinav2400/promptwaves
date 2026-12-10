import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
test("judge walkthrough in a new browser session", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const capture = process.env.CAPTURE_DEMO === "true";
  async function shot(name: string) {
    if (capture) {
      if (process.env.RECORD_DEMO === "true") await page.waitForTimeout(2000);
      await mkdir("docs/screenshots", { recursive: true });
      await page.screenshot({
        path: "docs/screenshots/" + name + ".png",
        animations: "disabled",
      });
    }
  }
  await page.goto(process.env.SIGNALCOURT_TEST_URL!);
  await expect(
    page.getByText("Reliance Industries", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Start research", exact: true })
    .click();
  await expect(page.getByText(/Committed.*v1/)).toBeVisible();
  await shot("01-research-desk");
  await page.getByRole("button", { name: "Beginner", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Beginner briefing" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "हिन्दी", exact: true }).click();
  await expect(page.getByText(/अगले 20 कारोबारी सत्रों/)).toBeVisible();
  await shot("08-beginner-hindi");
  await page.getByRole("button", { name: "Analyst", exact: true }).click();
  await page.getByRole("button", { name: "Open agent debate" }).click();
  await expect(
    page.getByRole("heading", { name: "Independent testimony", exact: true }),
  ).toBeVisible();
  await shot("02-agent-court");
  await page
    .getByRole("button", { name: "Evidence Vault", exact: true })
    .click();
  await page
    .getByPlaceholder("Search passage, symbol or ID")
    .fill("Quarterly results extract");
  await page.getByRole("button", { name: /Quarterly results extract/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await shot("03-evidence-dna");
  await page.getByRole("button", { name: "Close evidence" }).click();
  await page
    .getByRole("button", { name: "Market Shock Arena", exact: true })
    .click();
  await page
    .getByLabel("Headline, source URL or passage")
    .fill("An anonymous account alleges concealed liabilities at RELIANCE.");
  await page.getByRole("button", { name: "Verify and reanalyze" }).click();
  await expect(page.getByText("QUARANTINED", { exact: true })).toBeVisible();
  await expect(page.getByText(/\+?0\.00 pp/)).toBeVisible();
  await shot("04-quarantined-event");
  await page.getByRole("button", { name: "New filing", exact: true }).click();
  await page.getByRole("button", { name: "Verify and reanalyze" }).click();
  await expect(page.getByText("VERIFIED", { exact: true })).toBeVisible();
  await shot("05-admitted-filing");
  await page
    .getByRole("button", { name: "Paper Portfolio", exact: true })
    .click();
  await page.getByRole("button", { name: "Apply forecast sizing" }).click();
  await expect(page.getByRole("status")).toContainText(
    /recorded|At target weight/,
  );
  await page.getByRole("button", { name: "Test 50% allocation veto" }).click();
  await expect(page.getByRole("status")).toContainText("15%");
  await page.getByRole("button", { name: "Run stress test" }).click();
  await expect(page.getByText(/Stressed NAV/)).toBeVisible();
  await shot("06-portfolio-risk");
  await page
    .getByRole("button", { name: "Forecast Ledger", exact: true })
    .click();
  await expect(page.getByText("RELIANCE · v2")).toBeVisible();
  await shot("07-forecast-ledger");
  await page
    .getByRole("button", { name: "System Integrity", exact: true })
    .click();
  await expect(page.getByText("Execution diagnostics")).toBeVisible();
  expect(errors).toEqual([]);
  if (process.env.RECORD_DEMO === "true") {
    const video = page.video();
    await page.close();
    await video?.saveAs("docs/demo.webm");
  }
});
test("mobile navigation and chart fit the viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(process.env.SIGNALCOURT_TEST_URL!);
  await expect(
    page.getByText("Reliance Industries", { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page
    .getByRole("button", { name: "Market Shock Arena", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Incoming event" }),
  ).toBeVisible();
});

test("market failure leaves evidence and isolated simulation accessible", async ({
  page,
}) => {
  await page.route("**/api/desk/*", async (route) => {
    if (route.request().headers()["x-research-context"] === "market")
      await route.fulfill({
        status: 422,
        contentType: "application/json",
        body: JSON.stringify({
          error: "Market research unavailable: benchmark capability missing",
        }),
      });
    else await route.continue();
  });
  await page.goto(process.env.SIGNALCOURT_TEST_URL!);
  await expect(page.getByText(/benchmark capability missing/)).toBeVisible();
  await page.getByLabel("Research context").selectOption("evidence");
  await expect(
    page.getByRole("heading", { name: "Live Evidence Investigation" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Investigate evidence" }),
  ).toBeDisabled();
  await page.getByLabel("Research context").selectOption("synthetic");
  await expect(
    page.getByText("Reliance Industries", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Start research", exact: true })
    .click();
  await expect(page.getByText(/Committed.*v1/)).toBeVisible();
  const r = await page.request.get(
    process.env.SIGNALCOURT_TEST_URL + "/api/forecasts",
    { headers: { "X-Research-Context": "evidence" } },
  );
  expect(await r.json()).toEqual([]);
  await page.getByLabel("Research context").selectOption("evidence");
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Live Evidence Investigation" }),
  ).toBeVisible();
});
