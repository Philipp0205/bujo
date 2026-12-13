import { expect, test, type Locator, type Page } from "@playwright/test";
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

/** A page long enough that the review scrolls on a phone. */
const LONG = Array.from({ length: 14 }, (_, index) => line("\u2022", `Zeile ${index + 1}`, 0.9));

test.beforeEach(async ({ page }) => {
  await pinClock(page, { ticking: true });
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
  app.ocr.failWith(0);
  app.ocr.delay(0);
  app.ocr.hang(false);
  app.ocr.script([{ lines: [headerLine(pinnedDay(0)), ...LONG] }, { lines: [headerLine(pinnedDay(1)), line("\u2022", "Zweiter Scan", 0.9)] }]);
});

/** Taps the Scan tab, sends one photo and taps Done: the camera closes and the page is read in the background. */
async function send(page: Page): Promise<void> {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), scanTab(page).click()]);
  await chooser.setFiles(photo);
  await doneButton(page).click();
  await expect(page.getByTestId("scan-screen")).toHaveCount(0);
}

/** True when two boxes share any area. */
function overlaps(a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

async function box(target: Locator) {
  const found = await target.boundingBox();
  expect(found).not.toBeNull();
  return found!;
}

test("the scan ready pill never covers the last line of the review or the dock when the review is scrolled to its end", async ({ page }) => {
  await page.goto(`${app.baseUrl}/journal`);
  await send(page);
  await send(page);
  await expect(page.getByTestId("scanq-label")).toHaveText("2 scans ready", { timeout: 15000 });
  await reviewButton(page).click();

  const review = page.getByTestId("scan-review");
  await expect(review).toBeVisible();
  await expect(scanPill(page)).toBeVisible();
  // The notice of the other scan does not stay over the review: only the pill does.
  await expect(page.getByTestId("scanq-notice")).toHaveCount(0);
  const rows = review.locator(".scan-row");
  await expect(rows).toHaveCount(LONG.length);

  // To the end of the review's own scroll area, where the last line comes to rest.
  const scroller = page.locator(".sheet-scan .ak-sheet-scroll");
  await scroller.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  await expect.poll(() => scroller.evaluate((element) => element.scrollHeight - element.clientHeight - element.scrollTop)).toBeLessThan(1);

  // The sheet slides in from below and the boxes below are read one after another: wait until nothing is animating and the fonts are in,
  // so the last line, the pill and the dock are all measured at rest.
  await expect.poll(() => page.evaluate(async () => { await document.fonts.ready; return document.getAnimations().length; })).toBe(0);

  const last = await box(rows.last());
  const pill = await box(scanPill(page));
  expect(overlaps(last, pill), `last line ${JSON.stringify(last)} vs pill ${JSON.stringify(pill)}`).toBe(false);
  const dock = await box(page.locator(".sheet-scan .ak-sheet-dock"));
  expect(last.y + last.height).toBeLessThanOrEqual(dock.y + 1);
});
