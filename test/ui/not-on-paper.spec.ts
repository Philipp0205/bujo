import { expect, test, type Page } from "@playwright/test";
import { pinClock, pinnedDay, useBujo, pinnedMonth } from "./harness.ts";

const app = useBujo();

declare global {
  interface Window {
    __copied: string[];
  }
}

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => {
    sessionStorage.setItem("ak-install-prompt-dismissed", "1");
    // An in-page clipboard: no permissions needed, and the test can read what was written.
    window.__copied = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: (text: string) => (window.__copied.push(text), Promise.resolve()), readText: () => Promise.resolve("") },
    });
  });
});

/** Every entry this spec made in its own throwaway database, so each test starts from an empty log. */
const made: string[] = [];

test.afterEach(async ({ page }) => {
  for (const id of made.splice(0)) await page.request.delete(`${app.baseUrl}/api/entries/${id}`);
});

/** A calendar day as YYYY-MM-DD in the local time zone, n days from today (the page uses the local day too). */
const day = pinnedDay;

/** The German weekday and dd.mm. of a day, as the copied header writes it. */
function header(iso: string): string {
  const [year, month, dayOfMonth] = iso.split("-").map(Number);
  const names = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
  return `${names[new Date(Date.UTC(year, month - 1, dayOfMonth)).getUTCDay()]} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
}

type Seed = { date: string; type: string; title: string; tags?: string[]; time?: string };

/** Fake entries through the API with the page's session. Never a real list. A written one is also marked as on paper. */
async function seed(page: Page, entries: Seed[], written: string[] = []): Promise<Record<string, string>> {
  const ids: Record<string, string> = {};
  for (const entry of entries) {
    const response = await page.request.post(`${app.baseUrl}/api/entries`, { data: entry });
    expect(response.status()).toBe(201);
    ids[entry.title] = (await response.json()).entry.id;
    made.push(ids[entry.title]);
    if (written.includes(entry.title)) expect((await page.request.post(`${app.baseUrl}/api/entries/${ids[entry.title]}/written`)).status()).toBe(200);
  }
  return ids;
}

const row = (page: Page, title: string) => page.locator(".paper-row", { hasText: title });
const mark = (page: Page, title: string) => row(page, title).getByTestId("not-on-paper-mark");
const open = (page: Page) => page.getByTestId("migrate-open");
const sheet = (page: Page) => page.getByTestId("migrate-review");
const listed = (page: Page) => sheet(page).getByTestId("migrate-row");
const written = (page: Page, title: string) => listed(page).filter({ hasText: title }).getByTestId("migrate-written");

const FAKE: Seed[] = [
  { date: day(0), type: "task", title: "Brot kaufen", tags: ["haushalt"], time: "09:00" },
  { date: day(0), type: "event", title: "Zahnarzt" },
  { date: day(0), type: "task", title: "Schon notiert" },
  { date: day(-10), type: "task", title: "Letzte Woche" },
  { date: day(-15), type: "task", title: "Alte Aufgabe" },
  { date: day(2), type: "note", title: "Gedanke" },
];

test("a row that is not on paper wears the mark; a row that is does not", async ({ page }) => {
  await seed(page, FAKE, ["Schon notiert"]);
  await page.goto(app.baseUrl);
  await expect(row(page, "Brot kaufen")).toHaveAttribute("data-on-paper", "false");
  await expect(mark(page, "Brot kaufen")).toHaveCount(1);
  await expect(mark(page, "Zahnarzt")).toHaveCount(1);
  await expect(row(page, "Schon notiert")).toHaveAttribute("data-on-paper", "true");
  await expect(mark(page, "Schon notiert")).toHaveCount(0);
  await expect(mark(page, "Brot kaufen")).toHaveAttribute("aria-label", "Not on paper yet");
});

test("the header button shows the count, reaching past the log window, and stays at zero", async ({ page }) => {
  await seed(page, [{ date: day(-10), type: "event", title: "Letzte Woche" }]);
  await page.goto(app.baseUrl);
  await expect(open(page)).toHaveText("Migrate 1");
  await expect(row(page, "Letzte Woche")).toHaveCount(0);

  await open(page).click();
  await written(page, "Letzte Woche").click();
  await expect(listed(page).getByTestId("migrate-result")).toHaveText("Written down");
  await expect(page.getByTestId("migrate-sub")).toHaveText("All dealt with");
  await expect(sheet(page).getByTestId("copy-all")).toBeDisabled();
  await expect(open(page)).toHaveText("Migrate");
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toHaveCount(0);
  await expect(open(page)).toHaveAttribute("data-count", "0");
});

const rescan = (page: Page) => sheet(page).getByTestId("migrate-rescan");

/** Opens the list with one entry, writes it down and ends the review, so the summary shows by the person's hand. */
async function writeLast(page: Page) {
  await seed(page, [{ date: day(0), type: "task", title: "Einzige" }]);
  await page.goto(app.baseUrl);
  await open(page).click();
  await written(page, "Einzige").click();
  await expect(listed(page).getByTestId("migrate-result")).toHaveText("Written down");
  await page.getByTestId("migrate-done").click();
  await expect(page.getByTestId("migrate-summary")).toBeVisible();
}

test("writing down the last entry and tapping Done offers a scan and does not start one", async ({ page }) => {
  await writeLast(page);
  await expect(page.getByTestId("migrate-written-count")).toHaveText("1 written down");
  await expect(rescan(page)).toHaveText("Scan the pages again");
  await expect(page.getByTestId("scan-screen")).toHaveCount(0);
});

test("the scan offer closes the sheet and opens the scan screen", async ({ page }) => {
  await writeLast(page);
  await Promise.all([page.waitForEvent("filechooser"), rescan(page).click()]);
  await expect(page.getByTestId("scan-screen")).toBeVisible();
  await expect(sheet(page)).toHaveCount(0);
});

test("Close ends the summary without a scan", async ({ page }) => {
  await writeLast(page);
  await sheet(page).locator("[data-action=migrate-close]").click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.getByTestId("scan-screen")).toHaveCount(0);
  await expect(page.locator("#log")).toBeVisible();
  await expect(open(page)).toHaveAttribute("data-count", "0");
});

test("writing down one of several entries shows no summary and no scan offer until Done", async ({ page }) => {
  await seed(page, [{ date: day(0), type: "task", title: "Eins" }, { date: day(0), type: "task", title: "Zwei" }]);
  await page.goto(app.baseUrl);
  await open(page).click();
  await written(page, "Eins").click();
  await expect(listed(page).filter({ hasText: "Eins" }).getByTestId("migrate-result")).toHaveText("Written down");
  await expect(listed(page)).toHaveCount(2);
  await expect(page.getByTestId("migrate-summary")).toHaveCount(0);
  await expect(rescan(page)).toHaveCount(0);
});

test("an entry older than 14 days is not counted or listed; 14 days back still is", async ({ page }) => {
  await seed(page, [
    { date: day(-15), type: "task", title: "Zu alt" },
    { date: day(-14), type: "task", title: "Gerade noch" },
  ]);
  await page.goto(app.baseUrl);
  await expect(open(page)).toHaveText("Migrate 2");
  await open(page).click();
  await expect(listed(page).locator(".paper-title")).toHaveText(["Zu alt", "Gerade noch"]);
  await expect(listed(page).filter({ hasText: "Zu alt" }).getByTestId("not-on-paper-mark")).toHaveCount(0);
  await expect(listed(page).filter({ hasText: "Gerade noch" }).getByTestId("not-on-paper-mark")).toHaveCount(1);
});

test("with only entries older than 14 days that are not open tasks the button has no count", async ({ page }) => {
  await seed(page, [{ date: day(-30), type: "note", title: "Uralt" }]);
  await page.goto(app.baseUrl);
  await expect(page.locator("#log")).toBeVisible();
  await expect(open(page)).toHaveText("Migrate");
  await expect(open(page)).toHaveAttribute("data-count", "0");
});

test("the row mark follows the same window: old and unwritten shows no mark, recent does", async ({ page }) => {
  await page.goto(app.baseUrl);
  await expect(page.locator("#log")).toBeVisible();
  const marks = await page.evaluate(([today, old, edge, future]) => {
    const L = (window as any).BujoLog;
    const actions = { open() {}, add() {}, select: { on: () => false, ticked: () => false, toggle() {} } };
    const entry = (date: string, id: string) => ({ id, date, type: "task", title: id, tags: [], time: null, onPaper: false, sync: "synced", position: 0, createdAt: 0, indent: 0 });
    const entries = [entry(old, "old"), entry(edge, "edge"), entry(today, "today"), entry(future, "future")];
    const host = document.createElement("div");
    // One page per day: each day is drawn on its own, like the log does.
    entries.forEach((item) => host.appendChild(L.view.dayPage(item.date, entries, actions, today)));
    return Array.from(host.querySelectorAll(".paper-row")).map((rowNode) => [rowNode.getAttribute("data-id"), rowNode.querySelectorAll('[data-testid="not-on-paper-mark"]').length]);
  }, [day(0), day(-15), day(-14), day(5)]);
  expect(marks).toEqual([["old", 0], ["edge", 1], ["today", 1], ["future", 1]]);
});

test("the list groups entries by day, oldest day first, with each entry's pills; an open task older than 14 days is in it without the mark", async ({ page }) => {
  await seed(page, FAKE, ["Schon notiert"]);
  await page.goto(app.baseUrl);
  await open(page).click();
  await expect(sheet(page)).toBeVisible();
  await expect(page.getByTestId("migrate-sub")).toHaveText("5 left");
  await expect(sheet(page).getByTestId("migrate-day")).toHaveCount(4);
  await expect(listed(page).locator(".paper-title")).toHaveText(["Alte Aufgabe", "Letzte Woche", "Brot kaufen", "Zahnarzt", "Gedanke"]);
  await expect(listed(page).filter({ hasText: "Brot kaufen" }).locator(".pill")).toHaveText(["haushalt", "09:00"]);
  await expect(listed(page).filter({ hasText: "Alte Aufgabe" }).getByTestId("not-on-paper-mark")).toHaveCount(0);
  await expect(sheet(page)).not.toContainText("Schon notiert");
});

test("Copy all copies the entries that are not on paper as paper lines grouped by day", async ({ page }) => {
  await seed(page, FAKE, ["Schon notiert"]);
  await page.goto(app.baseUrl);
  await open(page).click();
  await expect(listed(page)).toHaveCount(5);
  await sheet(page).getByTestId("copy-all").click();
  const text = [
    header(day(-10)), "\u2022 Letzte Woche", "",
    header(day(0)), "\u2022 Brot kaufen #haushalt 09:00", "\u25cb Zahnarzt", "",
    header(day(2)), "\u2013 Gedanke",
  ].join("\n");
  expect(await page.evaluate(() => window.__copied)).toEqual([text]);
  await expect(page.getByTestId("copied-toast")).toHaveText("Copied 4");
  await expect(listed(page)).toHaveCount(5);
});

test("Written down folds the row to one line, takes the mark from its row and one from the count", async ({ page }) => {
  await seed(page, FAKE, ["Schon notiert"]);
  await page.goto(app.baseUrl);
  await expect(open(page)).toHaveText("Migrate 5");
  await open(page).click();
  await written(page, "Brot kaufen").click();
  await expect(listed(page).filter({ hasText: "Brot kaufen" }).getByTestId("migrate-result")).toHaveText("Written down");
  await expect(listed(page)).toHaveCount(5);
  await expect(open(page)).toHaveText("Migrate 4");
  await expect(mark(page, "Brot kaufen")).toHaveCount(0);
  await expect(row(page, "Brot kaufen")).toHaveAttribute("data-on-paper", "true");
  await expect(mark(page, "Zahnarzt")).toHaveCount(1);
  await expect(written(page, "Brot kaufen")).toBeDisabled();
});

test("an edit in the app puts a written entry back on the list", async ({ page }) => {
  const ids = await seed(page, FAKE, ["Schon notiert"]);
  await page.goto(app.baseUrl);
  await expect(mark(page, "Schon notiert")).toHaveCount(0);
  await page.waitForTimeout(20);
  expect((await page.request.patch(`${app.baseUrl}/api/entries/${ids["Schon notiert"]}`, { data: { time: "17:30" } })).status()).toBe(200);
  await page.reload();
  await expect(mark(page, "Schon notiert")).toHaveCount(1);
  await expect(open(page)).toHaveText("Migrate 6");
});

test("with everything on paper the header button has no count and no row has a mark", async ({ page }) => {
  await seed(page, [{ date: day(0), type: "task", title: "Schon notiert" }], ["Schon notiert"]);
  await page.goto(app.baseUrl);
  await expect(row(page, "Schon notiert")).toBeVisible();
  await expect(mark(page, "Schon notiert")).toHaveCount(0);
  await expect(open(page)).toHaveText("Migrate");
  await open(page).click();
  await expect(page.getByTestId("migrate-empty")).toBeVisible();
});

test("Back closes the list and stays in the app", async ({ page }) => {
  await seed(page, FAKE);
  await page.goto(app.baseUrl);
  await open(page).click();
  await expect(sheet(page)).toBeVisible();
  await page.goBack();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.locator("#log")).toBeVisible();
});

const MIXED: Seed[] = [
  { date: day(-3), type: "task", title: "Vorgestern offen" },
  { date: day(-3), type: "note", title: "Notiz alt" },
  { date: day(-3), type: "done", title: "Erledigt alt" },
  { date: day(0), type: "task", title: "Heute offen" },
  { date: day(2), type: "task", title: "Bald offen" },
];

test("every row has the Written down toggle; only tasks have the destination choices; there is no separate decide line or dock button", async ({ page }) => {
  await seed(page, MIXED);
  await page.goto(app.baseUrl);
  await open(page).click();
  await expect(listed(page)).toHaveCount(4);
  for (const title of ["Vorgestern offen", "Notiz alt", "Heute offen", "Bald offen"]) await expect(written(page, title)).toBeVisible();
  for (const title of ["Vorgestern offen", "Heute offen", "Bald offen"]) await expect(listed(page).filter({ hasText: title }).locator(".migrate-chip")).toHaveCount(5);
  await expect(listed(page).filter({ hasText: "Notiz alt" }).locator(".migrate-chip")).toHaveCount(0);
  await expect(sheet(page).getByTestId("not-on-paper-review")).toHaveCount(0);
  await expect(sheet(page).getByTestId("copy-all")).toBeEnabled();
  await expect(sheet(page)).not.toContainText("Erledigt alt");
});

test("an earlier open task that is also not on paper is one row, with the page mark", async ({ page }) => {
  await seed(page, [{ date: day(0), type: "task", title: "Heute offen" }, { date: day(-3), type: "task", title: "Vorgestern offen" }]);
  await page.goto(app.baseUrl);
  await expect(open(page)).toHaveText("Migrate 2");
  await open(page).click();
  await expect(listed(page)).toHaveCount(2);
  await expect(listed(page).filter({ hasText: "Vorgestern offen" })).toHaveCount(1);
  await expect(listed(page).filter({ hasText: "Vorgestern offen" }).getByTestId("not-on-paper-mark")).toHaveCount(1);
});

test("a done entry is not counted, listed or marked; the same task is", async ({ page }) => {
  await seed(page, [
    { date: day(0), type: "done", title: "Schon erledigt" },
    { date: day(0), type: "task", title: "Noch offen" },
  ]);
  await page.goto(app.baseUrl);
  await expect(open(page)).toHaveText("Migrate 1");
  await expect(row(page, "Schon erledigt")).toBeVisible();
  await expect(mark(page, "Schon erledigt")).toHaveCount(0);
  await expect(mark(page, "Noch offen")).toHaveCount(1);
  await open(page).click();
  await expect(listed(page).locator(".paper-title")).toHaveText(["Noch offen"]);
  await expect(sheet(page)).not.toContainText("Schon erledigt");
});
