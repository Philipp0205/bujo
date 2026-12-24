import { expect, test, type Page } from "@playwright/test";
import { line } from "../fake-ocr.ts";
import { pinClock, pinnedDay, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";
import { applyText, openScan } from "./scan-helpers.ts";

const app = useBujo();

// A 1x1 PNG. The fake OCR service ignores the pixels and answers the lines the test sets.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const photo = { name: "page.png", mimeType: "image/png", buffer: PNG };

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  app.ocr.failWith(0);
  app.ocr.delay(0);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

/** Every test starts from an empty log: all entries of the throwaway account go. */
test.afterEach(async ({ page }) => {
  const response = await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedDay(-60)}&to=${pinnedDay(5)}`);
  for (const entry of (await response.json()).entries as Array<{ id: string }>) await page.request.delete(`${app.baseUrl}/api/entries/${entry.id}`);
});

const headerLine = (iso: string) => line("none", `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`, 0.9);
const review = (page: Page) => page.getByTestId("scan-review");
const firstRow = (page: Page) => review(page).locator(".scan-row").first();
const suggest = (page: Page) => firstRow(page).getByTestId("scan-suggest");
const apply = (page: Page) => review(page).locator("[data-action=apply]");

async function seed(page: Page, date: string, title: string): Promise<void> {
  expect((await page.request.post(`${app.baseUrl}/api/entries`, { data: { date, type: "task", title } })).status()).toBe(201);
}

/** Scans today's page with one reworded line; the review is up after this. */
async function scanReworded(page: Page, written: string): Promise<void> {
  app.ocr.setLines([headerLine(pinnedDay(0)), line("•", written, 0.9)]);
  await page.goto(`${app.baseUrl}/journal`);
  const chooser = await openScan(page);
  await chooser.setFiles(photo);
  await expect(review(page)).toBeVisible();
}

test("a reworded line asks 'same as ...?', and Confirm matches it and sends the binding with the apply", async ({ page }) => {
  await seed(page, pinnedDay(-5), "Zahnarzt anrufen");
  await scanReworded(page, "Zahnarzt Termin vereinbaren");
  await expect(firstRow(page)).toHaveAttribute("data-match", "none");
  await expect(suggest(page).getByTestId("scan-suggest-q")).toHaveText("same as \u201cZahnarzt anrufen\u201d?");
  await expect(apply(page)).toHaveText(applyText("Apply 1 entry", pinnedDay(0)));

  await suggest(page).locator('[data-field="suggest-confirm"]').click();
  await expect(firstRow(page)).toHaveAttribute("data-match", "matched");
  await expect(suggest(page)).toBeHidden();
  await expect(apply(page)).toHaveText(applyText("Apply 1 update", pinnedDay(0)));

  const request = page.waitForRequest((r) => r.url().endsWith("/apply"));
  await apply(page).click();
  const items = (await request).postDataJSON().items as Array<{ bindTo?: string }>;
  expect(items[0].bindTo).toBeTruthy();
  await expect(review(page)).toHaveCount(0);
  const all = (await (await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedDay(-60)}&to=${pinnedDay(5)}`)).json()).entries as Array<{ id: string; date: string }>;
  expect(all.map((e) => e.date)).toEqual([pinnedDay(0)]);
});

test("Pick another opens the list of open tasks, and a tapped task is the match", async ({ page }) => {
  await seed(page, pinnedDay(-5), "Zahnarzt anrufen");
  await seed(page, pinnedDay(-4), "Brot kaufen");
  await scanReworded(page, "Zahnarzt Termin vereinbaren");
  await suggest(page).locator('[data-field="suggest-pick"]').click();
  const options = suggest(page).locator('[data-field="suggest-option"]');
  await expect(options).toHaveCount(2);
  await expect(options.first()).toContainText("Zahnarzt anrufen");

  await options.nth(1).click();
  await expect(firstRow(page)).toHaveAttribute("data-match", "matched");
  await expect(firstRow(page).locator('[data-role="note"]')).toContainText("moved from");
});

test("New keeps the line as a new entry and sends no binding", async ({ page }) => {
  await seed(page, pinnedDay(-5), "Zahnarzt anrufen");
  await scanReworded(page, "Zahnarzt Termin vereinbaren");
  await suggest(page).locator('[data-field="suggest-new"]').click();
  await expect(suggest(page)).toBeHidden();
  await expect(firstRow(page)).toHaveAttribute("data-match", "none");
  await expect(apply(page)).toHaveText(applyText("Apply 1 entry", pinnedDay(0)));

  const request = page.waitForRequest((r) => r.url().endsWith("/apply"));
  await apply(page).click();
  expect(((await request).postDataJSON().items as Array<{ bindTo?: string }>)[0].bindTo).toBeUndefined();
  await expect(review(page)).toHaveCount(0);
  const all = (await (await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedDay(-60)}&to=${pinnedDay(5)}`)).json()).entries as Array<{ date: string }>;
  expect(all.map((e) => e.date).sort()).toEqual([pinnedDay(-5), pinnedDay(0)]);
});

test("two equally close tasks: Which one? with the list open and no Confirm", async ({ page }) => {
  await seed(page, pinnedDay(-5), "Zahnarzt Termin");
  await seed(page, pinnedDay(-4), "Zahnarzt Rechnung");
  await scanReworded(page, "Zahnarzt vereinbaren");
  await expect(suggest(page).getByTestId("scan-suggest-q")).toHaveText("Which one?");
  await expect(suggest(page).locator('[data-field="suggest-confirm"]')).toBeHidden();
  await expect(suggest(page).locator('[data-field="suggest-option"]')).toHaveCount(2);
  await expect(suggest(page).locator('[data-field="suggest-new"]')).toBeVisible();
  await expect(firstRow(page)).toHaveAttribute("data-match", "none");
});
