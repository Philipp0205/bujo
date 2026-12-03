import { expect, test, type Page } from "@playwright/test";
import { pinClock, pinnedDay, pinnedMonth, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();
const day = pinnedDay;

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
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

/** Every test starts from an empty log: all entries of the throwaway account go. The stored page numbers stay, so the page tests come last. */
test.afterEach(async ({ page }) => {
  const response = await page.request.get(`${app.baseUrl}/api/entries?from=${day(-40)}&to=${day(40)}`);
  for (const entry of (await response.json()).entries as Array<{ id: string }>) await page.request.delete(`${app.baseUrl}/api/entries/${entry.id}`);
});

type Entry = { id: string; date: string; type: string; title: string; onPaper: boolean };

/** One fake entry through the API with the page's session. Never a real list. */
async function seed(page: Page, data: { date: string; title: string; type?: string; migrations?: number }): Promise<string> {
  const response = await page.request.post(`${app.baseUrl}/api/entries`, { data: { type: "task", ...data } });
  expect(response.status()).toBe(201);
  return (await response.json()).entry.id as string;
}

/** The entry of a title as the API holds it now. */
async function entryOf(page: Page, title: string): Promise<Entry> {
  const response = await page.request.get(`${app.baseUrl}/api/entries?from=${day(-40)}&to=${day(40)}`);
  return ((await response.json()).entries as Entry[]).find((entry) => entry.title === title)!;
}

/** The notebook page numbers the server holds: [{ number, kind, ref, page }]. */
async function index(page: Page): Promise<Array<{ number: number; kind: string; ref: string }>> {
  return (await (await page.request.get(`${app.baseUrl}/api/index`)).json()).pages;
}

const button = (page: Page) => page.getByTestId("migrate-open");
const sheet = (page: Page) => page.getByTestId("migrate-review");
const rowOf = (page: Page, title: string) => sheet(page).getByTestId("migrate-row").filter({ hasText: title });
const written = (page: Page, title: string) => rowOf(page, title).getByTestId("migrate-written");
const pageField = (page: Page, title: string) => rowOf(page, title).getByTestId("migrate-page");
const result = (page: Page, title: string) => rowOf(page, title).getByTestId("migrate-result");

async function openLog(page: Page): Promise<void> {
  await page.goto(`${app.baseUrl}/`);
  await page.waitForFunction(() => !!document.querySelector(".paper-add"));
}

async function openSheet(page: Page): Promise<void> {
  await openLog(page);
  await button(page).click();
  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page).getByText("Turning the page")).toHaveCount(0);
}

test("one button in the header opens one list with an earlier open task, a task of today and a note, grouped by day", async ({ page }) => {
  await seed(page, { date: day(-3), title: "Alt offen" });
  await seed(page, { date: day(0), title: "Heute offen" });
  await seed(page, { date: day(0), title: "Heute Notiz", type: "note" });
  await openLog(page);
  await expect(page.locator(".paper-head").getByTestId("migrate-open")).toHaveText("Migrate 3");
  await expect(page.getByTestId("migrate-prompt")).toHaveCount(0);
  await expect(page.getByTestId("not-on-paper-open")).toHaveCount(0);
  await button(page).click();
  await expect(sheet(page).getByTestId("migrate-day")).toHaveCount(2);
  await expect(sheet(page).getByTestId("migrate-item")).toHaveText(["Alt offen", "Heute offen", "Heute Notiz"]);
  await expect(rowOf(page, "Alt offen").locator(".migrate-chip")).toHaveCount(5);
  await expect(rowOf(page, "Heute offen").locator(".migrate-chip")).toHaveCount(5);
  await expect(rowOf(page, "Heute Notiz").locator(".migrate-chip")).toHaveCount(0);
  await expect(rowOf(page, "Heute Notiz").getByTestId("not-on-paper-mark")).toHaveCount(1);
});

test("a task moved to the daily log and written down is moved first, then on paper, and the count drops", async ({ page }) => {
  const id = await seed(page, { date: day(-2), title: "Verschieben und aufschreiben" });
  await openSheet(page);
  await expect(button(page)).toHaveText("Migrate 1");
  await rowOf(page, "Verschieben und aufschreiben").getByTestId("migrate-daily").click();
  await expect(result(page, "Verschieben und aufschreiben")).toHaveText("To today");
  await written(page, "Verschieben und aufschreiben").click();
  await expect(written(page, "Verschieben und aufschreiben")).toHaveAttribute("aria-checked", "true");
  expect(await entryOf(page, "Verschieben und aufschreiben")).toMatchObject({ id, date: day(0), onPaper: true });
  await expect(button(page)).toHaveAttribute("data-count", "0");
});

