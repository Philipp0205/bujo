import { expect, test, type Page } from "@playwright/test";
import { line } from "../fake-ocr.ts";
import { pinClock, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";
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
  await clearAll(page);
});

/** The written index and the collections start empty in every test. */
async function clearAll(page: Page): Promise<void> {
  for (const entry of await entries(page)) await page.request.delete(`${app.baseUrl}/api/index/entries/${entry.id}`);
  const collections = (await (await page.request.get(`${app.baseUrl}/api/collections`)).json()).collections as Array<{ id: string }>;
  for (const collection of collections) await page.request.delete(`${app.baseUrl}/api/collections/${collection.id}`);
}

async function entries(page: Page): Promise<Array<{ id: string; topic: string; pages: string; source: string }>> {
  return (await (await page.request.get(`${app.baseUrl}/api/index/entries`)).json()).entries;
}

async function seed(page: Page, topic: string, pages: string): Promise<void> {
  expect((await page.request.post(`${app.baseUrl}/api/index/entries`, { data: { topic, pages } })).status()).toBe(201);
}

/** Opens the Index tab and waits for its first view. */
async function openIndex(page: Page): Promise<void> {
  await page.goto(`${app.baseUrl}/journal`);
  await page.getByRole("navigation", { name: "Main" }).locator("[data-tab=heft]").click();
  await page.getByTestId("index-views").waitFor();
}

const topics = (page: Page) => page.getByTestId("written-topic");

test("the Index shows the handwritten index by default, in the order written, with search kept at the top", async ({ page }) => {
  await seed(page, "Future log", "2-5");
  await seed(page, "Goals", "12");
  await seed(page, "Books", "20, 23");
  await openIndex(page);

  await expect(page.getByTestId("index-view-index")).toHaveAttribute("aria-selected", "true");
  await expect(topics(page)).toHaveText(["Future log", "Goals", "Books"]);
  await expect(page.getByTestId("written-pages")).toHaveText(["2-5", "12", "20, 23"]);
  await expect(page.getByTestId("index-pages")).toBeHidden();
  await expect(page.getByTestId("index-section-daily")).toBeHidden();
  await expect(page.getByTestId("search-input")).toBeVisible();
  await expect(page.getByTestId("index-home")).not.toContainText("null");
});

test("an empty index shows the quiet paper note with both actions", async ({ page }) => {
  await openIndex(page);
  await expect(page.getByTestId("written-empty")).toHaveText("Your index is empty. Scan your index page or add a line.");
  await expect(page.getByTestId("written-scan")).toBeVisible();
  await expect(page.getByTestId("written-add")).toBeVisible();
  await expect(page.getByTestId("index-section-daily")).toBeHidden();
});

test("a line is added, edited and deleted by hand", async ({ page }) => {
  await openIndex(page);
  await page.getByTestId("written-add").click();
  await page.getByTestId("written-input-topic").fill("Goals");
  await page.getByTestId("written-input-pages").fill("12,13");
  await page.getByTestId("written-save").click();
  await expect(topics(page)).toHaveText(["Goals"]);
  await expect(page.getByTestId("written-pages")).toHaveText(["12, 13"]);

  await page.getByTestId("written-edit").click();
  await page.getByTestId("written-input-topic").fill("Big goals");
  await page.getByTestId("written-input-pages").fill("14-15");
  await page.getByTestId("written-save").click();
  await expect(topics(page)).toHaveText(["Big goals"]);
  await expect(page.getByTestId("written-pages")).toHaveText(["14-15"]);

  await page.getByTestId("written-edit").click();
  await page.getByTestId("written-delete").click();
  await expect(page.getByTestId("written-empty")).toBeVisible();
  expect(await entries(page)).toEqual([]);
});

test("a bad page text is refused and the form stays open", async ({ page }) => {
  await openIndex(page);
  await page.getByTestId("written-add").click();
  await page.getByTestId("written-input-topic").fill("Goals");
  await page.getByTestId("written-input-pages").fill("abc");
  await page.getByTestId("written-save").click();
  await expect(page.getByTestId("written-error")).toBeVisible();
  await expect(page.getByTestId("written-form")).toBeVisible();
});

