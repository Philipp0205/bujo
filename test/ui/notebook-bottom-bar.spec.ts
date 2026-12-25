import { expect, test, type Page } from "@playwright/test";
import { pinClock, showView, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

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

test("a cold start on / focuses the sticky note input and marks Today", async ({ page }) => {
  await page.goto(app.baseUrl);
  await expect(page.getByTestId("sticky-input")).toBeFocused();
  await expect(current(page)).toHaveText("Today");
  await expect(current(page)).toHaveCount(1);
});

test("Index opens the front page of the notebook and is the only active item", async ({ page }) => {
  await page.goto(app.baseUrl);
  await item(page, "Index").click();
  await expect(page.getByTestId("index-home")).toBeVisible();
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
  await expect(page.getByRole("heading", { name: "Migrate", level: 1 })).toBeVisible();
  await expect(current(page)).toHaveText("Migrate");
  await expect(current(page)).toHaveCount(1);
});

test("the old top link row is gone and there is no Inbox link on Today", async ({ page }) => {
  await page.goto(app.baseUrl);
  await expect(page.getByRole("button", { name: "Scan page" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Open tasks" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Inbox" })).toHaveCount(0);
  await expect(page.getByTestId("sticky-note")).toBeVisible();
  await expect(current(page)).toHaveText("Today");
});

test("the log views open from the Index and Today, and the bar never has two active items", async ({ page }) => {
  await page.goto(app.baseUrl);
  await item(page, "Index").click();
  await expect(current(page)).toHaveText("Index");
  await showView(page, "month");
  await expect(current(page)).toHaveText("Today");
  await showView(page, "future");
  await expect(current(page)).toHaveText("Today");
  await expect(current(page)).toHaveCount(1);
  await item(page, "Index").click();
  await page.getByTestId("search-input").fill("zzz");
  await expect(current(page)).toHaveText("Index");
});

test("Back returns to the place before and the mark follows", async ({ page }) => {
  await page.goto(app.baseUrl);
  await item(page, "Index").click();
  await item(page, "Migrate").click();
  await expect(current(page)).toHaveText("Migrate");
  await page.goBack();
  await expect(current(page)).toHaveText("Index");
  await expect(page.getByTestId("index-home")).toBeVisible();
  await item(page, "Migrate").click();
  await expect(current(page)).toHaveText("Migrate");
  await item(page, "Today").click();
  await expect(current(page)).toHaveText("Today");
  await page.goBack();
  await expect(current(page)).toHaveText("Migrate");
});

test("Back after leaving the index for a notebook does not bring the index back", async ({ page }) => {
  await page.goto(app.baseUrl);
  await item(page, "Index").click();
  await page.getByTestId("index-notebook").click();
  await page.getByTestId("notebook-row").first().click();
  await expect(page.getByTestId("notebook-title")).toBeVisible();
  await item(page, "Migrate").click();
  await page.goBack();
  await expect(page.getByTestId("index-home")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Start new notebook" })).toBeVisible();
});

test("Back from Migrate restores the notebooks list when it was the list that was left", async ({ page }) => {
  await page.goto(app.baseUrl);
  await item(page, "Index").click();
  await page.getByTestId("index-notebook").click();
  await expect(page.getByRole("button", { name: "Start new notebook" })).toBeVisible();
  await item(page, "Migrate").click();
  await page.goBack();
  await expect(page.getByTestId("index-home")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Start new notebook" })).toBeVisible();
});
