import { expect, test, type Page } from "@playwright/test";
import { line } from "../fake-ocr.ts";
import { gotoNotebook, pinClock, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";
import { doneButton, openScan, reviewWhenReady } from "./scan-helpers.ts";

const app = useBujo();

// A 1x1 PNG. The fake OCR service ignores the pixels and answers the lines the test sets.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const photo = { name: "page.png", mimeType: "image/png", buffer: PNG };
const FREE_FORM = [line("none", "Reading list"), line("•", "Dune"), line("•", "Solaris")];
const ISO_DATE = /\d{4}-\d{2}-\d{2}/;

type Made = { id: string; name: string; pages: Array<{ page: number; number: number | null }> };

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
  app.ocr.failWith(0);
  app.ocr.delay(0);
  app.ocr.setPage(null);
  app.ocr.setPageNumber(undefined);
  app.ocr.setLines(FREE_FORM);
});

/** Every collection and every note goes after each test, so each starts empty. */
test.afterEach(async ({ page }) => {
  for (const collection of await listCollections(page)) await page.request.delete(`${app.baseUrl}/api/collections/${collection.id}`);
  const notes = (await (await page.request.get(`${app.baseUrl}/api/entries?kind=notes`)).json()).entries as Array<{ id: string }>;
  for (const note of notes) await page.request.delete(`${app.baseUrl}/api/entries/${note.id}`);
});

async function listCollections(page: Page): Promise<Made[]> {
  return (await (await page.request.get(`${app.baseUrl}/api/collections`)).json()).collections;
}

/** A collection made through the API (fake data), with a first page number when one is given. */
async function seed(page: Page, name: string, paperPage?: number): Promise<Made> {
  const data = paperPage === undefined ? { name } : { name, paperPage };
  return (await (await page.request.post(`${app.baseUrl}/api/collections`, { data })).json()).collection;
}

const rowOf = (page: Page, name: string) => page.getByTestId("collection-row").filter({ hasText: name });
const sheet = (page: Page) => page.getByTestId("note-sheet");
const target = (page: Page) => sheet(page).getByTestId("collection-target");

/** Opens a collection page from the index of the notebook. */
async function openCollection(page: Page, name: string): Promise<void> {
  await gotoNotebook(page, app.baseUrl);
  await rowOf(page, name).click();
  await expect(page.getByTestId("collection-title")).toHaveText(name);
}

/** Scans a photo from the Scan tab and waits for the review sheet of a collection page. */
async function scanFromTab(page: Page): Promise<void> {
  await page.goto(`${app.baseUrl}/journal`);
  const chooser = await openScan(page);
  await chooser.setFiles(photo);
  await expect(sheet(page)).toBeVisible();
}

test("a collection page shows its notebook page number and no date, and the number can be edited", async ({ page }) => {
  const made = await seed(page, "misc", 12);
  await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: "2026-11-15", type: "task", title: "Write it down", collectionId: made.id } });
  await openCollection(page, "misc");

  await expect(page.getByTestId("collection-page-mark")).toHaveText("p. 12");
  await expect(page.getByTestId("collection-page")).not.toContainText(ISO_DATE);
  await expect(page.locator("#notes .paper-head")).not.toContainText(ISO_DATE);

  await page.getByTestId("collection-page-open").click();
  await expect(page.getByTestId("collection-page-input")).toHaveValue("12");
  await page.getByTestId("collection-page-input").fill("13");
  await page.locator("[data-action=save-page]").click();
  await expect(page.getByTestId("collection-page-mark")).toHaveText("p. 13");
  expect((await listCollections(page))[0]!.pages).toEqual([{ page: 1, number: 13 }]);
});

test("the Notes index row of a collection shows its page and no date", async ({ page }) => {
  await seed(page, "misc", 12);
  await gotoNotebook(page, app.baseUrl);
  await expect(rowOf(page, "misc").getByTestId("collection-row-page")).toHaveText("p. 12");
  await expect(rowOf(page, "misc")).not.toContainText(ISO_DATE);
});

test("Add page by number: the collection gets a second page with its own number, which can be edited, and the index lists both", async ({ page }) => {
  await seed(page, "misc", 12);
  await openCollection(page, "misc");
  await expect(page.getByTestId("collection-pages")).toHaveCount(0);

  await page.getByTestId("collection-add-page").click();
  await expect(page.getByTestId("collection-add-page-sheet")).toBeVisible();
  await page.getByTestId("collection-add-page-number").fill("15");
  await page.locator("[data-action=add-page-manual]").click();
  await expect(page.getByTestId("collection-page-mark")).toHaveText("pp. 12, 15");
  await expect(page.getByTestId("collection-page-chip")).toHaveText(["Page 1: p. 12", "Page 2: p. 15"]);

  await page.getByTestId("collection-page-chip").nth(1).click();
  await expect(page.getByTestId("collection-page-input")).toHaveValue("15");
  await page.getByTestId("collection-page-input").fill("16");
  await page.locator("[data-action=save-page]").click();
  await expect(page.getByTestId("collection-page-mark")).toHaveText("pp. 12, 16");

  await page.locator("[data-action=collection-back]").click();
  await expect(rowOf(page, "misc").getByTestId("collection-row-page")).toHaveText("pp. 12, 16");
  const index = (await (await page.request.get(`${app.baseUrl}/api/index`)).json()).pages as Array<{ number: number; page: number }>;
  expect(index.map((entry) => [entry.number, entry.page])).toEqual([[12, 1], [16, 2]]);
});

