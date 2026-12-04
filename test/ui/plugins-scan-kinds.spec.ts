import { expect, test, type Page } from "@playwright/test";
import { line } from "../fake-ocr.ts";
import { pinClock, pinnedDay, useBujo } from "./harness.ts";
import { choose, openScan, picker, pickStep } from "./scan-helpers.ts";

const app = useBujo();

const STATE_KEY = "bujo.plugins.enabled";
// A 1x1 PNG. The fake OCR service ignores the pixels and answers the lines the test sets.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const photo = { name: "page.png", mimeType: "image/png", buffer: PNG };
const FREE_FORM = [line("none", "Reading list"), line("•", "Dune"), line("•", "Solaris")];

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  app.ocr.failWith(0);
  app.ocr.delay(0);
  app.ocr.setPage(null);
});

/** Every entry of the days around today and every free note goes after each test, so each starts empty. */
test.afterEach(async ({ page }) => {
  const days = (await (await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedDay(-3)}&to=${pinnedDay(3)}`)).json()).entries;
  const notes = (await (await page.request.get(`${app.baseUrl}/api/entries?kind=notes`)).json()).entries;
  for (const entry of [...days, ...notes]) await page.request.delete(`${app.baseUrl}/api/entries/${entry.id}`);
});

/** Scans a fake free-form page; bujo.notes is saved as switched off first when asked. */
async function scanFreeForm(page: Page, notesOff: boolean): Promise<void> {
  if (notesOff) await page.addInitScript(([key, off]) => localStorage.setItem(key, JSON.stringify({ [off]: false })), [STATE_KEY, "bujo.notes"]);
  app.ocr.setLines(FREE_FORM);
  await page.goto(`${app.baseUrl}/journal`);
  const chooser = await openScan(page);
  await chooser.setFiles(photo);
}

/** The labels of the open options of a step. */
async function optionLabels(page: Page, step: "type" | "sub"): Promise<string[]> {
  await pickStep(page, step).click();
  return picker(page).getByRole("option").allInnerTexts();
}

test("with bujo.notes off the picker offers only Log and a page guessed as a note opens as a Log page", async ({ page }) => {
  await scanFreeForm(page, true);
  await expect(page.getByTestId("scan-review")).toBeVisible();
  await expect(page.getByTestId("note-sheet")).toHaveCount(0);
  await expect(pickStep(page, "type")).toHaveAttribute("data-value", "log");
  expect(await optionLabels(page, "type")).toEqual(["Log"]);
});

test("with bujo.notes on the same page opens as a collection, and the picker has Log, Collection and the four kinds", async ({ page }) => {
  await scanFreeForm(page, false);
  await expect(page.getByTestId("note-sheet")).toBeVisible();
  await expect(pickStep(page, "type")).toHaveAttribute("data-value", "collection");
  expect(await optionLabels(page, "sub")).toEqual(["list", "tracker", "project", "misc"]);
  await page.keyboard.press("Escape");
  expect(await optionLabels(page, "type")).toEqual(["Log", "Collection"]);
  await page.keyboard.press("Escape");
  await choose(page, "type", "Log");
  expect(await optionLabels(page, "sub")).toEqual(["Daily", "Monthly", "Future"]);
});
