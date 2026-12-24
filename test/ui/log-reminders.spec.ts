import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { pinClock, pinnedDay, pinnedMonth, REMIND_FUTURE_KEY, REMIND_MONTHLY_KEY, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";
import { applyCarriedTask } from "./scan-helpers.ts";

const app = useBujo();

const OLDEST: string = JSON.parse(readFileSync(new URL("../../public/whats-new.json", import.meta.url), "utf8")).at(-1).id;

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  // The install banner and the what's new sheet would sit over the log, so both are out of the way before any page script runs.
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

/** A calendar day as YYYY-MM-DD in the local time zone, n days from today. */
const day = pinnedDay;

/** The month n months from this one, as YYYY-MM. */
const month = pinnedMonth;

/** Every test starts from an empty log: all entries of the throwaway account go. */
test.afterEach(async ({ page }) => {
  const response = await page.request.get(`${app.baseUrl}/api/entries?from=${day(-40)}&to=${month(3)}-28`);
  for (const entry of (await response.json()).entries as Array<{ id: string }>) await page.request.delete(`${app.baseUrl}/api/entries/${entry.id}`);
});

const summary = (page: Page) => page.getByTestId("scan-summary");
const monthlyNudge = (page: Page) => page.getByTestId("remind-monthly");
const futureNudge = (page: Page) => page.getByTestId("remind-future");
const stored = (page: Page, key: string) => page.evaluate((k) => localStorage.getItem(k), key);

/** Opens the log and waits until its page head is there. */
async function openLog(page: Page): Promise<void> {
  await page.goto(`${app.baseUrl}/journal`);
  await expect(page.getByTestId("page-head")).toBeVisible();
}

/** Clears one reminder's stored dismissal (the harness seeds both as dismissed), or sets it to a value. "" means nothing stored. */
async function setStored(page: Page, key: string, value: string): Promise<void> {
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [key, value]);
}

/** Applies a scan that carries one earlier task onto today's page, so the summary sheet is up. */
async function carryOne(page: Page, title: string, from = day(-2)): Promise<void> {
  await applyCarriedTask(page, app, title, from, day(0));
}

