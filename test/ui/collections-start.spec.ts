import { expect, test } from "@playwright/test";
import { gotoNotebook, openNotebook, pinClock, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

test("the start row shows New collection only, and it asks for a name and opens the page", async ({ page }) => {
  await gotoNotebook(page, app.baseUrl);
  await expect(page.locator(".notes-actions button")).toHaveText(["New collection"]);
  await page.getByTestId("new-collection").click();
  await page.getByTestId("collection-name").fill("Start Probe");
  await page.locator("[data-action=create-collection]").click();
  await expect(page.getByTestId("collection-title")).toHaveText("Start Probe");
});

test("after a cold Settings load, the Notebook pane's New collection button still has its label", async ({ page }) => {
  await page.goto(`${app.baseUrl}/settings`);
  await expect(page.locator("[data-card=account]")).toBeVisible();
  await page.getByTestId("settings-back").click();
  await page.getByRole("navigation", { name: "Main" }).locator("[data-tab=journal]").click();
  await page.getByTestId("view-notebook").locator("visible=true").click();
  await openNotebook(page);
  await expect(page.getByTestId("new-collection")).toHaveText("New collection");
});
