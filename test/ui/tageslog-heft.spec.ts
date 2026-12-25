import { expect, test } from "@playwright/test";
import { pinClock, pinnedDay, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

declare global {
  interface Window {
    BujoLog: { main: { show(): void } };
    BujoNav: { update: { canReload(): boolean } };
  }
}

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

test("the sticky note captures a line and digital actions on the page require an explicit choice", async ({ page }) => {
  await page.goto(app.baseUrl);
  const bar = page.getByRole("navigation", { name: "Main" });
  await expect(bar.locator(".ak-tab")).toHaveText(["Index", "Today", "Scan", "Migrate"]);
  await expect(page.getByTestId("page-date")).toBeVisible();
  await page.getByTestId("sticky-input").fill("Synthetic task");
  await page.getByTestId("sticky-add").click();
  const row = page.locator(".paper-row").filter({ hasText: "Synthetic task" });
  await expect(row.getByText("Digital only")).toBeVisible();
  await row.locator("[data-action=digital-edit]").click();
  await row.getByRole("textbox").fill("Edited task");
  await row.getByRole("button", { name: "Save" }).click();
  await expect(page.locator(".paper-row").filter({ hasText: "Edited task" })).toBeVisible();
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.locator(".paper-row").filter({ hasText: "Edited task" }).locator("[data-action=digital-delete]").click();
  await expect(page.locator(".paper-row").filter({ hasText: "Edited task" })).toBeVisible();
  await page.locator(".paper-row").filter({ hasText: "Edited task" }).locator("[data-action=digital-written]").click();
  await expect(page.locator(".paper-row").filter({ hasText: "Edited task" }).getByText("Digital only")).toHaveCount(0);
  const entries = await (await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedDay(0)}&to=${pinnedDay(0)}`)).json();
  expect(entries.entries.find((entry: { title: string }) => entry.title === "Edited task").onPaper).toBe(true);
});

test("Index opens the front page of the notebook, the numbered grid stays under the notebook, and existing views remain reachable", async ({ page }) => {
  await page.request.post(`${app.baseUrl}/api/collections`, { data: { name: "Synthetic collection", paperPage: 5 } });
  await page.goto(app.baseUrl);
  await page.getByRole("navigation", { name: "Main" }).locator("[data-tab=heft]").click();
  await expect(page.getByTestId("index-section-collections").getByTestId("home-row")).toContainText("Synthetic collection");
  await page.getByTestId("index-notebook").click();
  await page.getByTestId("notebook-row").first().click();
  await page.getByTestId("open-index").click();
  await expect(page.getByTestId("index-grid")).toBeVisible();
  await expect(page.getByTestId("index-cell").first()).toHaveAttribute("data-scanned", "0");
  await expect(page.locator('[data-testid="index-cell"][data-number="5"]')).toHaveAttribute("data-scanned", "unknown");
  await expect(page.locator('[data-testid="index-cell"][data-number="5"]')).toHaveAccessibleName(/Collection, scan status unknown/);
  await expect(page.getByRole("list", { name: "Page types" }).getByRole("listitem")).toHaveText(["Daily", "Monthly", "Future", "Collection"]);
  await page.getByRole("navigation", { name: "Main" }).locator("[data-tab=journal]").click();
  await expect(page.getByTestId("sticky-input")).toBeVisible();
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Migrate" }).click();
  await expect(page).toHaveURL(`${app.baseUrl}/open`);
  await expect(page.getByRole("heading", { name: "Migrate", level: 1 })).toBeVisible();
});

test("a refused add keeps the draft, and a refresh does not erase it", async ({ page }) => {
  await page.goto(app.baseUrl);
  const input = page.getByTestId("sticky-input");
  await input.fill("Unfinished synthetic line");
  await page.route("**/api/entries", async (route) => {
    if (route.request().method() === "POST") await route.fulfill({ status: 400, json: { error: "title is too long" } });
    else await route.continue();
  });
  await page.getByTestId("sticky-add").click();
  await expect(page.locator(".paper-toast")).toContainText("Could not add it");
  await expect(input).toHaveValue("Unfinished synthetic line");
  await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: pinnedDay(0), type: "task", title: "Another synthetic line" } });
  await page.evaluate(() => window.BujoLog.main.show());
  await expect(page.locator(".paper-row").filter({ hasText: "Another synthetic line" })).toBeVisible();
  await expect(page.getByTestId("sticky-input")).toHaveValue("Unfinished synthetic line");
  await page.getByTestId("sticky-input").blur();
  const canReload = () => page.evaluate(() => window.BujoNav.update.canReload());
  expect(await canReload()).toBe(false);
  await page.getByTestId("sticky-input").fill("");
  await page.getByTestId("sticky-input").blur();
  expect(await canReload()).toBe(true);
});