test("a line opens its page when the app knows it, and says so quietly when the page is not scanned yet", async ({ page }) => {
  await page.request.post(`${app.baseUrl}/api/collections`, { data: { name: "Goals", paperPage: 12 } });
  await seed(page, "Goals", "12");
  await seed(page, "Trip", "99");
  await openIndex(page);

  await page.getByTestId("written-open").filter({ hasText: "Trip" }).click();
  await expect(page.getByTestId("written-note")).toHaveText("This page is not scanned yet.");
  await page.getByTestId("written-open").filter({ hasText: "Goals" }).click();
  await expect(page.getByTestId("collection-title")).toHaveText("Goals");
});

test("the Pages view shows a cell for every page with scanned ones marked and the list of scanned pages; the choice survives a reload", async ({ page }) => {
  await page.request.post(`${app.baseUrl}/api/collections`, { data: { name: "Goals", paperPage: 12 } });
  const count = (await (await page.request.get(`${app.baseUrl}/api/notebooks`)).json()).notebooks[0].pageCount as number;
  await seed(page, "Goals", "12");
  await openIndex(page);

  await page.getByTestId("index-view-pages").click();
  await expect(page.getByTestId("index-grid")).toBeVisible();
  await expect(page.getByTestId("index-cell")).toHaveCount(count);
  await expect(page.locator('[data-testid=index-cell][data-number="12"]')).not.toHaveAttribute("data-scanned", "0");
  await expect(page.locator('[data-testid=index-cell][data-number="11"]')).toHaveAttribute("data-scanned", "0");
  await expect(page.getByTestId("index-section-collections").getByTestId("home-row")).toContainText("Goals");
  await expect(page.getByTestId("written-index")).toBeHidden();

  await page.reload();
  await page.getByRole("navigation", { name: "Main" }).locator("[data-tab=heft]").click();
  await expect(page.getByTestId("index-view-pages")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("index-grid")).toBeVisible();

  await page.getByTestId("index-view-index").click();
  await expect(topics(page)).toHaveText(["Goals"]);
  await expect(page.getByTestId("index-pages")).toBeHidden();
});

test("a scanned page of the grid opens its page", async ({ page }) => {
  await page.request.post(`${app.baseUrl}/api/collections`, { data: { name: "Goals", paperPage: 12 } });
  await openIndex(page);
  await page.getByTestId("index-view-pages").click();
  await page.locator('[data-testid=index-cell][data-number="12"]').click();
  await expect(page.getByTestId("collection-title")).toHaveText("Goals");
});

test("a scanned page titled Index lists its lines in the review and Add puts them in the Index; a rescan updates instead of duplicating", async ({ page }) => {
  app.ocr.setLines([line("none", "Index"), line("none", "Goals 12"), line("none", "Future log 2-5")]);
  await page.goto(`${app.baseUrl}/journal`);
  await (await openScan(page)).setFiles(photo);

  const sheet = page.getByTestId("index-review");
  await expect(page.getByTestId("index-review-sub")).toHaveText("Goes to the Index");
  await expect(sheet.getByTestId("index-review-row")).toHaveCount(2);
  await expect(sheet.getByTestId("index-review-topic").first()).toHaveValue("Goals");
  await expect(sheet.getByTestId("index-review-pages").nth(1)).toHaveValue("2-5");
  await sheet.getByTestId("index-review-topic").first().fill("Big goals");
  await expect(page.getByTestId("index-review-apply")).toHaveText("Add 2 lines to the Index");
  expect(await entries(page)).toEqual([]);

  await page.getByTestId("index-review-apply").click();
  await expect(sheet).toHaveCount(0);
  await expect(topics(page)).toHaveText(["Big goals", "Future log"]);
  expect((await entries(page)).map((entry) => entry.source)).toEqual(["scan", "scan"]);

  app.ocr.setLines([line("none", "Inhalt"), line("none", "future log 2-6"), line("none", "Books 20")]);
  await page.getByRole("navigation", { name: "Main" }).locator("[data-tab=journal]").click();
  await (await openScan(page)).setFiles(photo);
  await page.getByTestId("index-review-apply").click();
  await expect(topics(page)).toHaveText(["Big goals", "Future log", "Books"]);
  await expect(page.getByTestId("written-pages")).toHaveText(["12", "2-6", "20"]);
});
