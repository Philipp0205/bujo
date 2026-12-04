import { expect, test, type Page } from "@playwright/test";
import { gotoNotebook, openNoteEditor, pinClock, pinnedDay, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  // The install banner and the what's new sheet would sit over the page, so both are out of the way before any page script runs.
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

/** Today as YYYY-MM-DD in the local time zone, which is the day the log shows. */
const today = () => pinnedDay(0);

const rowOf = (page: Page, title: string) => page.locator(".paper-row", { hasText: title });

async function openNotes(page: Page): Promise<void> {
  await gotoNotebook(page, app.baseUrl);
  await expect(page.getByTestId("new-note")).toBeVisible();
}

/** Makes a collection from the index with the name typed in the chooser, and waits for its page. */
async function createCollection(page: Page, name: string): Promise<void> {
  await page.getByTestId("new-collection").click();
  await page.getByTestId("collection-name").fill(name);
  await page.locator("[data-action=create-collection]").click();
  await expect(page.getByTestId("collection-title")).toHaveText(name);
}

test("a free-form note is written on the Notes screen without a scan: several lines, saved, on the list", async ({ page }) => {
  await openNotes(page);
  await page.getByTestId("new-note").click();
  const sheet = page.getByTestId("note-sheet");
  await expect(sheet).toHaveAttribute("data-mode", "new");
  await sheet.locator("[data-field=title]").fill("Trip ideas");
  await sheet.locator("[data-field=body]").fill("# Trip\n\n- the coast\n- the hills");
  await sheet.locator("[data-action=save-note]").click();
  await expect(sheet).toHaveCount(0);

  const card = page.getByTestId("note-row").filter({ hasText: "Trip ideas" });
  await expect(card).toBeVisible();
  await expect(page.getByTestId("note-placeholder")).toHaveCount(0);
  await card.click();
  await openNoteEditor(page.getByTestId("note-sheet"));
  await expect(page.getByTestId("note-sheet").locator("[data-field=body]")).toHaveValue("# Trip\n\n- the coast\n- the hills");

  const listed = await page.request.get(`${app.baseUrl}/api/entries?kind=notes`);
  const notes = (await listed.json()).entries as Array<{ title: string; type: string; body: string; hasPhoto: boolean }>;
  const saved = notes.find((note) => note.title === "Trip ideas")!;
  expect(saved.type).toBe("note");
  expect(saved.body.split("\n")).toHaveLength(4);
  expect(saved.hasPhoto).toBe(false);
});

test("a collection is created, listed in the index and opened; its entries are read-only rows", async ({ page }) => {
  await openNotes(page);
  await createCollection(page, "books to read");
  await expect(page.getByTestId("collection-page")).toBeVisible();
  await expect(page.locator("[data-testid=collection-add-input], [data-action=collection-add]")).toHaveCount(0);

  const collections = await page.request.get(`${app.baseUrl}/api/collections`);
  const collection = ((await collections.json()).collections as Array<{ id: string; name: string }>).find((item) => item.name === "books to read")!;
  const ids: string[] = [];
  for (const title of ["Dune", "Emma"]) {
    const created = await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: today(), type: "task", title, collectionId: collection.id } });
    expect(created.status()).toBe(201);
    ids.push((await created.json()).entry.id);
  }
  expect((await page.request.patch(`${app.baseUrl}/api/entries/${ids[0]}`, { data: { type: "done" } })).status()).toBe(200);

  await page.locator("[data-action=collection-back]").click();
  const index = page.getByTestId("collection-index");
  await expect(index.getByTestId("collection-row").filter({ hasText: "books to read" })).toContainText("2 entries");
  await index.getByTestId("collection-row").filter({ hasText: "books to read" }).click();
  await expect(rowOf(page, "Dune")).toHaveAttribute("data-type", "done");
  await expect(rowOf(page, "Emma")).toHaveAttribute("data-type", "task");
  await expect(page.locator(".paper-row button")).toHaveCount(0);
});

