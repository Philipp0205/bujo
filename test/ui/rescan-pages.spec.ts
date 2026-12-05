import { expect, test, type Page } from "@playwright/test";
import { line } from "../fake-ocr.ts";
import { pinClock, pinnedDay, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";
import { openGallery, reviewWhenReady } from "./scan-helpers.ts";

const app = useBujo();

// A 1x1 PNG. The fake OCR service ignores the pixels and answers the lines the test sets.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const photo = { name: "page.png", mimeType: "image/png", buffer: PNG };
const photos = (count: number) => Array.from({ length: count }, (_, index) => ({ ...photo, name: `page-${index}.png` }));

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
  app.ocr.failWith(0);
  app.ocr.delay(0);
  app.ocr.script([]);
  app.ocr.setPageNumber(undefined);
});

/** Every test starts from an empty log: all entries of the throwaway account go. */
test.afterEach(async ({ page }) => {
  const response = await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedDay(-60)}&to=${pinnedDay(10)}`);
  for (const entry of (await response.json()).entries as Array<{ id: string }>) await page.request.delete(`${app.baseUrl}/api/entries/${entry.id}`);
});

const headerLine = (iso: string) => line("none", `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`, 0.9);
const review = (page: Page) => page.getByTestId("scan-review");
const summary = (page: Page) => page.getByTestId("scan-summary");
const camera = (page: Page) => page.getByTestId("scan-screen");
const target = (page: Page) => page.getByTestId("scan-target");
const step = (page: Page) => page.getByTestId("scan-target-step");

/** Two open tasks from 12 days back, so a scan of the pages of two days carries one onto each. */
async function seedCarried(page: Page): Promise<void> {
  for (const title of ["Aufgabe A", "Aufgabe B"]) {
    const response = await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: pinnedDay(-12), type: "task", title } });
    expect(response.status()).toBe(201);
  }
}

/** One OCR answer: a page of a day with a notebook number (none when null) that carries one of the seeded tasks. */
const answer = (day: string, title: string, number: number | null) => ({ lines: [headerLine(day), line("\u2022", title)], ...(number === null ? {} : { pageNumber: number }) });

/** Scans two pages (days -1 and 0), applies both, and leaves the summary of the moved tasks up. The second page has no number when `second` is null. */
async function applyTwoPages(page: Page, second: number | null): Promise<void> {
  await seedCarried(page);
  app.ocr.script([answer(pinnedDay(-1), "Aufgabe A", 12), answer(pinnedDay(0), "Aufgabe B", second)]);
  await page.goto(`${app.baseUrl}/journal`);
  await (await openGallery(page)).setFiles(photos(2));
  for (let index = 0; index < 2; index += 1) {
    await expect(review(page)).toBeVisible();
    await review(page).locator("[data-action=apply]").click();
  }
  await expect(summary(page)).toBeVisible();
}

/** Sends one photo through the open camera and opens its review once the page is read. */
async function shoot(page: Page): Promise<void> {
  await page.locator("#scan-file").setInputFiles(photo);
  await reviewWhenReady(page);
  await expect(review(page)).toBeVisible();
}

test("Rescan these pages opens the scan on the first page, named, with its number in the review", async ({ page }) => {
  await applyTwoPages(page, 13);
  await expect(page.getByTestId("scan-summary-pages")).toHaveText("Pages: 12, 13");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("scan-summary-rescan").click()]);
  expect(chooser).toBeTruthy();
  await expect(camera(page)).toBeVisible();
  await expect(target(page)).toHaveText("Rescan of page 12");
  await expect(step(page)).toHaveText("Page 1 of 2");
  await expect(page.getByTestId("scan-pick-text")).toContainText("14.11");

  // The photo shows no page number: the review starts on the page being rescanned.
  app.ocr.script([{ lines: [headerLine(pinnedDay(-1)), line("\u2022", "Aufgabe A")] }]);
  await shoot(page);
  await expect(page.getByTestId("scan-paper-number")).toHaveValue("12");
});

test("with two pages it goes page by page: the next one is offered once the review of the first is over, and closing the camera stops", async ({ page }) => {
  await applyTwoPages(page, 13);
  await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("scan-summary-rescan").click()]);
  await expect(target(page)).toHaveText("Rescan of page 12");

  app.ocr.script([{ lines: [headerLine(pinnedDay(-1)), line("\u2022", "Aufgabe A"), line("\u2022", "Neue Zeile")] }]);
  await shoot(page);
  await review(page).locator("[data-action=apply]").click();
  await expect(review(page)).toHaveCount(0);

  await expect(camera(page)).toBeVisible();
  await expect(target(page)).toHaveText("Rescan of page 13");
  await expect(step(page)).toHaveText("Page 2 of 2");

  // Stop at any time: the close button ends the run, no third page is offered.
  await page.locator("[data-action=scan-close]").click();
  await expect(camera(page)).toHaveCount(0);
});

test("a page that is not applied (the review is dismissed) still offers the next page", async ({ page }) => {
  await applyTwoPages(page, 13);
  await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("scan-summary-rescan").click()]);
  app.ocr.script([{ lines: [headerLine(pinnedDay(-1)), line("\u2022", "Aufgabe A")] }]);
  await shoot(page);
  await page.keyboard.press("Escape");
  await expect(review(page)).toHaveCount(0);
  await expect(target(page)).toHaveText("Rescan of page 13");
  await expect(step(page)).toHaveText("Page 2 of 2");

  app.ocr.script([{ lines: [headerLine(pinnedDay(0)), line("\u2022", "Aufgabe B")] }]);
  await shoot(page);
  await expect(page.getByTestId("scan-paper-number")).toHaveValue("13");
  await page.keyboard.press("Escape");
  await expect(review(page)).toHaveCount(0);
  await expect(camera(page)).toHaveCount(0);
});

test("a place with no page number is skipped, and the camera says so", async ({ page }) => {
  await applyTwoPages(page, null);
  await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("scan-summary-rescan").click()]);
  await expect(target(page)).toHaveText("Rescan of page 12");
  await expect(step(page)).toHaveCount(0);
  await expect(page.getByTestId("scan-target-skipped")).toHaveText("1 place has no page number yet and is skipped.");
});
