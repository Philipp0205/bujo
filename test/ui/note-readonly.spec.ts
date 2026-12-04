import { expect, test, type Page } from "@playwright/test";
import { openSavedNote, pinClock, pinnedDay, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

const BODY = "# Garden plan\nPlant **carrots** early.\n- beds\n- [ ] buy seed";

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

const sheet = (page: Page) => page.getByTestId("note-sheet");

/** Every free note goes after each test, so each starts with none. */
test.afterEach(async ({ page }) => {
  const found = (await (await page.request.get(`${app.baseUrl}/api/entries?kind=notes`)).json()).entries;
  for (const entry of found) await page.request.delete(`${app.baseUrl}/api/entries/${entry.id}`);
});
/** Seeds a saved note through the test API (never a real list). */
async function seed(page: Page, title: string, body: string): Promise<void> {
  const made = await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: pinnedDay(0), type: "note", title, body } });
  expect(made.status()).toBe(201);
}

/** Seeds a saved note, opens the Notebook and that note's sheet. */
async function openSaved(page: Page, title: string, body: string): Promise<void> {
  await seed(page, title, body);
  await openSavedNote(page, app.baseUrl, title);
  await page.evaluate(() => document.fonts.ready);
  await expect(sheet(page)).toHaveAttribute("data-mode", "saved");
}

/** The sheet has nothing to type in and nothing that edits the text. */
async function expectReadOnly(page: Page, title: string): Promise<void> {
  const open = sheet(page);
  await expect(open.getByTestId("note-title")).toHaveText(title);
  await expect(open.locator("input, textarea, select, [contenteditable]")).toHaveCount(0);
  await expect(open.getByTestId("note-toolbar")).toHaveCount(0);
  await expect(open.locator('[data-action="save-note"], [data-action="note-edit"], [data-action="note-preview"]')).toHaveCount(0);
  await expect(open.getByRole("button", { name: /^(save|edit|preview)$/i })).toHaveCount(0);
}

test("a saved note opens read-only: rendered body, title as text, no textarea, toolbar or Save", async ({ page }) => {
  await openSaved(page, "Beete", BODY);
  const preview = sheet(page).getByTestId("note-preview");
  await expect(preview).toBeVisible();
  await expect(preview.locator("h3")).toHaveText("Garden plan");
  await expect(preview.locator("strong")).toHaveText("carrots");
  await expect(preview).not.toContainText("**");
  await expect(preview.locator("li")).toHaveCount(2);
  await expectReadOnly(page, "Beete");
  await expect(sheet(page).locator('[data-action="copy-note"]')).toBeVisible();
  await expect(sheet(page).locator('[data-action="rescan-note"]')).toBeVisible();
  await expect(sheet(page).getByTestId("note-delete")).toBeVisible();
});

test("a note opened from Journal search is the same read-only sheet", async ({ page }) => {
  await seed(page, "Garten", BODY);
  await page.goto(`${app.baseUrl}/journal`);
  await page.getByTestId("view-search").locator("visible=true").click();
  await page.getByTestId("search-input").fill("carrots");
  await page.getByTestId("search-result").click();
  await expect(sheet(page)).toHaveAttribute("data-mode", "saved");
  await expect(sheet(page).getByTestId("note-preview").locator("strong")).toHaveText("carrots");
  await expectReadOnly(page, "Garten");
});

test("Copy puts the markdown on the clipboard", async ({ page }) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await openSaved(page, "Beete zwei", BODY);
  const copy = sheet(page).locator('[data-action="copy-note"]');
  await copy.click();
  await expect(copy).toHaveText("Copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(BODY);
});

test("HTML and javascript links in a note render as text, with no script run and no javascript href", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("dialog", (dialog) => {
    errors.push(`dialog: ${dialog.message()}`);
    void dialog.dismiss();
  });
  await openSaved(page, "Unsicher", "<script>window.__pwned = 1</script>\n<img src=x onerror=\"window.__pwned = 2\">\n[click](javascript:window.__pwned=3) and [ok](https://example.com)");
  const preview = sheet(page).getByTestId("note-preview");
  await expect(preview).toContainText("<script>");
  await expect(preview.locator("script, img")).toHaveCount(0);
  await expect(preview.locator('a[href^="javascript"]')).toHaveCount(0);
  await expect(preview.locator("a")).toHaveCount(1);
  await expect(preview.locator("a")).toHaveAttribute("href", "https://example.com");
  expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
  expect(errors).toEqual([]);
});

test("a notebook has no New note button: notes come in by scan", async ({ page }) => {
  await seed(page, "Beete", BODY);
  await openSavedNote(page, app.baseUrl, "Beete");
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.getByTestId("new-note")).toHaveCount(0);
  await expect(page.getByTestId("new-collection")).toBeVisible();
});
