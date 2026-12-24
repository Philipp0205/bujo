import { expect, test, type Page } from "@playwright/test";
import { PINNED_NOW, pinClock, pinnedDay, pinnedLastDay, pinnedMonth, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";
import { mainBar } from "./scan-helpers.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  // The install banner and the what's new sheet would sit over the log, so both are out of the way before any page script runs.
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

/** A calendar day as YYYY-MM-DD in the local time zone, n days from today (the page uses the local day too). */
const day = pinnedDay;

/** The month n months from this one, as YYYY-MM. */
const month = pinnedMonth;

/** The last day of the month n months from this one: the date a month-task or future item carries. */
const lastDay = pinnedLastDay;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "December 2026" for the month n months from this one, as the screen writes it. */
function monthName(ahead: number): string {
  const [year, number] = month(ahead).split("-").map(Number);
  return `${MONTHS[number - 1]} ${year}`;
}

/** Every test starts from an empty log: all entries of the throwaway account go, from last month through the sixth month. */
test.afterEach(async ({ page }) => {
  const response = await page.request.get(`${app.baseUrl}/api/entries?from=${month(0)}-01&to=${lastDay(5)}`);
  for (const entry of (await response.json()).entries as Array<{ id: string }>) await page.request.delete(`${app.baseUrl}/api/entries/${entry.id}`);
  const near = await page.request.get(`${app.baseUrl}/api/entries?from=${day(-6)}&to=${day(7)}`);
  for (const entry of (await near.json()).entries as Array<{ id: string }>) await page.request.delete(`${app.baseUrl}/api/entries/${entry.id}`);
});

type Seed = { date: string; title: string; horizon?: string; type?: string };

/** Fake entries through the API with the page's session. Never a real list. */
async function seed(page: Page, entries: Seed[]): Promise<void> {
  for (const entry of entries) {
    const response = await page.request.post(`${app.baseUrl}/api/entries`, { data: { type: "task", ...entry } });
    expect(response.status()).toBe(201);
  }
}

const switcher = (page: Page) => page.getByTestId("view-switcher");
const tab = (page: Page, name: "future" | "month" | "daily") => page.getByTestId(`view-${name}`);
/** The sheet that scrolls the whole log page: #log, with the title, the switcher and the date row on it. */
const sheet = (page: Page) => page.locator("#log");
const row = (page: Page, title: string) => page.locator(".paper-row", { hasText: title });

/** Opens the log (or a link into it) and waits until its view switcher is there. */
async function openLog(page: Page, query = ""): Promise<void> {
  await page.goto(`${app.baseUrl}/journal${query}`);
  await expect(switcher(page)).toBeVisible();
}

/** The number of days in the month n months from this one. */
function daysIn(ahead: number): number {
  return Number(lastDay(ahead).slice(8, 10));
}

/** The label the calendar writes for the day of a month n months ahead: "1 M" (number, then the English weekday initial). */
function dayText(ahead: number, dayOfMonth: number): string {
  const [year, number] = month(ahead).split("-").map(Number);
  return `${dayOfMonth} ${["S", "M", "T", "W", "T", "F", "S"][new Date(year, number - 1, dayOfMonth).getDay()]}`;
}

test("the log opens on Daily, and the switcher shows Future, Month and Daily in a row above the date", async ({ page }) => {
  await openLog(page);

  await expect(page.getByRole("heading", { name: "Daily Log", level: 1 })).toBeVisible();
  await expect(switcher(page).getByRole("button")).toHaveText(["Future", "Month", "Daily", "Notebook", "Search"]);
  await expect(tab(page, "daily")).toHaveAttribute("aria-pressed", "true");
  await expect(tab(page, "month")).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("page-date")).toBeVisible();
  const above = (await switcher(page).boundingBox())!;
  const date = (await page.getByTestId("page-head").boundingBox())!;
  expect(above.y + above.height).toBeLessThanOrEqual(date.y + 1);
});