test("a collection is renamed from its page: the title and the index row change, a clash is refused", async ({ page }) => {
  await page.request.post(`${app.baseUrl}/api/collections`, { data: { name: "films" } });
  await openNotes(page);
  await createCollection(page, "recipes");

  await page.getByTestId("collection-rename-open").click();
  const input = page.getByTestId("collection-name");
  await expect(input).toHaveValue("recipes");
  await input.fill("FILMS");
  await page.locator("[data-action=rename-collection]").click();
  await expect(page.getByTestId("collection-note")).toHaveText("Another collection already has that name.");

  await input.fill("Baking recipes");
  await page.locator("[data-action=rename-collection]").click();
  await expect(page.getByTestId("collection-rename")).toHaveCount(0);
  await expect(page.getByTestId("collection-title")).toHaveText("Baking recipes");

  await page.locator("[data-action=collection-back]").click();
  const index = page.getByTestId("collection-index");
  await expect(index.getByTestId("collection-row").filter({ hasText: "Baking recipes" })).toBeVisible();
  await expect(index.getByTestId("collection-row").filter({ hasText: /^recipes/ })).toHaveCount(0);
});

test("deleting a collection asks first: cancel keeps the page, confirm removes it with its entries, none is back on the log", async ({ page }) => {
  const made = await page.request.post(`${app.baseUrl}/api/collections`, { data: { name: "herb beds" } });
  const collection = (await made.json()).collection as { id: string };
  const task = await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: today(), type: "task", title: "Sow basil", collectionId: collection.id } });
  expect(task.status()).toBe(201);

  await openNotes(page);
  await page.getByTestId("collection-row").filter({ hasText: "herb beds" }).click();
  await page.getByTestId("collection-delete-open").click();
  await expect(page.getByTestId("collection-confirm")).toContainText("its entries and its photos will be deleted");
  await page.getByTestId("collection-delete-cancel").click();
  await expect(page.getByTestId("collection-confirm")).toHaveCount(0);
  await expect(page.getByTestId("collection-title")).toHaveText("herb beds");
  await expect(rowOf(page, "Sow basil")).toBeVisible();

  await page.getByTestId("collection-delete-open").click();
  await page.getByTestId("collection-delete-confirm").click();
  await expect(page.getByTestId("new-collection")).toBeVisible();
  await expect(page.getByTestId("collection-row").filter({ hasText: "herb beds" })).toHaveCount(0);

  await page.goto(`${app.baseUrl}/journal`);
  await expect(page.getByRole("heading", { name: "Daily Log", level: 1 })).toBeVisible();
  await expect(rowOf(page, "Sow basil")).toHaveCount(0);
  const day = (await (await page.request.get(`${app.baseUrl}/api/entries?from=${today()}&to=${today()}`)).json()).entries as Array<{ title: string }>;
  expect(day.map((item) => item.title)).not.toContain("Sow basil");
});

test("add to index: a page number lists the collection with that number, and clearing it removes the listing", async ({ page }) => {
  const made = await page.request.post(`${app.baseUrl}/api/collections`, { data: { name: "herb beds" } });
  const collection = (await made.json()).collection as { id: string };
  await openNotes(page);
  await page.getByTestId("collection-row").filter({ hasText: "herb beds" }).click();
  await expect(page.getByTestId("collection-page-open")).toHaveText("Add to index");
  await page.getByTestId("collection-page-open").click();
  await page.getByTestId("collection-page-input").fill("31");
  await page.locator("[data-action=save-page]").click();
  await expect(page.getByTestId("collection-page-mark")).toHaveText("p. 31");

  const listed = async () => ((await (await page.request.get(`${app.baseUrl}/api/index`)).json()).pages as Array<{ number: number; ref: string }>).filter((item) => item.ref === collection.id);
  expect((await listed()).map((item) => item.number)).toEqual([31]);

  await page.getByTestId("collection-page-open").click();
  await page.getByTestId("collection-page-clear").click();
  await expect(page.getByTestId("collection-page-mark")).toHaveCount(0);
  expect(await listed()).toEqual([]);
});
