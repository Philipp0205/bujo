import { expect, test, type Page } from "@playwright/test";
import { pinClock, pinnedDay, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

/** Every test starts from an empty log: all entries of the throwaway account go. */
test.afterEach(async ({ page }) => {
  const response = await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedDay(-60)}&to=${pinnedDay(10)}`);
  for (const entry of (await response.json()).entries as Array<{ id: string }>) await page.request.delete(`${app.baseUrl}/api/entries/${entry.id}`);
  const notes = await page.request.get(`${app.baseUrl}/api/entries?kind=notes`);
  for (const entry of (await notes.json()).entries as Array<{ id: string }>) await page.request.delete(`${app.baseUrl}/api/entries/${entry.id}`);
});

/** The switcher word of the pane on screen (the other panes keep a hidden copy of the row). */
const view = (page: Page, name: string) => page.getByTestId(`view-${name}`).locator("visible=true");

test("the Journal switches between daily, monthly, future, notebook and search inside the tab", async ({ page }) => {
  await page.goto(`${app.baseUrl}/journal`);
  await expect(page.getByRole("heading", { name: "Daily Log", level: 1 })).toBeVisible();
  await expect(page.getByTestId("view-switcher").locator(".view-tab")).toHaveText(["Future", "Month", "Daily", "Notebook", "Search"]);
  await view(page, "month").click();
  await expect(page.getByRole("heading", { name: "Monthly Log", level: 1 })).toBeVisible();
  await view(page, "future").click();
  await expect(page.getByRole("heading", { name: "Future Log", level: 1 })).toBeVisible();
  await view(page, "notebook").click();
  await expect(page.getByTestId("notebooks-title")).toBeVisible();
  await expect(page.getByTestId("notebook-row").first()).toBeVisible();
  await view(page, "search").click();
  await expect(page.getByTestId("search-input")).toBeFocused();
  await view(page, "daily").click();
  await expect(page.getByRole("heading", { name: "Daily Log", level: 1 })).toBeVisible();
  await expect(page).toHaveURL(`${app.baseUrl}/journal`);
});

test("the notebook pane holds the collections, notes and the page index", async ({ page }) => {
  await page.goto(`${app.baseUrl}/journal`);
  await view(page, "notebook").click();
  await page.getByTestId("notebook-row").first().click();
  await expect(page.getByTestId("notebook-title")).toBeVisible();
  await expect(page.getByTestId("section-collections")).toBeVisible();
  await page.getByTestId("open-index").click();
  await expect(page.getByTestId("index-grid")).toBeVisible();
});

test("search finds an entry, ignoring case and umlauts, and opens its day", async ({ page }) => {
  await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: pinnedDay(-2), type: "task", title: "Äpfel für Mama kaufen" } });
  await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: pinnedDay(0), type: "task", title: "Brot kaufen" } });
  await page.goto(`${app.baseUrl}/journal`);
  await view(page, "search").click();
  await page.getByTestId("search-input").fill("ÄPFEL");
  const results = page.getByTestId("search-result");
  await expect(results).toHaveCount(1);
  await expect(results.first()).toContainText("Äpfel für Mama kaufen");
  await expect(results.first().getByTestId("search-where")).toHaveText("Friday 13.11");
  await results.first().click();
  await expect(page.getByRole("heading", { name: "Daily Log", level: 1 })).toBeVisible();
  await expect(page.locator(".paper-row", { hasText: "Äpfel für Mama kaufen" })).toBeVisible();
  await expect(page.locator(".paper-row .paper-open[role], .paper-row button[data-action=open-entry]")).toHaveCount(0);
  await expect(page.locator(".paper-row").filter({ hasText: "Äpfel für Mama kaufen" }).getByTestId("digital-actions")).toBeVisible();
});

test("search finds a note by its text and opens it", async ({ page }) => {
  await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: pinnedDay(-1), type: "note", title: "Garten", body: "# Garten\n- Tomaten pflanzen" } });
  await page.goto(`${app.baseUrl}/journal`);
  await view(page, "search").click();
  await page.getByTestId("search-input").fill("tomaten");
  const result = page.getByTestId("search-result");
  await expect(result).toHaveCount(1);
  await expect(result.getByTestId("search-where")).toHaveText("Note");
  await result.click();
  await expect(page.getByTestId("note-sheet")).toBeVisible();
  await expect(page.getByTestId("note-sheet").locator("input, textarea")).toHaveCount(0);
});

test("search says so when nothing is found and goes back to the hint when emptied", async ({ page }) => {
  await page.goto(`${app.baseUrl}/journal`);
  await view(page, "search").click();
  await expect(page.getByTestId("search-note")).toHaveText("Type to find an entry or a note.");
  await page.getByTestId("search-input").fill("gibtesnicht");
  await expect(page.getByTestId("search-note")).toHaveText("Nothing found.");
  await page.getByTestId("search-input").fill("");
  await expect(page.getByTestId("search-note")).toHaveText("Type to find an entry or a note.");
});
