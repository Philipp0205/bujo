import { expect, test, type Page } from "@playwright/test";
import { line } from "../fake-ocr.ts";
import { gotoNotebook, gotoNotes, openNotebook, openSavedNote, pinClock, pinnedDay, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";
import { openScan, reviewWhenReady, shootAndDone } from "./scan-helpers.ts";

const app = useBujo();

// The first test needs a single notebook, so the specs of this file run in order and start the second one after it.
test.describe.configure({ mode: "serial" });

// A 1x1 PNG. The fake OCR service ignores the pixels and answers the lines the test sets.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const photo = { name: "note.png", mimeType: "image/png", buffer: PNG };
const PAGE = [line("none", "# Brotbacken"), line("•", "Sauerteig ansetzen"), line("•", "Mehl kaufen")];

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
  app.ocr.failWith(0);
  app.ocr.delay(0);
  app.ocr.setLines(PAGE);
});

/** Every note and collection goes after each test, so each starts clean (fake data only). */
test.afterEach(async ({ page }) => {
  for (const note of await notes(page)) await page.request.delete(`${app.baseUrl}/api/entries/${note.id}`);
  for (const collection of (await (await page.request.get(`${app.baseUrl}/api/collections`)).json()).collections) {
    await page.request.delete(`${app.baseUrl}/api/collections/${collection.id}`);
  }
});

const sheet = (page: Page) => page.getByTestId("note-sheet");
const chooser = (page: Page) => page.getByTestId("notebook-chooser");

type Listed = { id: string; title: string; notebookId: string | null };
type Book = { id: string; name: string; active: boolean };

/** Every saved free note, as the API lists them. */
async function notes(page: Page): Promise<Listed[]> {
  return (await (await page.request.get(`${app.baseUrl}/api/entries?kind=notes`)).json()).entries;
}

/** The notebooks, the active one first. */
async function books(page: Page): Promise<Book[]> {
  return (await (await page.request.get(`${app.baseUrl}/api/notebooks`)).json()).notebooks;
}

/** Makes sure a second notebook exists (the first one then ends today and "Second" is the active one). */
async function withSecondNotebook(page: Page): Promise<{ old: Book; active: Book }> {
  if ((await books(page)).length < 2) await page.request.post(`${app.baseUrl}/api/notebooks`, { data: { name: "Second", pageCount: 50 } });
  const all = await books(page);
  return { active: all.find((book) => book.active)!, old: all.find((book) => !book.active)! };
}

/** One saved free note in the active notebook, through the API. */
async function seedNote(page: Page, title: string): Promise<string> {
  const made = await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: pinnedDay(-1), type: "note", title, body: `# ${title}\n- eins` } });
  expect(made.status()).toBe(201);
  return (await made.json()).entry.id;
}

/** Scans the page of PAGE; the note review is up after this. */
async function scanNote(page: Page): Promise<void> {
  await page.goto(`${app.baseUrl}/journal`);
  await openScan(page);
  await shootAndDone(page, photo);
  await expect(sheet(page)).toBeVisible();
}

/** Waits for the notebook list the sheet reads to decide whether to show Move to notebook. */
function listRead(page: Page) {
  return page.waitForResponse((response) => new URL(response.url()).pathname === "/api/notebooks" && response.request().method() === "GET");
}

test("Move to notebook is hidden while there is only one notebook, in the editor and in the review", async ({ page }) => {
  expect(await books(page)).toHaveLength(1);
  await seedNote(page, "Einzeln");
  await gotoNotebook(page, app.baseUrl);
  const read = listRead(page);
  await page.getByTestId("note-row").filter({ hasText: "Einzeln" }).click();
  await read;
  await expect(sheet(page).getByTestId("note-delete")).toBeVisible();
  await expect(sheet(page).getByTestId("note-move")).toBeHidden();

  await scanNote(page);
  await expect(sheet(page).getByTestId("note-delete")).toBeVisible();
  await expect(sheet(page).getByTestId("note-move")).toBeHidden();
  await expect(sheet(page).getByTestId("note-goes-to")).toBeHidden();
});