test("the toggle set before the choice is applied after the move: the entry ends on its new day and on paper", async ({ page }) => {
  const id = await seed(page, { date: day(-2), title: "Erst aufschreiben" });
  await openSheet(page);
  await written(page, "Erst aufschreiben").click();
  await expect(result(page, "Erst aufschreiben")).toHaveText("Written down");
  await expect(rowOf(page, "Erst aufschreiben").locator(".migrate-chip")).toHaveCount(5);
  await rowOf(page, "Erst aufschreiben").getByTestId("migrate-daily").click();
  await expect(result(page, "Erst aufschreiben")).toHaveText("To today");
  await expect(rowOf(page, "Erst aufschreiben").locator(".migrate-chip")).toHaveCount(0);
  expect(await entryOf(page, "Erst aufschreiben")).toMatchObject({ id, date: day(0), onPaper: true });
  await page.keyboard.press("Escape");
  await expect(button(page)).toHaveAttribute("data-count", "0");
});

test("a row can be only written down: it stays where it is and folds to one line; a note leaves the count, an earlier open task stays in it", async ({ page }) => {
  await seed(page, { date: day(-1), title: "Nur aufschreiben" });
  await seed(page, { date: day(-1), title: "Nur Notiz", type: "note" });
  await openSheet(page);
  await expect(button(page)).toHaveText("Migrate 2");
  await written(page, "Nur Notiz").click();
  await expect(result(page, "Nur Notiz")).toHaveText("Written down");
  await expect(button(page)).toHaveText("Migrate 1");
  expect(await entryOf(page, "Nur Notiz")).toMatchObject({ date: day(-1), onPaper: true });
  await written(page, "Nur aufschreiben").click();
  await expect(result(page, "Nur aufschreiben")).toHaveText("Written down");
  expect(await entryOf(page, "Nur aufschreiben")).toMatchObject({ date: day(-1), type: "task", onPaper: true });
  await expect(page.getByTestId("migrate-sub")).toHaveText("All dealt with");
  // It is on paper now, but it is still an open task of an earlier day: it stays in the list until it is moved or dropped.
  await expect(rowOf(page, "Nur aufschreiben").locator(".migrate-chip")).toHaveCount(5);
  await expect(button(page)).toHaveText("Migrate 1");
});

test("a refused move leaves the row as it was and shows the failure toast", async ({ page }) => {
  await seed(page, { date: day(-2), title: "Wird abgelehnt" });
  await openSheet(page);
  await page.route("**/api/entries/*", (route) => (route.request().method() === "PATCH" ? route.fulfill({ status: 500, json: { error: "no" } }) : route.continue()));
  await rowOf(page, "Wird abgelehnt").getByTestId("migrate-daily").click();
  await expect(page.getByText("Could not do that. Try again.")).toBeVisible();
  await expect(rowOf(page, "Wird abgelehnt").getByTestId("migrate-result")).toHaveCount(0);
  await expect(rowOf(page, "Wird abgelehnt").locator(".migrate-chip")).toHaveCount(5);
  await expect(rowOf(page, "Wird abgelehnt").locator(".migrate-chip").first()).toBeEnabled();
});

test("Daily for all remaining decides every undecided task as Daily and leaves notes alone", async ({ page }) => {
  await seed(page, { date: day(-3), title: "Eins" });
  await seed(page, { date: day(-2), title: "Zwei" });
  await seed(page, { date: day(-2), title: "Notiz", type: "note" });
  await openSheet(page);
  await sheet(page).locator("[data-action=daily-all]").click();
  await expect(result(page, "Eins")).toHaveText("To today");
  await expect(result(page, "Zwei")).toHaveText("To today");
  await expect(result(page, "Notiz")).toHaveCount(0);
  await expect(sheet(page).locator("[data-action=daily-all]")).toBeDisabled();
  expect(await entryOf(page, "Eins")).toMatchObject({ date: day(0) });
  expect(await entryOf(page, "Notiz")).toMatchObject({ date: day(-2) });
});

test("Copy all copies the not-on-paper entries that are still unwritten, and not the ones written down", async ({ page }) => {
  await seed(page, { date: day(0), title: "Bleibt offen" });
  await seed(page, { date: day(0), title: "Schon geschrieben" });
  await openSheet(page);
  await written(page, "Schon geschrieben").click();
  await expect(result(page, "Schon geschrieben")).toHaveText("Written down");
  await sheet(page).getByTestId("copy-all").click();
  const copied = await page.evaluate(() => window.__copied);
  expect(copied).toHaveLength(1);
  expect(copied[0]).toContain("Bleibt offen");
  expect(copied[0]).not.toContain("Schon geschrieben");
  await expect(page.getByTestId("copied-toast")).toHaveText("Copied 1");
});

