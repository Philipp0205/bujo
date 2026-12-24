import { expect, test, type Page } from "@playwright/test";
import { line } from "../fake-ocr.ts";
import { gotoIndex, pinClock, pinnedDay, pinnedMonth, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

// The seeded pages only grow, so the specs of this file run in order.
test.describe.configure({ mode: "serial" });

// A 1x1 PNG for the fake OCR. Never a real page photo.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

// The pinned today is Sunday 15 November 2026.
const FRI = pinnedDay(-2);
const SAT = pinnedDay(-1);
const TODAY = pinnedDay(0);
const MON = pinnedDay(1);
const THIS_MONTH = pinnedMonth(0);
const NEXT_MONTH = pinnedMonth(1);
let seeded = false;

type Apply = Record<string, unknown>;

/** Scans a fake page with these titles (the OCR reads them as bullets) and applies it with the given body. Fake data only. */
async function scanAndApply(page: Page, titles: string[], body: Apply, firstLine?: string): Promise<void> {
  app.ocr.setPage(null);
  app.ocr.setLines([...(firstLine ? [line("none", firstLine)] : []), ...titles.map((title) => line("•", title))]);
  const scanned = await page.request.post(`${app.baseUrl}/api/log/scan`, { data: PNG, headers: { "content-type": "image/png" } });
  const draft = (await scanned.json()).draft as { id: string; items: Array<{ id: string; title: string }> };
  const items = draft.items.map((item, at) => ({ id: item.id, type: "task", title: item.title, ...(body.itemMonths ? { month: (body.itemMonths as string[])[at] } : {}) }));
  const { itemMonths, ...rest } = body;
  void itemMonths;
  const applied = await page.request.post(`${app.baseUrl}/api/log/scan/${draft.id}/apply`, { data: { ...rest, items } });
  expect(applied.status()).toBe(200);
}

/**
 * A small notebook whose paper order interleaves every kind: index, future log (p. 2), November (p. 4), Fri (p. 18), the collection Trips (p. 19),
 * Sat (p. 20), today (p. 21), then the pages not on paper yet: Mon and the collection Gift ideas.
 */
async function seed(page: Page): Promise<void> {
  if (seeded) return;
  seeded = true;
  await scanAndApply(page, ["Urlaub planen"], { kind: "future", paperNumber: 2, itemMonths: [NEXT_MONTH] });
  await scanAndApply(page, ["Monatsziel"], { kind: "month-task", month: THIS_MONTH, paperNumber: 4 });
  await scanAndApply(page, ["Alpha Freitag"], { date: FRI, paperNumber: 18 }, FRI.split("-").reverse().join("."));
  await scanAndApply(page, ["Bravo Samstag"], { date: SAT, paperNumber: 20 }, SAT.split("-").reverse().join("."));
  await scanAndApply(page, ["Delta Sonntag"], { date: TODAY, paperNumber: 21 }, TODAY.split("-").reverse().join("."));
  await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: MON, type: "task", title: "Echo Montag" } });
  await page.request.post(`${app.baseUrl}/api/collections`, { data: { name: "Trips", paperPage: 19 } });
  await page.request.post(`${app.baseUrl}/api/collections`, { data: { name: "Gift ideas" } });
}

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
  app.ocr.failWith(0);
  app.ocr.delay(0);
  await seed(page);
});

const bar = (page: Page) => page.getByRole("navigation", { name: "Main" });
const rowOf = (page: Page, kind: string, ref: string) => page.locator(`[data-testid=home-row][data-kind=${kind}][data-ref="${ref}"]`);

/** A mouse swipe on the bare paper low on the screen, clear of the rows, the screen edge and the tab bar. */
async function swipe(page: Page, direction: "left" | "right", from = { x: 280, y: 640 }): Promise<void> {
  const sign = direction === "left" ? -1 : 1;
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + sign * 60, from.y, { steps: 4 });
  await page.mouse.move(from.x + sign * 120, from.y, { steps: 4 });
  await page.mouse.up();
}

/** The log shows this day of the Daily view. */
async function expectDay(page: Page, date: string): Promise<void> {
  await expect(page.locator("#log")).toBeVisible();
  await expect(page.locator("#log").getByTestId("page-body")).toHaveAttribute("data-date", date);
}

const expectCollection = (page: Page, name: string) => expect(page.getByTestId("collection-title")).toHaveText(name);

/** Opens the Index and then the day of a row. */
async function openDay(page: Page, date: string): Promise<void> {
  await gotoIndex(page, app.baseUrl);
  await rowOf(page, "day", date).click();
  await expectDay(page, date);
}

test("swiping left walks daily, collection, daily, daily in paper order, and right walks back", async ({ page }) => {
  await openDay(page, FRI);
  await swipe(page, "left");
  await expectCollection(page, "Trips");
  await swipe(page, "left");
  await expectDay(page, SAT);
  await swipe(page, "left");
  await expectDay(page, TODAY);
  await expect(page.getByTestId("sticky-note")).toBeVisible();
  await swipe(page, "right");
  await expectDay(page, SAT);
  await swipe(page, "right");
  await expectCollection(page, "Trips");
  await swipe(page, "right");
  await expectDay(page, FRI);
});