test("Month opens on a calendar page: every day of the month on a line like \"1 M\", empty days too, its own entries beside their day", async ({ page }) => {
  await seed(page, [
    { date: day(0), title: "Heute erledigen", horizon: "month-calendar" },
    { date: day(0), title: "Nur im Tag" },
    { date: lastDay(0), title: "Monatsaufgabe", horizon: "month-task" },
  ]);
  await openLog(page);
  await tab(page, "month").click();

  await expect(page.getByRole("heading", { name: "Monthly Log", level: 1 })).toBeVisible();
  await expect(page.getByTestId("month-heading")).toHaveText(monthName(0));
  const labels = page.getByTestId("month-day-label");
  await expect(labels).toHaveCount(daysIn(0));
  await expect(labels.first()).toHaveText(dayText(0, 1));
  await expect(labels.last()).toHaveText(dayText(0, daysIn(0)));
  const today = PINNED_NOW.getDate();
  const line = page.locator(`.cal-day[data-date="${day(0)}"]`);
  await expect(line.getByTestId("month-day-label")).toHaveText(dayText(0, today));
  await expect(line.locator(".paper-row", { hasText: "Heute erledigen" })).toHaveAttribute("data-horizon", "month-calendar");
  await expect(row(page, "Heute erledigen")).toHaveCount(1);
  // A daily-log entry of the same day is not on the calendar.
  await expect(row(page, "Nur im Tag")).toHaveCount(0);
  await expect(page.locator(".cal-day[data-date$='-01'] .paper-row")).toHaveCount(today === 1 ? 1 : 0);
  await expect(row(page, "Monatsaufgabe")).toHaveCount(0);
  await expect(page.getByTestId("month-tasks")).toHaveCount(0);
  await expect(page.locator("[data-action=add-entry]")).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get("view")).toBe("month");
  expect(new URL(page.url()).searchParams.get("month")).toBeNull();
  await expect(row(page, "Heute erledigen").getByTestId("toggle-done")).toHaveCount(0);

  // Daily lists only the daily log: the calendar entry is not copied there.
  await tab(page, "daily").click();
  await expect(row(page, "Nur im Tag")).toHaveCount(1);
  await expect(row(page, "Heute erledigen")).toHaveCount(0);
  await expect(row(page, "Monatsaufgabe")).toHaveCount(0);
});

test("the month tasks are their own page: a turn goes from the calendar to the tasks and on to the next month", async ({ page }) => {
  await seed(page, [{ date: lastDay(0), title: "Monatsaufgabe", horizon: "month-task" }]);
  await openLog(page, "?view=month");

  await page.getByTestId("month-next").click();
  await expect(page.getByTestId("month-heading")).toHaveText(monthName(0));
  const tasks = page.getByTestId("month-tasks");
  await expect(tasks.locator(".paper-row", { hasText: "Monatsaufgabe" })).toHaveAttribute("data-horizon", "month-task");
  await expect(page.getByTestId("month-day-label")).toHaveCount(0);
  await expect(row(page, "Monatsaufgabe").getByTestId("toggle-done")).toHaveCount(0);
  await expect(page.locator("[data-action=add-entry]")).toHaveCount(0);

  await page.getByTestId("month-next").click();
  await expect(page.getByTestId("month-heading")).toHaveText(monthName(1));
  await expect(page.getByTestId("month-day-label")).toHaveCount(daysIn(1));
  await expect(tasks).toHaveCount(0);

  await page.getByTestId("month-prev").click();
  await expect(tasks).toHaveCount(1);
  await expect(page.getByTestId("month-heading")).toHaveText(monthName(0));
});

test("Month: the arrows walk the twelve pages and stop at both ends, and This month goes back to its calendar", async ({ page }) => {
  await openLog(page, "?view=month");

  await expect(page.getByTestId("month-prev")).toBeDisabled();
  await expect(page.getByTestId("month-jump")).toHaveCount(0);
  await page.getByTestId("month-next").click();
  await expect(page.getByTestId("month-jump")).toBeVisible();
  await page.getByTestId("month-next").click();
  await expect(page.getByTestId("month-heading")).toHaveText(monthName(1));
  expect(new URL(page.url()).searchParams.get("month")).toBe(month(1));
  for (let step = 0; step < 8; step += 1) await page.getByTestId("month-next").click();
  await expect(page.getByTestId("month-heading")).toHaveText(monthName(5));
  await expect(page.getByTestId("month-day-label")).toHaveCount(daysIn(5));
  await page.getByTestId("month-next").click();
  await expect(page.getByTestId("month-tasks")).toBeVisible();
  await expect(page.getByTestId("month-next")).toBeDisabled();

  await page.getByTestId("month-jump").click();
  await expect(page.getByTestId("month-heading")).toHaveText(monthName(0));
  await expect(page.getByTestId("month-day-label")).toHaveCount(daysIn(0));
  await expect(page.getByTestId("month-jump")).toHaveCount(0);
});

test("Future shows three English month headings to a page, empty upcoming ones too, and the next three on the second page", async ({ page }) => {
  await seed(page, [
    { date: lastDay(2), title: "Urlaub planen", horizon: "future" },
    { date: lastDay(0), title: "Diesen Monat", horizon: "month-task" },
    { date: lastDay(4), title: "Fernziel", horizon: "future" },
  ]);
  await openLog(page);
  await tab(page, "future").click();

  await expect(page.getByRole("heading", { name: "Future Log", level: 1 })).toBeVisible();
  const labels = page.getByTestId("future-bucket-label");
  await expect(labels).toHaveText([0, 1, 2].map(monthName));
  await expect(page.getByTestId("future-bucket").nth(2).locator(".paper-row", { hasText: "Urlaub planen" })).toHaveCount(1);
  await expect(page.getByTestId("future-bucket").nth(0).locator(".paper-row", { hasText: "Diesen Monat" })).toHaveCount(1);
  await expect(page.getByTestId("future-bucket").nth(1).locator(".paper-row")).toHaveCount(0);
  await expect(row(page, "Fernziel")).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get("view")).toBe("future");
  await expect(row(page, "Urlaub planen").getByTestId("toggle-done")).toHaveCount(0);
  await expect(page.getByTestId("future-prev")).toBeDisabled();

  await page.getByTestId("future-next").click();
  await expect(labels).toHaveText([3, 4, 5].map(monthName));
  await expect(page.getByTestId("future-bucket").nth(1).locator(".paper-row", { hasText: "Fernziel" })).toHaveCount(1);
  await expect(row(page, "Urlaub planen")).toHaveCount(0);
  await expect(page.getByTestId("future-next")).toBeDisabled();

  await page.getByTestId("future-prev").click();
  await expect(labels).toHaveText([0, 1, 2].map(monthName));
});