test("after a scan that moved a task the summary offers the monthly log; Open the monthly log closes it and shows Month", async ({ page }) => {
  await openLog(page);
  await setStored(page, REMIND_MONTHLY_KEY, "");
  await carryOne(page, "Alt eins");
  await expect(monthlyNudge(page)).toBeVisible();
  await expect(page.getByTestId("remind-monthly-open")).toHaveText("Open the monthly log");

  await page.getByTestId("remind-monthly-open").click();
  await expect(summary(page)).toHaveCount(0);
  await expect(page.getByTestId("month-heading")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Monthly Log", level: 1 })).toBeVisible();
  expect(await stored(page, REMIND_MONTHLY_KEY)).toBe(day(0));
});

test("Not now and Escape dismiss the monthly nudge for today and leave the Daily view", async ({ page }) => {
  await openLog(page);
  await setStored(page, REMIND_MONTHLY_KEY, "");
  await carryOne(page, "Alt zwei");
  await page.getByTestId("remind-monthly-later").click();
  await expect(summary(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Daily Log", level: 1 })).toBeVisible();
  expect(await stored(page, REMIND_MONTHLY_KEY)).toBe(day(0));

  // Escape is another way out of the same nudge, on another day.
  await setStored(page, REMIND_MONTHLY_KEY, day(-1));
  await carryOne(page, "Alt drei", day(-3));
  await expect(monthlyNudge(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(summary(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Daily Log", level: 1 })).toBeVisible();
  expect(await stored(page, REMIND_MONTHLY_KEY)).toBe(day(0));
});

test("a second summary the same day shows Done and no monthly nudge", async ({ page }) => {
  await openLog(page);
  await setStored(page, REMIND_MONTHLY_KEY, "");
  await carryOne(page, "Alt vier");
  await expect(monthlyNudge(page)).toBeVisible();
  await page.getByTestId("remind-monthly-later").click();
  await expect(summary(page)).toHaveCount(0);

  await carryOne(page, "Alt fuenf", day(-4));
  await expect(monthlyNudge(page)).toHaveCount(0);
  await expect(page.getByTestId("scan-summary-close")).toBeVisible();
});

test("yesterday's dismissal does not hide the monthly nudge", async ({ page }) => {
  await openLog(page);
  await setStored(page, REMIND_MONTHLY_KEY, day(-1));
  await carryOne(page, "Alt sieben");
  await expect(monthlyNudge(page)).toBeVisible();
});

test("a nudge dismissed today does not come back in the next summary, and Done closes it", async ({ page }) => {
  await openLog(page);
  await setStored(page, REMIND_MONTHLY_KEY, "");
  await carryOne(page, "Alt acht");
  await expect(monthlyNudge(page)).toBeVisible();
  await page.getByTestId("remind-monthly-later").click();
  await expect(summary(page)).toHaveCount(0);

  await setStored(page, REMIND_MONTHLY_KEY, day(0));
  await carryOne(page, "Alt neun", day(-5));
  await expect(monthlyNudge(page)).toHaveCount(0);
  await page.getByTestId("scan-summary-close").click();
  await expect(summary(page)).toHaveCount(0);
  expect(await stored(page, REMIND_MONTHLY_KEY)).toBe(day(0));
});

/** Reloads the log with the future-log dismissal cleared (or set), as on the first open of a month. */
async function firstOpen(page: Page, value = ""): Promise<void> {
  await openLog(page);
  await setStored(page, REMIND_FUTURE_KEY, value);
  await openLog(page);
}

test("the first open of a month shows the future-log nudge; Open the future log goes to Future", async ({ page }) => {
  await firstOpen(page);
  await expect(futureNudge(page)).toBeVisible();
  await expect(page.getByTestId("remind-future-open")).toHaveText("Open the future log");
  await page.getByTestId("remind-future-open").click();
  await expect(futureNudge(page)).toHaveCount(0);
  await expect(page.getByTestId("future-heading")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Future Log", level: 1 })).toBeVisible();
  expect(await stored(page, REMIND_FUTURE_KEY)).toBe(month(0));
});

test("Not now dismisses the future nudge without changing the view, and a reload does not show it again", async ({ page }) => {
  await firstOpen(page);
  await page.getByTestId("remind-future-later").click();
  await expect(futureNudge(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Daily Log", level: 1 })).toBeVisible();
  expect(await stored(page, REMIND_FUTURE_KEY)).toBe(month(0));

  await openLog(page);
  await expect(page.getByTestId("page-head")).toBeVisible();
  await expect(futureNudge(page)).toHaveCount(0);
});

test("Escape dismisses the future nudge for the month", async ({ page }) => {
  await firstOpen(page);
  await expect(futureNudge(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(futureNudge(page)).toHaveCount(0);
  expect(await stored(page, REMIND_FUTURE_KEY)).toBe(month(0));
});

test("a dismissal from last month shows the future nudge again", async ({ page }) => {
  await firstOpen(page, month(-1));
  await expect(futureNudge(page)).toBeVisible();
});

test("the future nudge waits for the what's new sheet and then shows", async ({ page }) => {
  await openLog(page);
  await setStored(page, REMIND_FUTURE_KEY, "");
  await page.evaluate(() => localStorage.removeItem("bujo-whats-new-seen"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: OLDEST } });
  await openLog(page);
  const sheet = page.getByTestId("whats-new-sheet");
  await expect(sheet).toBeVisible();
  await expect(futureNudge(page)).toHaveCount(0);

  await page.locator("[data-action=whats-new-done]").click();
  await expect(sheet).toHaveCount(0);
  await expect(futureNudge(page)).toBeVisible();
});
