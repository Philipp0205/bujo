import { expect, test, type Page } from "@playwright/test";
import { gotoNotebook, pinClock, pinnedDay, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

const STATE_KEY = "bujo.plugins.enabled";

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

/** Saves one plugin as switched off before any page script runs. */
async function switchOff(page: Page, id: string): Promise<void> {
  await page.addInitScript(([key, off]) => localStorage.setItem(key, JSON.stringify({ [off]: false })), [STATE_KEY, id]);
}

/** One free note and one collection, so a notebook has both to show. */
async function seed(page: Page): Promise<void> {
  const note = await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: pinnedDay(0), type: "note", title: "Wanderkarte", body: "# Karte" } });
  expect(note.status()).toBe(201);
  const made = await page.request.post(`${app.baseUrl}/api/collections`, { data: { name: "Lesestoff" } });
  expect(made.ok()).toBe(true);
}

const card = (page: Page) => page.getByTestId("note-grid").locator(".note-card", { hasText: "Wanderkarte" });

test("Settings > Plugins lists Notes with a switch that is on", async ({ page }) => {
  await page.goto(`${app.baseUrl}/settings`);
  const row = page.locator("[data-plugin-id='bujo.notes']");
  await expect(row).toContainText("Notes");
  await expect(row).toContainText("your notes stay saved");
  await expect(row.getByRole("switch")).toHaveAttribute("aria-checked", "true");
});

test("with bujo.notes off a notebook has no New note and no note cards, and with it on again both are back", async ({ page }) => {
  await seed(page);
  await page.goto(`${app.baseUrl}/settings`);
  await page.locator("[data-plugin-id='bujo.notes']").getByRole("switch").click();
  await gotoNotebook(page, app.baseUrl);
  await expect(page.getByTestId("new-note")).toHaveCount(0);
  await expect(page.getByTestId("note-grid")).toHaveCount(0);
  await expect(page.getByTestId("new-collection")).toBeVisible();
  await expect(page.getByTestId("collection-row").filter({ hasText: "Lesestoff" })).toBeVisible();

  await page.goto(`${app.baseUrl}/settings`);
  await page.locator("[data-plugin-id='bujo.notes']").getByRole("switch").click();
  await gotoNotebook(page, app.baseUrl);
  const buttons = page.locator(".notes-actions button");
  await expect(buttons).toHaveText(["New note", "New collection"]);
  await expect(card(page)).toBeVisible();
  await card(page).click();
  await expect(page.getByTestId("note-sheet")).toBeVisible();
});

test("with bujo.notes off and no collections the notebook shows the empty line", async ({ page }) => {
  await switchOff(page, "bujo.notes");
  const listed = await page.request.get(`${app.baseUrl}/api/collections`);
  for (const item of (await listed.json()).collections as Array<{ id: string }>) await page.request.delete(`${app.baseUrl}/api/collections/${item.id}`);
  await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: pinnedDay(0), type: "note", title: "Wanderkarte" } });
  await gotoNotebook(page, app.baseUrl);
  await expect(page.getByTestId("section-collections")).toContainText("No collections or notes in this notebook yet.");
});

test("the backlog-off page has the Backlog heading above the note and the link", async ({ page }) => {
  await switchOff(page, "bujo.backlog");
  await page.goto(`${app.baseUrl}/backlog`);
  await expect(page.getByRole("heading", { name: "Backlog", level: 1 })).toBeVisible();
  await expect(page.getByTestId("page-off")).toContainText("Backlog is switched off");
  await expect(page.getByTestId("page-off").getByRole("link", { name: "Open Settings" })).toHaveAttribute("href", "/settings");
});