test("a thin rule parts one month of the Future Log from the next, and none sits above the first", async ({ page }) => {
  await openLog(page, "?view=future");
  const rule = (index: number) => page.getByTestId("future-bucket").nth(index).evaluate((node) => getComputedStyle(node, "::before").content);
  expect(await rule(0)).toBe("none");
  expect(await rule(1)).toBe('""');
  expect(await rule(2)).toBe('""');
});

test("a long month scrolls as one sheet: the title, the switcher and the month row go up with the rows, and the last row sits above the tab bar", async ({ page }) => {
  const entries: Seed[] = Array.from({ length: 24 }, (_, i) => ({ date: lastDay(0), title: `Monatsaufgabe ${i + 1}`, horizon: "month-task" }));
  await seed(page, entries);
  await openLog(page, "?view=month");
  await page.getByTestId("month-next").click();
  await expect(page.getByTestId("month-heading")).toBeInViewport();

  await sheet(page).evaluate((node) => { node.scrollTop = node.scrollHeight; });
  const bar = (await mainBar(page).boundingBox())!;
  const last = (await row(page, "Monatsaufgabe 24").boundingBox())!;
  expect(last.y + last.height).toBeLessThanOrEqual(bar.y);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  for (const id of ["view-switcher", "page-head"]) {
    const box = (await page.getByTestId(id).boundingBox())!;
    expect(box.y + box.height, id).toBeLessThanOrEqual(0);
  }
  expect((await page.locator(".paper-head h1").boundingBox())!.y).toBeLessThan(0);

  await sheet(page).evaluate((node) => { node.scrollTop = 0; });
  await expect(switcher(page)).toBeInViewport();
  await expect(page.getByTestId("month-heading")).toBeInViewport();
});

test("a long calendar page ends above the tab bar, with the last day of the month on its own line", async ({ page }) => {
  const entries: Seed[] = Array.from({ length: 6 }, (_, i) => ({ date: lastDay(0), title: `Termin ${i + 1}`, horizon: "month-calendar" }));
  await seed(page, entries);
  await openLog(page, "?view=month");

  await sheet(page).evaluate((node) => { node.scrollTop = node.scrollHeight; });
  const bar = (await mainBar(page).boundingBox())!;
  const last = (await page.locator(".cal-day").last().boundingBox())!;
  expect(last.y + last.height).toBeLessThanOrEqual(bar.y);
  await expect(page.getByTestId("month-day-label").last()).toHaveText(dayText(0, daysIn(0)));
});

test("a long Future Log ends above the tab bar too", async ({ page }) => {
  const entries: Seed[] = Array.from({ length: 10 }, (_, i) => ({ date: lastDay(5), title: `Spaeter ${i + 1}`, horizon: "future" }));
  await seed(page, entries);
  await openLog(page, "?view=future");
  await page.getByTestId("future-next").click();
  await expect(row(page, "Spaeter 10")).toBeVisible();

  await sheet(page).evaluate((node) => { node.scrollTop = node.scrollHeight; });
  const bar = (await mainBar(page).boundingBox())!;
  const last = (await row(page, "Spaeter 10").boundingBox())!;
  expect(last.y + last.height).toBeLessThanOrEqual(bar.y);
});

test("the sticky note leaves out a month-task that is not on paper: it is written on the monthly or future page, not copied from the note", async ({ page }) => {
  await seed(page, [{ date: lastDay(1), title: "Spaeter aufschreiben", horizon: "future" }]);
  await page.goto(app.baseUrl);

  await expect(page.getByTestId("sticky-note")).toBeVisible();
  await expect(page.getByTestId("sticky-title")).toHaveText("to write down");
  await expect(page.getByTestId("sticky-line")).toHaveCount(0);
});


test("the switcher, a ?view=month link and the Back layers: a link opens that view and keeps the other parameters", async ({ page }) => {
  await openLog(page, `?view=month&month=${month(2)}`);
  await expect(page.getByTestId("month-heading")).toHaveText(monthName(2));
  await expect(tab(page, "month")).toHaveAttribute("aria-pressed", "true");

  await tab(page, "daily").click();
  await expect(page.getByTestId("page-date")).toBeVisible();
  // The address follows once the day's own read has landed.
  await expect.poll(() => new URL(page.url()).searchParams.get("view")).toBeNull();
  expect(new URL(page.url()).searchParams.get("month")).toBeNull();
});
