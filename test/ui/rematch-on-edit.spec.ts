import { expect, test, type Locator, type Page } from "@playwright/test";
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
const question = (page: Page) => suggest(page).getByTestId("scan-suggest-q");
const titleField = (page: Page): Locator => firstRow(page).locator('[data-field="title"]');
const apply = (page: Page) => review(page).locator("[data-action=apply]");

async function seed(page: Page, date: string, title: string): Promise<string> {
  const response = await page.request.post(`${app.baseUrl}/api/entries`, { data: { date, type: "task", title } });
  expect(response.status()).toBe(201);
  return (await response.json()).entry.id as string;
}

/** A task created 12 days back and moved on `times` times with a "migrated" trace. */
async function seedMoved(page: Page, title: string, times: number): Promise<void> {
  const id = await seed(page, pinnedDay(-12), title);
  for (let step = 1; step <= times; step++) {
    expect((await page.request.patch(`${app.baseUrl}/api/entries/${id}`, { data: { date: pinnedDay(-12 + step), trace: "migrated" } })).status()).toBe(200);
  }
}

/** Scans today's page with the given lines; the review is up after this. */
async function scanLines(page: Page, written: string[]): Promise<void> {
  app.ocr.setLines([headerLine(pinnedDay(0)), ...written.map((text) => line("\u2022", text, 0.9))]);
  await page.goto(`${app.baseUrl}/journal`);
  const chooser = await openScan(page);
  await chooser.setFiles(photo);
  await expect(review(page)).toBeVisible();
}

test("typing a correction suggests the open task after a pause, without leaving the field", async ({ page }) => {
  await seed(page, pinnedDay(-5), "Zahnarzt anrufen");
  await scanLines(page, ["Zxqv Plmk"]);
  await expect(suggest(page)).toBeHidden();
  await titleField(page).fill("Zahnarzt Termin vereinbaren");
  await expect(titleField(page)).toBeFocused();
  await expect(question(page)).toHaveText("same as \u201cZahnarzt anrufen\u201d?");
  await expect(titleField(page)).toBeFocused();
});

test("no check runs on every keystroke: typing fast sends one rematch, and leaving the field sends one at once", async ({ page }) => {
  await seed(page, pinnedDay(-5), "Zahnarzt anrufen");
  await scanLines(page, ["Zxqv Plmk"]);
  let checks = 0;
  page.on("request", (request) => { if (request.url().endsWith("/check")) checks += 1; });
  await titleField(page).click();
  await titleField(page).selectText();
  await titleField(page).pressSequentially("Zahnarzt Termin", { delay: 20 });
  await expect(question(page)).toBeVisible();
  expect(checks).toBe(1);
  await titleField(page).fill("Zahnarzt Termin vereinbaren");
  await titleField(page).blur();
  await expect.poll(() => checks).toBe(2);
});

test("a confirmed match stays after a small typo and goes when the text is a different task", async ({ page }) => {
  await seed(page, pinnedDay(-5), "Zahnarzt anrufen");
  await seed(page, pinnedDay(-4), "Brot kaufen");
  await scanLines(page, ["Zahnarzt Termin vereinbaren"]);
  await suggest(page).locator('[data-field="suggest-confirm"]').click();
  await expect(firstRow(page)).toHaveAttribute("data-match", "matched");

  await titleField(page).fill("Zahnarzt Termin vereinbaren n");
  await expect(titleField(page)).toHaveValue("Zahnarzt Termin vereinbaren n");
  await page.waitForTimeout(800);
  await expect(firstRow(page)).toHaveAttribute("data-match", "matched");
  await expect(firstRow(page).locator('[data-role="note"]')).toContainText("moved from");

  await titleField(page).fill("Brot besorgen");
  await expect(question(page)).toHaveText("same as \u201cBrot kaufen\u201d?");
  await expect(firstRow(page)).toHaveAttribute("data-match", "none");

  await titleField(page).fill("Etwas ganz anderes");
  await expect(suggest(page)).toBeHidden();
  await expect(firstRow(page)).toHaveAttribute("data-match", "none");
  await expect(apply(page)).toHaveText(applyText("Apply 1 entry", pinnedDay(0)));
});

test("a dismissed suggestion comes back for a new correction", async ({ page }) => {
  await seed(page, pinnedDay(-5), "Zahnarzt anrufen");
  await scanLines(page, ["Zahnarzt Termin vereinbaren"]);
  await suggest(page).locator('[data-field="suggest-new"]').click();
  await expect(suggest(page)).toBeHidden();
  await titleField(page).fill("Zahnarzt Termin ausmachen");
  await expect(question(page)).toHaveText("same as \u201cZahnarzt anrufen\u201d?");
});

test("an un-matched line stays un-matched while its text is edited", async ({ page }) => {
  await seed(page, pinnedDay(-5), "Zahnarzt anrufen");
  await scanLines(page, ["Zahnarzt anrufen"]);
  await firstRow(page).locator('[data-field="unmatch"]').click();
  await expect(firstRow(page)).toHaveAttribute("data-match", "unmatched");
  await titleField(page).fill("Zahnarzt Termin ausmachen");
  await page.waitForTimeout(800);
  await expect(firstRow(page)).toHaveAttribute("data-match", "unmatched");
  await expect(suggest(page)).toBeHidden();
});

test("Moved n times before follows the title: another carried task, or none when cleared", async ({ page }) => {
  await seedMoved(page, "Dreimal verschoben", 3);
  await seedMoved(page, "Einmal verschoben", 1);
  await scanLines(page, ["Dreimal verschoben"]);
  const moved = firstRow(page).getByTestId("scan-moved");
  await expect(moved).toHaveText("Moved 3 times before");
  await expect(firstRow(page).getByTestId("scan-moved-hint")).toBeVisible();

  await titleField(page).fill("Einmal verschoben");
  await expect(moved).toHaveText("Moved 1 time before");
  await expect(firstRow(page).getByTestId("scan-moved-hint")).toBeHidden();

  await titleField(page).fill("");
  await expect(moved).toBeHidden();
});

test("Apply during the rematch pause keeps a confirmed typo as the same task, not a second entry", async ({ page }) => {
  const id = await seed(page, pinnedDay(-5), "Zahnarzt anrufen");
  await scanLines(page, ["Zahnarzt Termin vereinbaren"]);
  await suggest(page).locator('[data-field="suggest-confirm"]').click();
  await expect(firstRow(page)).toHaveAttribute("data-match", "matched");
  await titleField(page).fill("Zahnarzt Termin vereinbaren n");
  await apply(page).click();
  await expect(review(page)).toBeHidden({ timeout: 15_000 });
  const response = await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedDay(-60)}&to=${pinnedDay(5)}`);
  const entries = (await response.json()).entries as Array<{ id: string; title: string }>;
  const of = entries.filter((entry) => /Zahnarzt|Termin/.test(entry.title));
  // A carried match keeps the app's wording; the typo must not add a second entry.
  expect(of.map((entry) => entry.id)).toEqual([id]);
  expect(of[0].title).toBe("Zahnarzt anrufen");
});
