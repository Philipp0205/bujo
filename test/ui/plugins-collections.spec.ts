import { expect, test } from "@playwright/test";
import { gotoNotebook, openNotebook, pinClock, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

test("Plugins page lists Collections as Always on with no switch", async ({ page }) => {
  await page.goto(`${app.baseUrl}/plugins`);
  const row = page.locator("[data-plugin-id='bujo.collections']");
  await expect(row).toContainText("Collections");
  await expect(row.locator("[data-plugin-core='bujo.collections']")).toHaveText("Always on");
  await expect(row.getByRole("switch")).toHaveCount(0);
});

test("the start row shows New note then New collection, and New collection asks for a name and opens the page", async ({ page }) => {
  await gotoNotebook(page, app.baseUrl);
  await expect(page.locator(".notes-actions button")).toHaveText(["New note", "New collection"]);
  await page.getByTestId("new-collection").click();
  await page.getByTestId("collection-name").fill("Plugin Probe");
  await page.locator("[data-action=create-collection]").click();
  await expect(page.getByTestId("collection-title")).toHaveText("Plugin Probe");
});

test("after a cold Settings load, the Notebook pane's New collection button still has its label", async ({ page }) => {
  await page.goto(`${app.baseUrl}/settings`);
  await expect(page.locator("[data-section=plugins]")).toBeVisible();
  await page.getByTestId("settings-back").click();
  await page.getByRole("navigation", { name: "Main" }).locator("[data-tab=journal]").click();
  await page.getByTestId("view-notebook").locator("visible=true").click();
  await openNotebook(page);
  await expect(page.getByTestId("new-collection")).toHaveText("New collection");
});
