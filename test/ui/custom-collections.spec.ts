import { expect, test, type Page } from "@playwright/test";
import { line } from "../fake-ocr.ts";
import { gotoIndex, pinClock, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";
import { openScan } from "./scan-helpers.ts";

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
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
  app.ocr.failWith(0);
  app.ocr.delay(0);
  app.ocr.setPage(null);
  app.ocr.setPageNumber(undefined);
});

/** Every collection goes after each test, so each starts empty. */
test.afterEach(async ({ page }) => {
  for (const collection of await listCollections(page)) await page.request.delete(`${app.baseUrl}/api/collections/${collection.id}`);
});

async function listCollections(page: Page): Promise<Array<{ id: string; name: string }>> {
  return (await (await page.request.get(`${app.baseUrl}/api/collections`)).json()).collections;
}

test("the Index is structured by the core collections: Index row, Future log, Monthly log, Daily log, then Custom collections, with no duplicates", async ({ page }) => {
  await page.request.post(`${app.baseUrl}/api/collections`, { data: { name: "Challenges", paperPage: 40 } });
  await gotoIndex(page, app.baseUrl);

  await expect(page.getByTestId("index-heading")).toContainText(["Future log", "Monthly log", "Daily log", "Custom collections"]);
  await expect(page.getByTestId("index-heading")).toHaveCount(4);
  await expect(page.getByTestId("index-row")).toContainText("Index");
  await expect(page.getByTestId("index-row-page")).toHaveText("p. 1");
  const home = page.getByTestId("index-home");
  for (const old of ["Core collections", "Future and monthly logs", "Daily logs"]) await expect(home.getByText(old, { exact: true })).toHaveCount(0);
  await expect(home.getByText("Future log", { exact: true })).toHaveCount(1);
  await expect(home.getByText("Daily log", { exact: true })).toHaveCount(1);
  const custom = page.getByTestId("index-section-collections");
  await expect(custom.getByTestId("home-row")).toContainText("Challenges");
  await expect(custom.getByTestId("new-collection")).toBeVisible();
});

test("the rows open their pages: the Future log heading opens the future log, a day opens its page, the Index row stays on the index", async ({ page }) => {
  await gotoIndex(page, app.baseUrl);
  await page.getByTestId("index-row").click();
  await expect(page.getByTestId("index-home")).toBeVisible();

  await page.locator("[data-testid=index-heading] [data-kind=future]").click();
  await expect(page.getByTestId("future-heading")).toBeVisible();

  await gotoIndex(page, app.baseUrl);
  await page.locator("[data-testid=index-section-daily] [data-testid=home-row]").first().click();
  await expect(page.getByTestId("page-date")).toBeVisible();
});

test("New collection offers Goals, Challenges and Tasks as quick picks; creating Goals lists it and opens its page", async ({ page }) => {
  await gotoIndex(page, app.baseUrl);
  await page.getByTestId("index-section-collections").getByTestId("new-collection").click();
  await expect(page.getByTestId("collection-example")).toHaveText(["Goals", "Challenges", "Tasks"]);
  await page.locator("[data-example=Goals]").click();
  await expect(page.getByTestId("collection-name")).toHaveValue("Goals");
  await page.locator("[data-action=create-collection]").click();

  await expect(page.getByTestId("collection-title")).toHaveText("Goals");
  await expect(page.locator("[data-action=collection-back]")).toHaveText("Index");
  await expect(page.locator("[data-action=collection-back]")).toHaveAttribute("aria-label", "Back to the index");
  expect((await listCollections(page)).map((item) => item.name)).toEqual(["Goals"]);

  await page.locator("[data-action=collection-back]").click();
  await gotoIndex(page, app.baseUrl);
  await expect(page.getByTestId("index-section-collections").getByTestId("home-row")).toContainText("Goals");
});

test("a scan of a page titled Goals lands on the Goals custom collection after review and apply", async ({ page }) => {
  const made = (await (await page.request.post(`${app.baseUrl}/api/collections`, { data: { name: "Goals" } })).json()).collection as { id: string };
  app.ocr.setLines([line("none", "goals"), line("•", "Run a half marathon"), line("•", "Read 20 books")]);
  await page.goto(`${app.baseUrl}/journal`);
  const chooser = await openScan(page);
  await chooser.setFiles(photo);

  const sheet = page.getByTestId("note-sheet");
  const target = sheet.getByTestId("collection-target");
  await expect(target.locator("[data-action=target-existing]")).toHaveAttribute("aria-pressed", "true");
  await expect(target.getByTestId("target-choose")).toHaveText("Goals");
  await expect(target.locator("[data-action=target-existing]")).toHaveText("Add to existing custom collection");

  await sheet.locator("[data-action=save-note]").click();
  await expect(sheet).toHaveCount(0);
  const collections = await listCollections(page);
  expect(collections.map((item) => item.id)).toEqual([made.id]);
  const filed = (await (await page.request.get(`${app.baseUrl}/api/entries?collection=${made.id}`)).json()).entries as Array<{ title: string }>;
  expect(filed.map((entry) => entry.title)).toEqual(["goals"]);
});

test("a scan titled like no custom collection offers a new custom collection named after the title", async ({ page }) => {
  await page.request.post(`${app.baseUrl}/api/collections`, { data: { name: "Goals" } });
  app.ocr.setLines([line("none", "Reading list"), line("•", "Dune")]);
  await page.goto(`${app.baseUrl}/journal`);
  const chooser = await openScan(page);
  await chooser.setFiles(photo);

  const target = page.getByTestId("note-sheet").getByTestId("collection-target");
  await expect(target.locator("[data-action=target-new]")).toHaveAttribute("aria-pressed", "true");
  await expect(target.locator("[data-action=target-new]")).toHaveText("New custom collection");
  await expect(target.getByTestId("target-name")).toHaveValue("Reading list");
});
