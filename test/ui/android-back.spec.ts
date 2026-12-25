import { expect, test, type Page } from "@playwright/test";
import { pinClock, useBujo } from "./harness.ts";
import { openScan } from "./scan-helpers.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  // The install banner would sit over the sheets, so it is dismissed for the session before any page script runs.
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
});

const tabs = (page: Page) => page.getByRole("navigation", { name: "Main" });

test("Back from a tab returns to the tab before it, without a page load", async ({ page }) => {
  await page.goto(app.baseUrl);
  await tabs(page).getByRole("button", { name: "Migrate" }).click();
  await expect(page).toHaveURL(`${app.baseUrl}/open`);
  await tabs(page).locator("[data-tab=journal]").click();
  await expect(page).toHaveURL(`${app.baseUrl}/journal`);
  await expect(page.getByRole("heading", { name: "Daily Log", level: 1 })).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(`${app.baseUrl}/open`);
  await expect(page.getByRole("heading", { name: "Migrate", level: 1 })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(`${app.baseUrl}/`);
  await expect(page.getByRole("heading", { name: "Daily Log", level: 1 })).toBeVisible();
  await expect(tabs(page)).toBeVisible();
});

test("Back from settings returns to the tab it was opened from", async ({ page }) => {
  await page.goto(`${app.baseUrl}/open`);
  await page.getByTestId("open-settings").locator("visible=true").click();
  await expect(page).toHaveURL(`${app.baseUrl}/settings`);
  await expect(page.locator("[data-action=open-whats-new]")).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(`${app.baseUrl}/open`);
  await expect(page.getByRole("heading", { name: "Migrate", level: 1 })).toBeVisible();
});

test("Back closes the scan camera and stays on the tab", async ({ page }) => {
  await page.goto(`${app.baseUrl}/open`);
  await openScan(page);
  await expect(page.getByTestId("scan-screen")).toBeVisible();

  await page.goBack();
  await expect(page.getByTestId("scan-screen")).toHaveCount(0);
  await expect(page).toHaveURL(`${app.baseUrl}/open`);
  await expect(page.getByRole("heading", { name: "Migrate", level: 1 })).toBeVisible();
});
