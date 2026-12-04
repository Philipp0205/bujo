import { expect, test, type Page } from "@playwright/test";
import { gotoNotebook, openIndexPage, pinClock, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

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

const row = (page: Page, id: string) => page.locator(`[data-plugin-id='${id}']`);

test("Plugins page lists the notebook page list and the backlog with switches that are on", async ({ page }) => {
  await page.goto(`${app.baseUrl}/plugins`);
  await expect(row(page, "bujo.index")).toContainText("Notebook page list");
  await expect(row(page, "bujo.index").getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await expect(row(page, "bujo.backlog")).toContainText("Backlog");
  await expect(row(page, "bujo.backlog").getByRole("switch")).toHaveAttribute("aria-checked", "true");
});

test("with bujo.index off a notebook has no page list row, and with it on again the page list opens", async ({ page }) => {
  await page.goto(`${app.baseUrl}/plugins`);
  await row(page, "bujo.index").getByRole("switch").click();
  await gotoNotebook(page, app.baseUrl);
  await expect(page.getByTestId("open-index")).toBeVisible();
  await openIndexPage(page);
  await expect(page.getByTestId("index-grid")).toBeVisible();
  await expect(page.getByTestId("open-page-list")).toHaveCount(0);

  await page.goto(`${app.baseUrl}/plugins`);
  await row(page, "bujo.index").getByRole("switch").click();
  await gotoNotebook(page, app.baseUrl);
  await openIndexPage(page);
  await page.getByTestId("open-page-list").click();
  await expect(page.getByTestId("index-title")).toBeVisible();
  await page.locator("[data-action=index-back]").click();
  await expect(page.getByTestId("notebook-index-title")).toBeVisible();
});

test("with bujo.backlog off /backlog shows the switched-off note, and Settings has no backlog section", async ({ page }) => {
  await switchOff(page, "bujo.backlog");
  await page.goto(`${app.baseUrl}/backlog`);
  await expect(page.getByTestId("page-off")).toContainText("Backlog is switched off");
  await expect(page.getByTestId("page-off").getByRole("link", { name: "Open Plugins" })).toHaveAttribute("href", "/plugins");
  await expect(page.locator("li.ak-row")).toHaveCount(0);
  await page.goto(`${app.baseUrl}/settings`);
  await expect(page.locator("[data-action=open-whats-new]")).toBeVisible();
  await expect(page.locator("[data-section=backlog]")).toHaveCount(0);
});

test("with bujo.backlog on Settings links to the backlog and the backlog page loads", async ({ page }) => {
  await page.goto(`${app.baseUrl}/settings`);
  await page.locator("[data-section=backlog] [data-action=open-backlog]").click();
  await expect(page).toHaveURL(`${app.baseUrl}/backlog`);
  await expect(page.getByRole("heading", { name: "Backlog", level: 1 })).toBeVisible();
  await expect(page.getByTestId("page-off")).toHaveCount(0);
});
