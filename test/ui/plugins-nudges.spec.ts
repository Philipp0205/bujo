import { expect, test, type Page } from "@playwright/test";
import { line } from "../fake-ocr.ts";
import { pinClock, REMIND_FUTURE_KEY, REMIND_FUTURE_SNOOZE_KEY, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";
import { choose, openScan } from "./scan-helpers.ts";

const app = useBujo();

// The gap specs build on each other (the known pages only grow), so the file runs in order.
test.describe.configure({ mode: "serial" });

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const photo = { name: "page.png", mimeType: "image/png", buffer: PNG };
const STATE_KEY = "bujo.plugins.enabled";

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
  app.ocr.failWith(0);
  app.ocr.delay(0);
});

/** Saves one plugin as switched off before any page script runs. */
async function switchOff(page: Page, id: string): Promise<void> {
  await page.addInitScript(([key, off]) => localStorage.setItem(key, JSON.stringify({ [off]: false })), [STATE_KEY, id]);
}

const row = (page: Page, id: string) => page.locator(`[data-plugin-id='${id}']`);
const review = (page: Page) => page.getByTestId("scan-review");
const banner = (page: Page) => page.getByTestId("gap-reminder");

/** Opens the log and waits until its view switcher is there. */
async function openLog(page: Page): Promise<void> {
  await page.goto(`${app.baseUrl}/journal`);
  await expect(page.getByTestId("view-daily")).toBeVisible();
}

/** Scans a daily page with this paper number onto physical page `physical`, applies it and waits for the review to go. */
async function scanNumber(page: Page, number: number, physical: number): Promise<void> {
  app.ocr.setPage(null);
  app.ocr.setLines([line("none", "18.11.2026"), line("•", `Line of page ${number}`)]);
  app.ocr.setPageNumber(number);
  await page.goto(`${app.baseUrl}/journal`);
  await (await openScan(page)).setFiles(photo);
  await expect(review(page)).toBeVisible();
  if (physical > 1) await choose(page, "target", `Page ${physical}`);
  await expect(page.getByTestId("scan-paper-number")).toHaveValue(String(number));
  await review(page).locator("[data-action=apply]").click();
  await expect(review(page)).toHaveCount(0);
}

test("Plugins page lists the future-log and missed-page reminders with switches that are on", async ({ page }) => {
  await page.goto(`${app.baseUrl}/plugins`);
  await expect(row(page, "bujo.remind")).toContainText("Future log reminder");
  await expect(row(page, "bujo.remind").getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await expect(row(page, "bujo.gap")).toContainText("Missed page reminder");
  await expect(row(page, "bujo.gap").getByRole("switch")).toHaveAttribute("aria-checked", "true");
});

test("with bujo.remind off, the first open of a month shows no future-log nudge", async ({ page }) => {
  await switchOff(page, "bujo.remind");
  await openLog(page);
  await page.evaluate(([key]) => localStorage.setItem(key, ""), [REMIND_FUTURE_KEY]);
  await openLog(page);
  await expect(page.getByTestId("view-daily")).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page.getByTestId("remind-future")).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), REMIND_FUTURE_SNOOZE_KEY)).toBeNull();
});

test("with bujo.remind on, the same first open shows the nudge", async ({ page }) => {
  await openLog(page);
  await page.evaluate(([key]) => localStorage.setItem(key, ""), [REMIND_FUTURE_KEY]);
  await openLog(page);
  await expect(page.getByTestId("remind-future")).toBeVisible();
});

test("with bujo.gap on, a late paper number shows the banner", async ({ page }) => {
  await scanNumber(page, 5, 1);
  await scanNumber(page, 10, 2);
  await expect(banner(page)).toBeVisible();
  await page.getByTestId("gap-dismiss").click();
});

test("with bujo.gap off, a late paper number shows no banner and the review shows no gap hint", async ({ page }) => {
  await switchOff(page, "bujo.gap");
  await scanNumber(page, 20, 3);
  await expect(page.locator("#log").getByText("Line of page 20")).toBeVisible();
  await page.waitForTimeout(300);
  await expect(banner(page)).toHaveCount(0);

  app.ocr.setPage(null);
  app.ocr.setLines([line("none", "18.11.2026"), line("•", "Hint page")]);
  app.ocr.setPageNumber(21);
  await page.goto(`${app.baseUrl}/journal`);
  await (await openScan(page)).setFiles(photo);
  await expect(review(page)).toBeVisible();
  await choose(page, "target", "Page 4");
  await page.getByTestId("scan-paper-number").fill("30");
  await expect(page.getByTestId("scan-paper-number")).toHaveValue("30");
  await expect(page.getByTestId("scan-gap-hint")).toBeHidden();
});