/** A swipe that starts on the heading of the page, which the month and future pages leave bare (their rows fill the rest). It waits for the page's rows, since a page turns only once its days are read. */
async function swipeFromHeading(page: Page, testId: string, direction: "left" | "right"): Promise<void> {
  await expect(page.getByTestId(testId)).toBeVisible();
  await expect(page.locator("#log [data-state=loading]")).toHaveCount(0);
  const box = (await page.getByTestId(testId).boundingBox())!;
  await swipe(page, direction, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
}

test("swiping right from the first numbered day walks monthly, future, then the index, and stops there", async ({ page }) => {
  await openDay(page, FRI);
  await swipe(page, "right");
  await expect(page.getByTestId("month-heading")).toHaveText("November 2026");
  await swipeFromHeading(page, "month-heading", "right");
  await expect(page.getByTestId("future-heading")).toBeVisible();
  await swipeFromHeading(page, "future-heading", "right");
  await expect(page.getByTestId("index-home")).toBeVisible();
  await swipe(page, "right");
  await expect(page.getByTestId("index-home")).toBeVisible();
  await swipe(page, "left");
  await expect(page.getByTestId("future-heading")).toBeVisible();
});

test("the pages with no number come after the numbered ones: today, Monday, then the collection Gift ideas, and the last page has no next", async ({ page }) => {
  await page.goto(`${app.baseUrl}/journal`);
  await expectDay(page, TODAY);
  await expect(page.locator("#log").getByTestId("page-edge-next")).toHaveCount(1);
  await page.locator("#log").getByTestId("page-next").click();
  await expectDay(page, MON);
  await page.locator("#log").getByTestId("page-next").click();
  await expectCollection(page, "Gift ideas");
  await page.keyboard.press("ArrowRight");
  await expectCollection(page, "Gift ideas");
});

test("the arrows of a day, an edge tap and the arrow keys follow the same paper order", async ({ page }) => {
  await openDay(page, FRI);
  await page.locator("#log").getByTestId("page-next").click();
  await expectCollection(page, "Trips");
  await page.keyboard.press("ArrowRight");
  await expectDay(page, SAT);
  await page.locator("#log").getByTestId("page-edge-prev").click();
  await expectCollection(page, "Trips");
  await page.keyboard.press("ArrowLeft");
  await expectDay(page, FRI);
  await page.locator("#log").getByTestId("page-prev").click();
  await expect(page.getByTestId("month-heading")).toHaveText("November 2026");
  await page.keyboard.press("ArrowRight");
  await expectDay(page, FRI);
});

test("the Index turns to the next page by swipe and key, and its first page has no previous", async ({ page }) => {
  await gotoIndex(page, app.baseUrl);
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByTestId("index-home")).toBeVisible();
  await swipe(page, "left");
  await expect(page.getByTestId("future-heading")).toBeVisible();
  await expect(page.locator("#log [data-state=loading]")).toHaveCount(0);
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByTestId("index-home")).toBeVisible();
});

test("the Today tab returns to today's page with the ribbon after turning through other pages", async ({ page }) => {
  await openDay(page, FRI);
  await swipe(page, "left");
  await expectCollection(page, "Trips");
  await bar(page).getByRole("button", { name: "Today", exact: true }).click();
  await expectDay(page, TODAY);
  await expect(page.getByTestId("sticky-note")).toBeVisible();
  await expect(page.locator("#log").getByTestId("notebook-ribbon")).toBeVisible();
  await expect(bar(page).locator("[aria-current=page]")).toHaveText("Today");
});

test("a swipe that starts in the sticky note field does not turn the page, and neither do the arrow keys typed there", async ({ page }) => {
  await page.goto(`${app.baseUrl}/journal`);
  const field = page.getByTestId("sticky-input");
  await expect(field).toBeVisible();
  const box = (await field.boundingBox())!;
  await swipe(page, "right", { x: box.x + 40, y: box.y + box.height / 2 });
  await field.fill("Ein Gedanke");
  await field.press("ArrowLeft");
  await field.press("ArrowRight");
  await expectDay(page, TODAY);
  await expect(field).toHaveValue("Ein Gedanke");
});

test("a swipe that starts in the Index search field does not turn the page, and typing arrows there does not either", async ({ page }) => {
  await gotoIndex(page, app.baseUrl);
  const field = page.getByTestId("search-input");
  const box = (await field.boundingBox())!;
  await swipe(page, "left", { x: box.x + box.width - 40, y: box.y + box.height / 2 });
  await field.fill("alpha");
  await field.press("ArrowLeft");
  await field.press("ArrowRight");
  await expect(page.getByTestId("index-home")).toBeVisible();
  await expect(page.getByTestId("search-result")).toHaveCount(1);
});
