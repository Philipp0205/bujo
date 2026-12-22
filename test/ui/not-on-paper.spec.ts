import { expect, test, type Page } from "@playwright/test";
import { pinClock, pinnedDay, useBujo } from "./harness.ts";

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
const sheet = (page: Page) => page.getByTestId("inbox-page");
const inboxTab = (page: Page) => page.getByRole("link", { name: "Inbox" });
const listed = (page: Page) => sheet(page).getByTestId("inbox-row");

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
  await page.goto(`${app.baseUrl}/journal`);
  await expect(row(page, "Brot kaufen")).toHaveAttribute("data-on-paper", "false");
  await expect(mark(page, "Brot kaufen")).toHaveCount(1);
  await expect(mark(page, "Zahnarzt")).toHaveCount(1);
  await expect(row(page, "Schon notiert")).toHaveAttribute("data-on-paper", "true");
  await expect(mark(page, "Schon notiert")).toHaveCount(0);
  await expect(mark(page, "Brot kaufen")).toHaveAttribute("aria-label", "Not on paper yet");
});

test("an entry older than 14 days is not listed in the Inbox; 14 days back still is", async ({ page }) => {
  await seed(page, [
    { date: day(-15), type: "task", title: "Zu alt" },
    { date: day(-14), type: "task", title: "Gerade noch" },
  ]);
  await page.goto(`${app.baseUrl}/?view=inbox`);
  await expect(listed(page).locator(".paper-title")).toHaveText(["Gerade noch"]);
  await expect(sheet(page)).not.toContainText("Zu alt");
});

test("the row mark follows the same window: old and unwritten shows no mark, recent does", async ({ page }) => {
  await page.goto(`${app.baseUrl}/journal`);
  await expect(page.locator("#log")).toBeVisible();
  const marks = await page.evaluate(([today, old, edge, future]) => {
    const L = (window as any).BujoLog;
    const actions = { openNote() {}, openSync() {}, rescan() {} };
    const entry = (date: string, id: string) => ({ id, date, type: "task", title: id, tags: [], time: null, onPaper: false, sync: "synced", position: 0, createdAt: 0, indent: 0 });
    const entries = [entry(old, "old"), entry(edge, "edge"), entry(today, "today"), entry(future, "future")];
    const host = document.createElement("div");
    // One page per day: each day is drawn on its own, like the log does.
    entries.forEach((item) => host.appendChild(L.view.dayPage(item.date, entries, actions, today)));
    return Array.from(host.querySelectorAll(".paper-row")).map((rowNode) => [rowNode.getAttribute("data-id"), rowNode.querySelectorAll('[data-testid="not-on-paper-mark"]').length]);
  }, [day(0), day(-15), day(-14), day(5)]);
  expect(marks).toEqual([["old", 0], ["edge", 1], ["today", 1], ["future", 1]]);
});

test("the list groups entries by day, oldest day first, with each entry's pills", async ({ page }) => {
  await seed(page, FAKE, ["Schon notiert"]);
  await page.goto(`${app.baseUrl}/?view=inbox`);
  await expect(sheet(page)).toBeVisible();
  await expect(page.getByTestId("inbox-sub")).toHaveText("4 entries to write down");
  await expect(sheet(page).getByTestId("inbox-day")).toHaveCount(3);
  await expect(listed(page).locator(".paper-title")).toHaveText(["Letzte Woche", "Brot kaufen", "Zahnarzt", "Gedanke"]);
  await expect(listed(page).filter({ hasText: "Brot kaufen" }).locator(".pill")).toHaveText(["haushalt", "09:00"]);
  await expect(sheet(page)).not.toContainText("Schon notiert");
  await expect(sheet(page)).not.toContainText("Alte Aufgabe");
});

test("Copy all copies the listed entries as paper lines grouped by day", async ({ page }) => {
  await seed(page, FAKE, ["Schon notiert"]);
  await page.goto(`${app.baseUrl}/?view=inbox`);
  await expect(listed(page)).toHaveCount(4);
  await sheet(page).getByTestId("copy-all").click();
  const text = [
    header(day(-10)), "\u2022 Letzte Woche", "",
    header(day(0)), "\u2022 Brot kaufen #haushalt 09:00", "\u25cb Zahnarzt", "",
    header(day(2)), "\u2013 Gedanke",
  ].join("\n");
  expect(await page.evaluate(() => window.__copied)).toEqual([text]);
  await expect(page.getByTestId("copied-toast")).toHaveText("Copied 4");
  await expect(listed(page)).toHaveCount(4);
});

test("Written down removes the entry from the list and the mark from its row", async ({ page }) => {
  await seed(page, FAKE, ["Schon notiert"]);
  await page.goto(`${app.baseUrl}/?view=inbox`);
  await expect(listed(page)).toHaveCount(4);
  await listed(page).filter({ hasText: "Brot kaufen" }).getByRole("button", { name: "Written down" }).click();
  await expect(listed(page)).toHaveCount(3);
  await expect(sheet(page)).not.toContainText("Brot kaufen");
  await page.getByRole("navigation", { name: "Main" }).locator("[data-tab=journal]").click();
  await expect(mark(page, "Brot kaufen")).toHaveCount(0);
  await expect(row(page, "Brot kaufen")).toHaveAttribute("data-on-paper", "true");
  await expect(mark(page, "Zahnarzt")).toHaveCount(1);
});

test("an edit through the API puts a written entry back on the list", async ({ page }) => {
  const ids = await seed(page, FAKE, ["Schon notiert"]);
  await page.goto(`${app.baseUrl}/journal`);
  await expect(mark(page, "Schon notiert")).toHaveCount(0);
  await page.waitForTimeout(20);
  expect((await page.request.patch(`${app.baseUrl}/api/entries/${ids["Schon notiert"]}`, { data: { time: "17:30" } })).status()).toBe(200);
  await page.reload();
  await expect(mark(page, "Schon notiert")).toHaveCount(1);
  await inboxTab(page).click();
  await expect(listed(page)).toHaveCount(5);
});

test("with everything on paper the Inbox is empty and no row has a mark", async ({ page }) => {
  await seed(page, [{ date: day(0), type: "task", title: "Schon notiert" }], ["Schon notiert"]);
  await page.goto(`${app.baseUrl}/journal`);
  await expect(row(page, "Schon notiert")).toBeVisible();
  await expect(mark(page, "Schon notiert")).toHaveCount(0);
  await inboxTab(page).click();
  await expect(listed(page)).toHaveCount(0);
});

test("a done entry is not listed or marked; the same task is", async ({ page }) => {
  await seed(page, [
    { date: day(0), type: "done", title: "Schon erledigt" },
    { date: day(0), type: "task", title: "Noch offen" },
  ]);
  await page.goto(`${app.baseUrl}/journal`);
  await expect(row(page, "Schon erledigt")).toBeVisible();
  await expect(mark(page, "Schon erledigt")).toHaveCount(0);
  await expect(mark(page, "Noch offen")).toHaveCount(1);
  await inboxTab(page).click();
  await expect(listed(page).locator(".paper-title")).toHaveText(["Noch offen"]);
  await expect(sheet(page)).not.toContainText("Schon erledigt");
});
