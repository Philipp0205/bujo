import { expect, test, type Page } from "@playwright/test";
import { line } from "../fake-ocr.ts";
import { pinClock, pinnedDay, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";
import { doneButton, reviewButton, scanPill, scanTab } from "./scan-helpers.ts";

const app = useBujo();

// A 1x1 PNG. The fake OCR service ignores the pixels and answers the lines the test sets.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const photo = { name: "page.png", mimeType: "image/png", buffer: PNG };
const headerLine = (iso: string) => line("none", `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`, 0.9);

const review = (page: Page) => page.getByTestId("scan-review");
const notice = (page: Page) => page.getByTestId("scanq-notice");
const readyRow = (page: Page) => page.getByTestId("scan-ready-open");
const noticeReview = (page: Page) => page.locator("[data-action=scanq-notice-review]");

test.beforeEach(async ({ page }) => {
  await pinClock(page, { ticking: true });
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
  app.ocr.failWith(0);
  app.ocr.delay(0);
  app.ocr.hang(false);
  app.ocr.script([]);
  app.ocr.setLines([headerLine(pinnedDay(0)), line("•", "Zugang pruefen", 0.9)]);
});

/** Every entry of the throwaway account goes, so the next test starts from an empty log. */
test.afterEach(async ({ page }) => {
  const response = await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedDay(-40)}&to=${pinnedDay(40)}`);
  for (const entry of (await response.json()).entries as Array<{ id: string }>) await page.request.delete(`${app.baseUrl}/api/entries/${entry.id}`);
});

/** Taps the Scan tab, sends one photo and taps Done: the camera closes and the page is read in the background. */
async function send(page: Page): Promise<void> {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), scanTab(page).click()]);
  await chooser.setFiles(photo);
  await doneButton(page).click();
  await expect(page.getByTestId("scan-screen")).toHaveCount(0);
}

async function openLog(page: Page): Promise<void> {
  await page.goto(app.baseUrl);
  await page.waitForFunction(() => !!document.querySelector(".paper-add"));
}

/** A scan that is read slowly, so a sheet can be opened before it finishes. */
async function sendSlow(page: Page): Promise<void> {
  app.ocr.delay(1500);
  await send(page);
}

/** The scan finishes over an open sheet: no notice, no review, the pill says ready. Closing the sheet brings the notice, and Review opens the review. */
async function checkHeldThenShown(page: Page, sheetId: string): Promise<void> {
  await expect(page.getByTestId(sheetId)).toBeVisible();
  await expect(scanPill(page)).toHaveAttribute("data-state", "ready", { timeout: 15000 });
  await page.waitForTimeout(900);
  await expect(notice(page)).toHaveCount(0);
  await expect(review(page)).toHaveCount(0);
  await expect(page.getByTestId(sheetId)).toBeVisible();

  // Tapping the pill over the sheet opens nothing on top of it.
  await reviewButton(page).click();
  await expect(review(page)).toHaveCount(0);
  await expect(page.getByTestId(sheetId)).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.getByTestId(sheetId)).toHaveCount(0);
  await expect(notice(page)).toContainText("Scan ready");
  await noticeReview(page).click();
  await expect(review(page)).toBeVisible();
}

test("a scan that finishes while the Not on paper sheet is open shows no notice over it, and the notice comes after it closes", async ({ page }) => {
  const made = await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: pinnedDay(0), type: "task", title: "Brot kaufen" } });
  expect(made.status()).toBe(201);
  await openLog(page);
  await sendSlow(page);
  await page.getByTestId("not-on-paper-open").click();
  await checkHeldThenShown(page, "not-on-paper-sheet");
});

test("a scan that finishes while the migrate sheet is open shows no notice over it, and the notice comes after it closes", async ({ page }) => {
  await openLog(page);
  await sendSlow(page);
  await page.getByTestId("migrate-open").click();
  await checkHeldThenShown(page, "migrate-review");
});

test("the ready row under the log title stays while a scan is ready and opens the review", async ({ page }) => {
  await openLog(page);
  await expect(readyRow(page)).toHaveCount(0);
  await send(page);
  await expect(scanPill(page)).toHaveAttribute("data-state", "ready");
  await expect(readyRow(page)).toHaveText("Scan ready to review");

  // The row is under the header and outlives the notice and a reload.
  const head = (await page.locator(".paper-head").boundingBox())!;
  const row = (await readyRow(page).boundingBox())!;
  expect(row.y).toBeGreaterThanOrEqual(head.y + head.height - 20);
  await page.reload();
  await expect(scanPill(page)).toHaveAttribute("data-state", "ready");
  await expect(notice(page)).toHaveCount(0);
  await expect(readyRow(page)).toBeVisible();

  await readyRow(page).click();
  await expect(review(page)).toBeVisible();
  await expect(review(page).locator(".scan-row").first().locator('[data-field="title"]')).toHaveValue("Zugang pruefen");
  await review(page).locator("[data-action=apply]").click();
  await expect(page.locator(".paper-row", { hasText: "Zugang pruefen" })).toBeVisible();
  await expect(readyRow(page)).toHaveCount(0);
});

test("tapping the ready pill itself opens the review", async ({ page }) => {
  await openLog(page);
  await send(page);
  await expect(scanPill(page)).toHaveAttribute("data-state", "ready");
  await page.getByTestId("scanq-label").click();
  await expect(review(page)).toBeVisible();
});

test("tapping a failed pill reads the photo again", async ({ page }) => {
  app.ocr.failWith(503);
  await openLog(page);
  await send(page);
  await expect(scanPill(page)).toHaveAttribute("data-state", "failed");
  await expect(readyRow(page)).toHaveCount(0);

  app.ocr.failWith(0);
  await page.getByTestId("scanq-label").click();
  await expect(scanPill(page)).toHaveAttribute("data-state", "ready");
  await expect(readyRow(page)).toBeVisible();
});
