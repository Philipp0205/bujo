import { expect, test } from "@playwright/test";
import { pinClock, pinnedLastDay, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

test("Plugins page lists the monthly and future log as Always on", async ({ page }) => {
  await page.goto(`${app.baseUrl}/plugins`);
  const row = page.locator("[data-plugin-id='bujo.horizon']");
  await expect(row).toContainText("Monthly and future log");
  await expect(row.locator("[data-plugin-core='bujo.horizon']")).toHaveText("Always on");
  await expect(row.getByRole("switch")).toHaveCount(0);
});

test("the switcher shows Future, Month, Daily in that order and each opens its view", async ({ page }) => {
  await page.goto(`${app.baseUrl}/journal`);
  const switcher = page.getByTestId("view-switcher");
  await expect(switcher.getByRole("button")).toHaveText(["Future", "Month", "Daily", "Notebook", "Search"]);
  await expect(page.getByTestId("view-daily")).toHaveAttribute("aria-pressed", "true");

  await page.getByTestId("view-future").click();
  await expect(page.getByRole("heading", { name: "Future Log", level: 1 })).toBeVisible();
  await expect(page.getByTestId("view-future")).toHaveAttribute("aria-pressed", "true");

  await page.getByTestId("view-month").click();
  await expect(page.getByRole("heading", { name: "Monthly Log", level: 1 })).toBeVisible();
  await expect(page.getByTestId("month-heading")).toBeVisible();

  await page.getByTestId("view-daily").click();
  await expect(page.getByRole("heading", { name: "Daily Log", level: 1 })).toBeVisible();
});

test("a month task is shown by the Month view the plugin contributes", async ({ page }) => {
  const made = await page.request.post(`${app.baseUrl}/api/entries`, { data: { type: "task", date: pinnedLastDay(0), title: "Monatsaufgabe", horizon: "month-task" } });
  expect(made.status()).toBe(201);
  await page.goto(`${app.baseUrl}/journal?view=month`);
  await page.getByTestId("month-next").click();
  await expect(page.getByTestId("month-tasks").locator(".paper-row", { hasText: "Monatsaufgabe" })).toBeVisible();
  const found = await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedLastDay(0)}&to=${pinnedLastDay(0)}`);
  for (const entry of (await found.json()).entries as Array<{ id: string }>) await page.request.delete(`${app.baseUrl}/api/entries/${entry.id}`);
});

test("after a cold Settings load, the Journal opened from the Settings link still labels the switcher Future, Month, Daily, Notebook, Search", async ({ page }) => {
  await page.goto(`${app.baseUrl}/settings`);
  await expect(page.locator("[data-section=plugins]")).toBeVisible();
  await page.getByTestId("settings-back").click();
  await page.getByRole("navigation", { name: "Main" }).locator("[data-tab=journal]").click();
  await expect(page.getByTestId("view-switcher").getByRole("button")).toHaveText(["Future", "Month", "Daily", "Notebook", "Search"]);
});
