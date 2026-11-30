import { expect, test, type Locator, type Page } from "@playwright/test";
import { gotoNotebook, pinClock, useBujo, pinnedDay, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

// A made-up tiny JPEG for the kept scan photos. Never a real page photo.
const JPEG = Buffer.from(
  "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=",
  "base64",
);

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

const LONG = "Wein Klemmbrett mit sehr langem Titel fuer die Seite";

/** A collection through the API of the test app; paperPage is its notebook number (13 by default). Resolves with its id. */
async function makeCollection(page: Page, name: string, paperPage: number | null = 13): Promise<string> {
  const made = await page.request.post(`${app.baseUrl}/api/collections`, { data: { name, paperPage } });
  expect(made.ok()).toBe(true);
  return ((await made.json()) as { collection: { id: string } }).collection.id;
}

/** Keeps a fake scan photo on a page of a collection and resolves with its id. A byte is added so two photos differ. */
async function keepPhoto(page: Page, collection: string, pageNo: number, mark: number): Promise<string> {
  const stored = await page.request.post(`${app.baseUrl}/api/page-photos?collection=${collection}&page=${pageNo}`, {
    data: Buffer.concat([JPEG, Buffer.from([mark])]),
    headers: { "content-type": "image/jpeg" },
  });
  expect(stored.status()).toBe(201);
  return ((await stored.json()) as { id: string }).id;
}

/** Opens a collection from the title rows of the active notebook. */
async function openCollection(page: Page, name: string): Promise<void> {
  await gotoNotebook(page, app.baseUrl);
  await page.locator(`[data-testid=collection-row][aria-label="Open collection: ${name}"]`).click();
  await expect(page.getByTestId("collection-title")).toHaveText(name);
  await expect(page.getByTestId("collection-page")).toBeVisible();
}

/** True when the two boxes share any area. */
function overlap(a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

const box = async (locator: Locator) => (await locator.boundingBox())!;

test("the Notes tab is a list of title rows: no photo grid, no photos, collections and notes still reachable", async ({ page }) => {
  await makeCollection(page, "Schallplatten");
  const note = await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: pinnedDay(-1), type: "note", title: "Agent Harness", body: "# Idee" } });
  expect(note.status()).toBe(201);
  const id = ((await note.json()) as { entry: { id: string } }).entry.id;
  const stored = await page.request.post(`${app.baseUrl}/api/entries/${id}/photo`, { data: JPEG, headers: { "content-type": "image/jpeg" } });
  expect(stored.status()).toBe(200);

  await gotoNotebook(page, app.baseUrl);
  await expect(page.getByTestId("collection-row").filter({ hasText: "Schallplatten" })).toBeVisible();
  await expect(page.getByTestId("note-row").filter({ hasText: "Agent Harness" })).toBeVisible();
  await expect(page.locator(".note-grid, .note-card, .note-photo, .note-placeholder")).toHaveCount(0);
  await expect(page.locator("#notes img")).toHaveCount(0);

  await page.getByTestId("note-row").filter({ hasText: "Agent Harness" }).click();
  await expect(page.getByTestId("note-sheet")).toBeVisible();
});

test("a note filed on a collection is not listed twice: it is read on the collection page", async ({ page }) => {
  const collection = await makeCollection(page, "Ablage");
  const made = await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: pinnedDay(-1), type: "note", title: "Abgelegt", body: "x", collectionId: collection } });
  expect(made.status()).toBe(201);
  await gotoNotebook(page, app.baseUrl);
  await expect(page.getByTestId("collection-row").filter({ hasText: "Ablage" })).toBeVisible();
  await expect(page.getByTestId("note-row").filter({ hasText: "Abgelegt" })).toHaveCount(0);
});

test("an opened scanned collection shows its scan: a thumbnail that opens the stored photo full size", async ({ page }) => {
  const id = await makeCollection(page, "Scan Seite");
  await keepPhoto(page, id, 1, 1);
  const newest = await keepPhoto(page, id, 1, 2);
  await openCollection(page, "Scan Seite");

  const scans = page.getByTestId("collection-scans");
  await expect(scans.getByTestId("page-thumb")).toHaveCount(1);
  await expect(scans.locator("img")).toHaveAttribute("src", `/api/page-photos/${newest}`);
  await expect.poll(() => scans.locator("img").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);

  await scans.getByTestId("page-thumb").click();
  await expect(page.getByTestId("page-photo-view")).toBeVisible();
  await expect(page.getByTestId("page-photo-img")).toHaveAttribute("src", `/api/page-photos/${newest}`);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("page-photo-view")).toHaveCount(0);
  await expect(page.getByTestId("collection-title")).toHaveText("Scan Seite");
});

test("a collection with several scanned pages shows one scan per page, each opening its own photo", async ({ page }) => {
  const id = await makeCollection(page, "Zwei Seiten", 20);
  const added = await page.request.post(`${app.baseUrl}/api/collections/${id}/pages`, { data: { paperPage: 21 } });
  expect(added.status()).toBe(201);
  const first = await keepPhoto(page, id, 1, 1);
  const second = await keepPhoto(page, id, 2, 2);
  await openCollection(page, "Zwei Seiten");

  const thumbs = page.getByTestId("collection-scans").getByTestId("page-thumb");
  await expect(thumbs).toHaveCount(2);
  await thumbs.nth(1).click();
  await expect(page.getByTestId("page-photo-img")).toHaveAttribute("src", `/api/page-photos/${second}`);
  await page.keyboard.press("Escape");
  await thumbs.nth(0).click();
  await expect(page.getByTestId("page-photo-img")).toHaveAttribute("src", `/api/page-photos/${first}`);
});

test("a collection without a scan shows no scan row", async ({ page }) => {
  await makeCollection(page, "Ohne Foto");
  await openCollection(page, "Ohne Foto");
  await expect(page.getByTestId("collection-scans")).toHaveCount(0);
});

test("a long title wraps below nothing: the title, the page mark and the back link never meet the action links at 390px", async ({ page }) => {
  await makeCollection(page, LONG);
  await openCollection(page, LONG);

  const title = await box(page.getByTestId("collection-title"));
  const mark = await box(page.getByTestId("collection-page-mark"));
  const back = await box(page.locator("[data-action=collection-back]"));
  const tools = await box(page.locator(".collection-tools"));
  const head = await box(page.locator(".collection-head"));

  expect(title.height).toBeGreaterThan(96);
  expect(overlap(title, tools)).toBe(false);
  expect(overlap(mark, title)).toBe(false);
  expect(overlap(back, title)).toBe(false);
  expect(overlap(mark, back)).toBe(false);
  expect(title.y + title.height).toBeLessThanOrEqual(tools.y);
  expect(head.y + head.height).toBeLessThanOrEqual(tools.y);
  expect(back.x + back.width).toBeLessThanOrEqual(390);
});

test("a short title keeps the one-line head: 96px tall, the links right under it", async ({ page }) => {
  await makeCollection(page, "Wein");
  await openCollection(page, "Wein");
  const head = await box(page.locator(".collection-head"));
  const title = await box(page.getByTestId("collection-title"));
  const tools = await box(page.locator(".collection-tools"));
  expect(Math.round(head.height)).toBe(96);
  expect(Math.round(title.height)).toBe(96);
  expect(Math.round(tools.y)).toBe(Math.round(head.y + head.height));
});
