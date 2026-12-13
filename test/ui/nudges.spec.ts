import { expect, test, type Page } from "@playwright/test";
import { line } from "../fake-ocr.ts";
import { pinClock, REMIND_FUTURE_KEY, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";
import { choose, openScan } from "./scan-helpers.ts";

const app = useBujo();

// The gap specs build on each other (the known pages only grow), so the file runs in order.
test.describe.configure({ mode: "serial" });

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const photo = { name: "page.png", mimeType: "image/png", buffer: PNG };

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
  app.ocr.failWith(0);
  app.ocr.delay(0);
});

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

test("the first open of a month shows the future-log nudge", async ({ page }) => {
  await openLog(page);
  await page.evaluate(([key]) => localStorage.setItem(key, ""), [REMIND_FUTURE_KEY]);
  await openLog(page);
  await expect(page.getByTestId("remind-future")).toBeVisible();
});

test("a late paper number shows the missed-page banner", async ({ page }) => {
  await scanNumber(page, 5, 1);
  await scanNumber(page, 10, 2);
  await expect(banner(page)).toBeVisible();
  await page.getByTestId("gap-dismiss").click();
});