test("a saved note moves to another notebook from its editor: it leaves the old one, shows in the new one, and survives a reload", async ({ page }) => {
  const { old, active } = await withSecondNotebook(page);
  const id = await seedNote(page, "Wanderer");
  await openSavedNote(page, app.baseUrl, "Wanderer");
  const move = sheet(page).getByTestId("note-move");
  await expect(move).toBeVisible();
  expect((await move.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  await move.click();
  await expect(chooser(page).getByTestId("notebook-choice")).toHaveCount(1);
  await expect(chooser(page)).toContainText("Notebook 1");
  await expect(chooser(page)).toContainText("Ended");
  await expect(chooser(page)).not.toContainText("Second");

  // A tap on the veil leaves everything as it is.
  await page.getByTestId("notebook-choice-overlay").click({ position: { x: 4, y: 4 } });
  await expect(chooser(page)).toHaveCount(0);
  await expect(sheet(page)).toBeVisible();
  expect((await notes(page)).find((note) => note.id === id)!.notebookId).toBe(active.id);

  await move.click();
  await chooser(page).getByTestId("notebook-choice").click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.getByTestId("note-row").filter({ hasText: "Wanderer" })).toHaveCount(0);
  expect((await notes(page)).find((note) => note.id === id)!.notebookId).toBe(old.id);

  await gotoNotes(page, app.baseUrl);
  await openNotebook(page, "Notebook 1");
  await expect(page.getByTestId("note-row").filter({ hasText: "Wanderer" })).toBeVisible();
});

test("Delete in the review of a new note asks to discard: cancel keeps the review, confirm drops the scan and creates no note", async ({ page }) => {
  await scanNote(page);
  await sheet(page).getByTestId("note-delete").click();
  await expect(page.getByTestId("note-delete-dialog")).toContainText("Discard \u201cBrotbacken\u201d?");
  await expect(page.getByTestId("note-delete-dialog")).toContainText("This scan will not be saved.");
  await page.getByTestId("note-delete-cancel").click();
  await expect(page.getByTestId("note-delete-dialog")).toHaveCount(0);
  await expect(sheet(page)).toBeVisible();

  await sheet(page).getByTestId("note-delete").click();
  await page.getByTestId("note-delete-confirm").click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.getByTestId("note-delete-dialog")).toHaveCount(0);
  expect(await notes(page)).toEqual([]);
});

test("Delete in a rescan of a saved note asks with the saved wording and deletes that note without applying the scan", async ({ page }) => {
  const id = await seedNote(page, "Alt");
  await openSavedNote(page, app.baseUrl, "Alt");
  const [files] = await Promise.all([page.waitForEvent("filechooser"), sheet(page).locator("[data-action=rescan-note]").click()]);
  await files.setFiles(photo);
  await reviewWhenReady(page);
  const review = page.locator("[data-testid=note-sheet][data-mode=review]");
  await expect(review).toBeVisible();
  await expect(review.getByTestId("note-match-text")).toContainText("Scanning your note \u201cAlt\u201d");

  await review.getByTestId("note-delete").click();
  await expect(page.getByTestId("note-delete-dialog")).toContainText("Delete \u201cAlt\u201d?");
  await expect(page.getByTestId("note-delete-dialog")).toContainText("Nothing in Nextcloud is touched.");
  await page.getByTestId("note-delete-cancel").click();
  expect((await notes(page)).map((note) => note.id)).toEqual([id]);

  await review.getByTestId("note-delete").click();
  await page.getByTestId("note-delete-confirm").click();
  await expect(sheet(page)).toHaveCount(0);
  expect(await notes(page)).toEqual([]);
});

test("a scan is filed in the notebook picked in the review, not the active one", async ({ page }) => {
  const { old, active } = await withSecondNotebook(page);
  await scanNote(page);
  const goes = sheet(page).getByTestId("note-goes-to");
  await expect(goes).toHaveText("Goes to Second");

  await sheet(page).getByTestId("note-move").click();
  await expect(chooser(page).getByTestId("notebook-choice")).toHaveCount(2);
  await expect(chooser(page).locator('[aria-pressed="true"]')).toContainText("Second");
  await chooser(page).locator(`[data-notebook-id="${old.id}"]`).click();
  await expect(chooser(page)).toHaveCount(0);
  await expect(goes).toHaveText("Goes to Notebook 1");
  expect(await notes(page)).toEqual([]);

  await sheet(page).locator("[data-action=save-note]").click();
  await expect(sheet(page)).toHaveCount(0);
  const saved = await notes(page);
  expect(saved).toHaveLength(1);
  expect(saved[0].notebookId).toBe(old.id);
  expect(saved[0].notebookId).not.toBe(active.id);
});

test("a collection page moves to another notebook and shows there", async ({ page }) => {
  const { old, active } = await withSecondNotebook(page);
  const made = await page.request.post(`${app.baseUrl}/api/collections`, { data: { name: "Gartenplan" } });
  const id = (await made.json()).collection.id;
  await gotoNotebook(page, app.baseUrl);
  await page.getByTestId("collection-row").filter({ hasText: "Gartenplan" }).click();
  await expect(page.getByTestId("collection-title")).toHaveText("Gartenplan");

  await page.getByTestId("collection-move-open").click();
  await expect(chooser(page).getByTestId("notebook-choice")).toHaveCount(1);
  await expect(chooser(page)).toContainText("Notebook 1");
  await chooser(page).getByTestId("notebook-choice").click();

  await expect(page.getByTestId("collection-title")).toHaveCount(0);
  await expect(page.getByTestId("collection-row").filter({ hasText: "Gartenplan" })).toHaveCount(0);
  const moved = (await (await page.request.get(`${app.baseUrl}/api/collections`)).json()).collections.find((c: { id: string }) => c.id === id);
  expect(moved.notebookId).toBe(old.id);
  expect(moved.notebookId).not.toBe(active.id);

  await gotoNotes(page, app.baseUrl);
  await openNotebook(page, "Notebook 1");
  await expect(page.getByTestId("collection-row").filter({ hasText: "Gartenplan" })).toBeVisible();
});
