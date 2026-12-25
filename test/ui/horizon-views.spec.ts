import { expect, test } from "@playwright/test";
import { pinClock, pinnedLastDay, showView, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

test("Future and Month open from the Index and Daily from Today, each with its own title", async ({ page }) => {
  await page.goto(`${app.baseUrl}/journal`);
  await expect(page.getByTestId("view-switcher")).toHaveCount(0);

  await showView(page, "future");
  await expect(page.getByRole("heading", { name: "Future Log", level: 1 })).toBeVisible();

  await showView(page, "month");
  await expect(page.getByRole("heading", { name: "Monthly Log", level: 1 })).toBeVisible();
  await expect(page.getByTestId("month-heading")).toBeVisible();

  await showView(page, "daily");
  await expect(page.getByRole("heading", { name: "Daily Log", level: 1 })).toBeVisible();
});

test("a month task is shown by the Month view", async ({ page }) => {
  const made = await page.request.post(`${app.baseUrl}/api/entries`, { data: { type: "task", date: pinnedLastDay(0), title: "Monatsaufgabe", horizon: "month-task" } });
  expect(made.status()).toBe(201);
  await page.goto(`${app.baseUrl}/journal?view=month`);
  await page.getByTestId("month-next").click();
  await expect(page.getByTestId("month-tasks").locator(".paper-row", { hasText: "Monatsaufgabe" })).toBeVisible();
  const found = await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedLastDay(0)}&to=${pinnedLastDay(0)}`);
  for (const entry of (await found.json()).entries as Array<{ id: string }>) await page.request.delete(`${app.baseUrl}/api/entries/${entry.id}`);
});

test("after a cold Settings load, the Journal opened from the Settings link has no switcher row and its Index tab lists the sections", async ({ page }) => {
  await page.goto(`${app.baseUrl}/settings`);
  await expect(page.locator("[data-card=account]")).toBeVisible();
  await page.getByTestId("settings-back").click();
  await page.getByRole("navigation", { name: "Main" }).locator("[data-tab=journal]").click();
  await expect(page.getByTestId("page-date")).toBeVisible();
  await expect(page.getByTestId("view-switcher")).toHaveCount(0);
  await page.getByRole("navigation", { name: "Main" }).locator("[data-tab=heft]").click();
  await expect(page.getByTestId("index-heading")).toHaveText(["Core collections", "Future and monthly logs", "Daily logs", "Custom collections"]);
});