test("the Moved n times before lines stay on a task row, with the hint from the third time", async ({ page }) => {
  const id = await seed(page, { date: day(-12), title: "Oft verschoben" });
  for (let step = 1; step <= 3; step++) {
    const moved = await page.request.patch(`${app.baseUrl}/api/entries/${id}`, { data: { date: day(-12 + step * 3), trace: "migrated" } });
    expect(moved.status()).toBe(200);
  }
  await openSheet(page);
  await expect(rowOf(page, "Oft verschoben").getByTestId("migrate-moved")).toHaveText("Moved 3 times before");
  await expect(rowOf(page, "Oft verschoben").getByTestId("migrate-moved-hint")).toBeVisible();
  await rowOf(page, "Oft verschoben").getByTestId("migrate-drop").click();
  await expect(rowOf(page, "Oft verschoben").getByTestId("migrate-moved")).toHaveCount(0);
});

// The tests below store page numbers, which stay for the rest of the file, so they come last.

test("the page number of a migrated row is saved for its day and shows on that day afterwards", async ({ page }) => {
  await seed(page, { date: day(-2), title: "Mit Seitenzahl" });
  await openSheet(page);
  await expect(pageField(page, "Mit Seitenzahl")).toHaveCount(0);
  await rowOf(page, "Mit Seitenzahl").getByTestId("migrate-daily").click();
  await expect(pageField(page, "Mit Seitenzahl")).toBeVisible();
  await expect(pageField(page, "Mit Seitenzahl")).toHaveValue("");
  await expect(pageField(page, "Mit Seitenzahl")).toHaveAttribute("inputmode", "numeric");

  await pageField(page, "Mit Seitenzahl").fill("12");
  await pageField(page, "Mit Seitenzahl").blur();
  await expect.poll(async () => (await index(page)).filter((entry) => entry.kind === "day" && entry.ref === day(0)).map((entry) => entry.number)).toEqual([12]);
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.getByTestId("page-number")).toHaveText("12");
});

test("a bad page number is refused in the field and nothing is saved", async ({ page }) => {
  await seed(page, { date: day(-2), title: "Falsche Zahl" });
  await openSheet(page);
  await rowOf(page, "Falsche Zahl").getByTestId("migrate-monthly").click();
  await page.locator(`[data-testid=move-chooser] [data-dest="month:${pinnedMonth(0)}"]`).click();
  await expect(result(page, "Falsche Zahl")).toHaveText("Monthly");
  const before = (await index(page)).length;
  for (const bad of ["0", "00", "abc"]) {
    await pageField(page, "Falsche Zahl").fill(bad);
    await pageField(page, "Falsche Zahl").blur();
    await expect(pageField(page, "Falsche Zahl")).toHaveAttribute("aria-invalid", "true");
    await expect(rowOf(page, "Falsche Zahl").getByRole("alert")).toHaveText("Use a number from 1 to 9999.");
  }
  expect((await index(page)).length).toBe(before);
});

test("the page field starts from the known number of the day, and the end summary lists the distinct pages with a rescan that opens the scan flow", async ({ page }) => {
  await seed(page, { date: day(-2), title: "Auf heute" });
  await seed(page, { date: day(-2), title: "Im Monat" });
  await seed(page, { date: day(-4), title: "Vor Ort", type: "note" });
  await openSheet(page);
  await rowOf(page, "Auf heute").getByTestId("migrate-daily").click();
  // Today's number (12) was saved by an earlier test of this file.
  await expect(pageField(page, "Auf heute")).toHaveValue("12");

  await rowOf(page, "Im Monat").getByTestId("migrate-monthly").click();
  await page.locator(`[data-testid=move-chooser] [data-dest="month:${pinnedMonth(0)}"]`).click();
  await pageField(page, "Im Monat").fill("13");
  await pageField(page, "Im Monat").blur();
  await expect.poll(async () => (await index(page)).filter((entry) => entry.kind === "month").map((entry) => entry.number)).toContain(13);

  await written(page, "Vor Ort").click();
  await pageField(page, "Vor Ort").fill("12");
  await pageField(page, "Vor Ort").blur();
  await expect.poll(async () => (await index(page)).filter((entry) => entry.kind === "day" && entry.ref === day(-4)).map((entry) => entry.number)).toEqual([12]);

  await page.getByTestId("migrate-done").click();
  await expect(page.getByTestId("migrate-summary")).toBeVisible();
  await expect(page.getByTestId("migrate-daily-count")).toHaveText("1 to daily");
  await expect(page.getByTestId("migrate-monthly-count")).toHaveText("1 to monthly");
  await expect(page.getByTestId("migrate-written-count")).toHaveText("1 written down");
  await expect(page.getByTestId("migrate-pages")).toHaveText("Pages written: 12, 13");
  await expect(page.getByTestId("migrate-rescan")).toHaveText("Rescan these pages");
  await expect(page.getByTestId("scan-screen")).toHaveCount(0);

  await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("migrate-rescan").click()]);
  await expect(page.getByTestId("scan-screen")).toBeVisible();
  await expect(sheet(page)).toHaveCount(0);
});
