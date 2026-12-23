import { expect, test, type Page } from "@playwright/test";
import { pinClock, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

const bar = (page: Page) => page.getByRole("navigation", { name: "Main" });
const item = (page: Page, name: string) => bar(page).getByRole("button", { name, exact: true });
const current = (page: Page) => bar(page).locator("[aria-current=page]");

test("the bar shows Index, Today, Scan, Migrate in that order", async ({ page }) => {
  await page.goto(app.baseUrl);
  await expect(bar(page).locator(".ak-tab")).toHaveText(["Index", "Today", "Scan", "Migrate"]);
  await expect(item(page, "Scan")).toBeVisible();
});

test("a cold start on / focuses the daily capture input and marks Today", async ({ page }) => {
  await page.goto(app.baseUrl);
  await expect(page.getByTestId("daily-add-input")).toBeFocused();
  await expect(current(page)).toHaveText("Today");
  await expect(current(page)).toHaveCount(1);
});

test("Index opens the notebook grid and is the only active item", async ({ page }) => {
  await page.goto(app.baseUrl);
  await item(page, "Index").click();
  await expect(page.getByTestId("index-grid")).toBeVisible();
  await expect(current(page)).toHaveText("Index");
  await expect(current(page)).toHaveCount(1);
});

test("Scan opens the scan flow and is never the current page", async ({ page }) => {
  await page.goto(app.baseUrl);
  await item(page, "Scan").click();
  await expect(page.getByTestId("scan-screen")).toBeVisible();
  await expect(item(page, "Scan")).not.toHaveAttribute("aria-current", "page");
});

test("Migrate opens the Open page and is marked active", async ({ page }) => {
  await page.goto(app.baseUrl);
  await item(page, "Migrate").click();
  await expect(page).toHaveURL(`${app.baseUrl}/open`);
  await expect(page.getByRole("heading", { name: "Open", level: 1 })).toBeVisible();
  await expect(current(page)).toHaveText("Migrate");
  await expect(current(page)).toHaveCount(1);
});

test("the old top link row is gone and the Inbox has a quiet link on Today", async ({ page }) => {
  await page.goto(app.baseUrl);
  await expect(page.getByRole("button", { name: "Scan page" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Open tasks" })).toHaveCount(0);
  await page.getByRole("link", { name: "Inbox" }).click();
  await expect(page).toHaveURL(`${app.baseUrl}/?view=inbox`);
  await expect(page.getByTestId("inbox-title")).toBeVisible();
  await expect(current(page)).toHaveCount(0);
});

test("the switcher views still work and the bar never has two active items", async ({ page }) => {
  await page.goto(app.baseUrl);
  const pick = (view: string) => page.getByTestId(`view-${view}`).locator("visible=true").click();
  await page.getByTestId("view-switcher").locator("visible=true").waitFor();
  await pick("notebook");
  await expect(current(page)).toHaveText("Index");
  await pick("month");
  await expect(current(page)).toHaveText("Today");
  await pick("future");
  await expect(current(page)).toHaveText("Today");
  await expect(current(page)).toHaveCount(1);
  await pick("search");
  await expect(current(page)).toHaveText("Today");
});

test("Back returns to the place before and the mark follows", async ({ page }) => {
  await page.goto(app.baseUrl);
  await item(page, "Index").click();
  await item(page, "Migrate").click();
  await expect(current(page)).toHaveText("Migrate");
  await page.goBack();
  await expect(current(page)).toHaveText("Index");
  await expect(page.getByTestId("index-grid")).toBeVisible();
  await item(page, "Migrate").click();
  await expect(current(page)).toHaveText("Migrate");
  await item(page, "Today").click();
  await expect(current(page)).toHaveText("Today");
  await page.goBack();
  await expect(current(page)).toHaveText("Migrate");
});

test("Back after leaving the grid for the notebook does not bring the grid back", async ({ page }) => {
  await page.goto(app.baseUrl);
  await item(page, "Index").click();
  await expect(page.getByTestId("index-grid")).toBeVisible();
  await page.locator("[data-action=index-back]").click();
  await expect(page.getByTestId("notebook-title")).toBeVisible();
  await item(page, "Migrate").click();
  await page.goBack();
  await expect(page.getByTestId("index-grid")).not.toBeVisible();
  await expect(page.getByRole("button", { name: "Start new notebook" })).toBeVisible();
});

test("Back from Migrate restores the Notebook switcher view, the notebooks list", async ({ page }) => {
  await page.goto(app.baseUrl);
  await page.getByTestId("view-notebook").locator("visible=true").click();
  await expect(page.getByRole("button", { name: "Start new notebook" })).toBeVisible();
  await item(page, "Migrate").click();
  await page.goBack();
  await expect(page.getByTestId("index-grid")).not.toBeVisible();
  await expect(page.getByRole("button", { name: "Start new notebook" })).toBeVisible();
});