test("Add page by scan opens the camera for this collection: the review is on that collection, shows the page number and no date, and saving adds the page", async ({ page }) => {
  const made = await seed(page, "misc", 12);
  await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: "2026-11-15", type: "task", title: "Already here", collectionId: made.id } });
  app.ocr.setPageNumber(14);
  await openCollection(page, "misc");

  await page.getByTestId("collection-add-page").click();
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("collection-add-page-scan").click()]);
  await chooser.setFiles(photo);
  await doneButton(page).click();
  await reviewWhenReady(page);

  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page).locator('[data-field="date"]')).toHaveCount(0);
  await expect(sheet(page).getByTestId("note-day")).toHaveCount(0);
  await expect(target(page).locator("[data-action=target-existing]")).toHaveAttribute("aria-pressed", "true");
  await expect(target(page).getByTestId("target-choose")).toHaveText("misc");
  await expect(target(page).getByTestId("target-number")).toHaveValue("14");

  await sheet(page).locator("[data-action=save-note]").click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.getByTestId("collection-title")).toHaveText("misc");
  await expect(page.getByTestId("collection-page-mark")).toHaveText("pp. 12, 14");
  await expect(page.getByTestId("collection-page")).toContainText("Reading list");
  await expect(page.getByTestId("collection-page")).not.toContainText(ISO_DATE);

  const collections = await listCollections(page);
  expect(collections).toHaveLength(1);
  expect(collections[0]!.pages).toEqual([{ page: 1, number: 12 }, { page: 2, number: 14 }]);
  await expect.poll(async () => {
    const notebook = (await (await page.request.get(`${app.baseUrl}/api/notebooks`)).json()).notebooks[0];
    const detail = (await (await page.request.get(`${app.baseUrl}/api/notebooks/${notebook.id}`)).json()).pages as Array<{ number: number; photos: unknown[] }>;
    return detail.map((entry) => [entry.number, entry.photos.length]);
  }).toEqual([[12, 0], [14, 1]]);
});

test("a scan of type Collection has no date, a page number read from the page, and adds the page to an existing collection", async ({ page }) => {
  const made = await seed(page, "misc");
  app.ocr.setPageNumber(21);
  await scanFromTab(page);

  await expect(sheet(page).locator('[data-field="date"]')).toHaveCount(0);
  await expect(sheet(page).getByTestId("note-day")).toHaveCount(0);
  await expect(target(page).getByTestId("target-number")).toHaveValue("21");
  await expect(target(page).locator("[data-action=target-new]")).toHaveAttribute("aria-pressed", "true");
  await expect(target(page).getByTestId("target-name")).toHaveValue("Reading list");

  await target(page).locator("[data-action=target-existing]").click();
  await expect(page.getByTestId("collection-chooser")).toBeVisible();
  await page.getByTestId("collection-choice").filter({ hasText: "misc" }).click();
  await expect(target(page).getByTestId("target-choose")).toHaveText("misc");

  await sheet(page).locator("[data-action=save-note]").click();
  await expect(sheet(page)).toHaveCount(0);
  const collections = await listCollections(page);
  expect(collections.map((c) => [c.name, c.id])).toEqual([["misc", made.id]]);
  expect(collections[0]!.pages).toEqual([{ page: 1, number: 21 }]);
  const filed = (await (await page.request.get(`${app.baseUrl}/api/entries?collection=${made.id}`)).json()).entries as Array<{ title: string; noteKind: string }>;
  expect(filed.map((entry) => [entry.title, entry.noteKind])).toEqual([["Reading list", "misc"]]);
});

test("the default is a new collection named after the page; the number may be left empty and is edited before saving", async ({ page }) => {
  await scanFromTab(page);
  await expect(target(page).getByTestId("target-number")).toHaveValue("");
  await target(page).getByTestId("target-name").fill("Books");
  await sheet(page).locator("[data-action=save-note]").click();
  await expect(sheet(page)).toHaveCount(0);

  const collections = await listCollections(page);
  expect(collections.map((c) => [c.name, c.pages])).toEqual([["Books", [{ page: 1, number: null }]]]);
  expect(collections[0]).toMatchObject({ count: 1 });
});

test("a collection page cannot be saved without a name or a picked collection, or with a bad number", async ({ page }) => {
  await seed(page, "misc");
  await scanFromTab(page);
  await target(page).getByTestId("target-number").fill("abc");
  await sheet(page).locator("[data-action=save-note]").click();
  await expect(sheet(page).locator(".sheet-slot")).toHaveText("Use a whole number from 1 to 9999.");

  await target(page).getByTestId("target-number").fill("");
  await target(page).getByTestId("target-name").fill("");
  await sheet(page).locator("[data-action=save-note]").click();
  await expect(sheet(page).locator(".sheet-slot")).toHaveText("Give the collection a name.");

  await target(page).locator("[data-action=target-existing]").click();
  await page.getByTestId("collection-overlay").click({ position: { x: 4, y: 4 } });
  await sheet(page).locator("[data-action=save-note]").click();
  await expect(sheet(page).locator(".sheet-slot")).toHaveText("Choose the collection this page goes to.");
  expect(await listCollections(page)).toHaveLength(1);
});

test("a saved collection page opens without a day too", async ({ page }) => {
  await scanFromTab(page);
  await sheet(page).locator("[data-action=save-note]").click();
  await expect(sheet(page)).toHaveCount(0);
  await openCollection(page, "Reading list");
  await page.getByTestId("collection-page").locator(".paper-row", { hasText: "Reading list" }).locator('[data-action="open-entry"]').click();
  await expect(sheet(page)).toHaveAttribute("data-mode", "saved");
  await expect(sheet(page).getByTestId("note-day")).toHaveCount(0);
});
