import { expect, test, type Page } from "@playwright/test";
import { gotoNotebook, pinClock, pinnedDay, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

/** One free note and one collection, so a notebook has both to show. */
async function seed(page: Page): Promise<void> {
  const note = await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: pinnedDay(0), type: "note", title: "Wanderkarte", body: "# Karte" } });
  expect(note.status()).toBe(201);
  const made = await page.request.post(`${app.baseUrl}/api/collections`, { data: { name: "Lesestoff" } });
  expect(made.ok()).toBe(true);
}

const card = (page: Page) => page.getByTestId("note-row").filter({ hasText: "Wanderkarte" });

test("a notebook shows its note rows and collections, and a note opens its sheet", async ({ page }) => {
  await seed(page);
  await gotoNotebook(page, app.baseUrl);
  await expect(page.locator(".notes-actions button")).toHaveText(["New collection"]);
  await expect(page.getByTestId("collection-row").filter({ hasText: "Lesestoff" })).toBeVisible();
  await expect(card(page)).toBeVisible();
  await card(page).click();
  await expect(page.getByTestId("note-sheet")).toBeVisible();
});

test("with no collections and no notes the notebook shows the empty line", async ({ page }) => {
  const listed = await page.request.get(`${app.baseUrl}/api/collections`);
  for (const item of (await listed.json()).collections as Array<{ id: string }>) await page.request.delete(`${app.baseUrl}/api/collections/${item.id}`);
  const notes = await page.request.get(`${app.baseUrl}/api/entries?kind=notes`);
  for (const entry of (await notes.json()).entries as Array<{ id: string }>) await page.request.delete(`${app.baseUrl}/api/entries/${entry.id}`);
  await gotoNotebook(page, app.baseUrl);
  await expect(page.getByTestId("section-collections")).toContainText("No collections or notes in this notebook yet.");
});
