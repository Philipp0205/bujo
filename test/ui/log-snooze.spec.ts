import { expect, test, type Page } from "@playwright/test";
import { pinClock, pinnedDay, pinnedMonth, REMIND_FUTURE_KEY, REMIND_FUTURE_SNOOZE_KEY, REMIND_MONTHLY_KEY, REMIND_MONTHLY_SNOOZE_KEY, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

/** Every test starts from an empty log: all entries of the throwaway account go. */
test.afterEach(async ({ page }) => {
  const response = await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedDay(-40)}&to=${pinnedMonth(3)}-28`);
  for (const entry of (await response.json()).entries as Array<{ id: string }>) await page.request.delete(`${app.baseUrl}/api/entries/${entry.id}`);
});

const day = pinnedDay;
const futureNudge = (page: Page) => page.getByTestId("remind-future");
const monthlyNudge = (page: Page) => page.getByTestId("remind-monthly");
const choice = (page: Page) => page.getByTestId("remind-snooze");
const stored = (page: Page, key: string) => page.evaluate((k) => localStorage.getItem(k), key);

/** Opens the log and waits until its scripts are wired. */
async function openLog(page: Page): Promise<void> {
  await page.goto(`${app.baseUrl}/`);
  await page.waitForFunction(() => !!document.querySelector(".paper-add"));
}

/** Stores a value for a reminder key (empty string means not dismissed). */
async function setStored(page: Page, key: string, value: string): Promise<void> {
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [key, value]);
}

/** The first open of a month: the future dismissal is cleared, then the log opens again. */
async function firstOpen(page: Page): Promise<void> {
  await openLog(page);
  await setStored(page, REMIND_FUTURE_KEY, "");
  await openLog(page);
}

/** Finishes a migration of one earlier task and waits for the tally. */
async function migrateOne(page: Page, title: string, date = day(-2)): Promise<void> {
  const response = await page.request.post(`${app.baseUrl}/api/entries`, { data: { type: "task", date, title } });
  expect(response.status()).toBe(201);
  await openLog(page);
  await page.getByTestId("migrate-open").click();
  await page.locator("[data-action=daily-all]").click();
  await page.getByTestId("migrate-done").click();
  await expect(page.getByTestId("migrate-summary")).toBeVisible();
}

test("Remind me later on the future nudge shows next month and a date, and Not now stays as it was", async ({ page }) => {
  await firstOpen(page);
  await expect(page.getByTestId("remind-future-snooze")).toHaveText("Remind me later");
  await expect(page.getByTestId("remind-future-later")).toHaveText("Not now");
  await page.getByTestId("remind-future-snooze").click();
  await expect(choice(page)).toBeVisible();
  await expect(page.getByTestId("remind-next-month")).toHaveText("Next month");
  await expect(page.getByTestId("remind-pick-date")).toHaveText("Pick a date");
  await expect(page.getByTestId("remind-date")).toBeHidden();
});

test("snooze to next month hides the future nudge until the 1st, shows it once, and the snooze is gone", async ({ page }) => {
  await firstOpen(page);
  await page.getByTestId("remind-future-snooze").click();
  await page.getByTestId("remind-next-month").click();
  await expect(futureNudge(page)).toHaveCount(0);
  expect(await stored(page, REMIND_FUTURE_SNOOZE_KEY)).toBe("2026-12-01");

  await openLog(page);
  await expect(page.getByTestId("view-daily")).toBeVisible();
  await page.waitForTimeout(300);
  await expect(futureNudge(page)).toHaveCount(0);

  // The day comes (the stored day edited to today): the nudge is due on this open and the snooze is used up as it shows.
  await setStored(page, REMIND_FUTURE_SNOOZE_KEY, day(0));
  await openLog(page);
  await expect(futureNudge(page)).toBeVisible();
  expect(await stored(page, REMIND_FUTURE_SNOOZE_KEY)).toBeNull();
  await page.getByTestId("remind-future-later").click();
  await expect(futureNudge(page)).toHaveCount(0);

  await openLog(page);
  await page.waitForTimeout(300);
  await expect(futureNudge(page)).toHaveCount(0);
});

test("snooze to a date in the same month shows the nudge on that date although the month was dismissed", async ({ page }) => {
  await firstOpen(page);
  await page.getByTestId("remind-future-snooze").click();
  await page.getByTestId("remind-pick-date").click();
  await page.getByTestId("remind-date").fill(day(10));
  await page.getByTestId("remind-date-confirm").click();
  await expect(futureNudge(page)).toHaveCount(0);
  expect(await stored(page, REMIND_FUTURE_SNOOZE_KEY)).toBe(day(10));
  expect(await stored(page, REMIND_FUTURE_KEY)).toBe(pinnedMonth(0));

  await openLog(page);
  await page.waitForTimeout(300);
  await expect(futureNudge(page)).toHaveCount(0);
  // The pinned clock moves to that date, still the same month: the nudge is due although this month was dismissed.
  await page.clock.setFixedTime(new Date(2026, 10, 25, 12, 0, 0));
  await openLog(page);
  await expect(futureNudge(page)).toBeVisible();
  expect(await stored(page, REMIND_FUTURE_SNOOZE_KEY)).toBeNull();
});

test("a picked date is bounded by tomorrow and 90 days: outside it the choice stays with a message and nothing is stored", async ({ page }) => {
  await firstOpen(page);
  await page.getByTestId("remind-future-snooze").click();
  await page.getByTestId("remind-pick-date").click();
  const input = page.getByTestId("remind-date");
  await expect(input).toHaveAttribute("min", day(1));
  await expect(input).toHaveAttribute("max", day(90));

  for (const outside of [day(0), day(-3), day(91)]) {
    await input.fill(outside);
    await page.getByTestId("remind-date-confirm").click();
    await expect(page.getByTestId("remind-date-error")).toBeVisible();
    await expect(page.getByTestId("remind-date-error")).toHaveText("Pick a day from tomorrow up to 90 days ahead.");
    await expect(futureNudge(page)).toBeVisible();
    expect(await stored(page, REMIND_FUTURE_SNOOZE_KEY)).toBeNull();
  }

  await input.fill(day(90));
  await expect(page.getByTestId("remind-date-error")).toBeHidden();
  await page.getByTestId("remind-date-confirm").click();
  await expect(futureNudge(page)).toHaveCount(0);
  expect(await stored(page, REMIND_FUTURE_SNOOZE_KEY)).toBe(day(90));
});

test("Escape from the snooze choice closes the future nudge as Not now", async ({ page }) => {
  await firstOpen(page);
  await page.getByTestId("remind-future-snooze").click();
  await expect(choice(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(futureNudge(page)).toHaveCount(0);
  expect(await stored(page, REMIND_FUTURE_KEY)).toBe(pinnedMonth(0));
  expect(await stored(page, REMIND_FUTURE_SNOOZE_KEY)).toBeNull();
});

test("the monthly-log nudge in the migration tally snoozes to next month, shows once when due, then the snooze is gone", async ({ page }) => {
  await openLog(page);
  await setStored(page, REMIND_MONTHLY_KEY, "");
  await migrateOne(page, "Alt eins");
  await expect(page.getByTestId("remind-monthly-later")).toHaveText("Not now");
  await page.getByTestId("remind-monthly-snooze").click();
  await expect(choice(page)).toBeVisible();
  await page.getByTestId("remind-next-month").click();
  await expect(page.getByTestId("migrate-review")).toHaveCount(0);
  expect(await stored(page, REMIND_MONTHLY_SNOOZE_KEY)).toBe("2026-12-01");

  await migrateOne(page, "Alt zwei");
  await expect(monthlyNudge(page)).toHaveCount(0);
  await page.locator("[data-action=migrate-close]").click();
  await expect(page.getByTestId("migrate-review")).toHaveCount(0);

  // The day comes (the stored day edited to today).
  await setStored(page, REMIND_MONTHLY_SNOOZE_KEY, day(0));
  await migrateOne(page, "Alt drei");
  await expect(monthlyNudge(page)).toBeVisible();
  expect(await stored(page, REMIND_MONTHLY_SNOOZE_KEY)).toBeNull();
  await page.getByTestId("remind-monthly-later").click();
  await expect(page.getByTestId("migrate-review")).toHaveCount(0);
  expect(await stored(page, REMIND_MONTHLY_KEY)).toBe(day(0));

  await migrateOne(page, "Alt vier");
  await expect(monthlyNudge(page)).toHaveCount(0);
});

test("the monthly-log nudge snoozes to a picked date, refuses one outside the bounds and Escape counts as Not now", async ({ page }) => {
  await openLog(page);
  await setStored(page, REMIND_MONTHLY_KEY, "");
  await migrateOne(page, "Alt fuenf");
  await page.getByTestId("remind-monthly-snooze").click();
  await page.getByTestId("remind-pick-date").click();
  await page.getByTestId("remind-date").fill(day(91));
  await page.getByTestId("remind-date-confirm").click();
  await expect(page.getByTestId("remind-date-error")).toBeVisible();
  expect(await stored(page, REMIND_MONTHLY_SNOOZE_KEY)).toBeNull();
  await page.getByTestId("remind-date").fill(day(3));
  await page.getByTestId("remind-date-confirm").click();
  await expect(page.getByTestId("migrate-review")).toHaveCount(0);
  expect(await stored(page, REMIND_MONTHLY_SNOOZE_KEY)).toBe(day(3));

  await setStored(page, REMIND_MONTHLY_SNOOZE_KEY, "");
  await setStored(page, REMIND_MONTHLY_KEY, "");
  await migrateOne(page, "Alt sechs");
  await page.getByTestId("remind-monthly-snooze").click();
  await expect(choice(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("migrate-review")).toHaveCount(0);
  expect(await stored(page, REMIND_MONTHLY_KEY)).toBe(day(0));
  expect(await stored(page, REMIND_MONTHLY_SNOOZE_KEY)).toBeNull();
});
