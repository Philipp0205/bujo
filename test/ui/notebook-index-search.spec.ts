import { expect, test, type Page } from "@playwright/test";
import { line } from "../fake-ocr.ts";
import { gotoIndex, pinClock, pinnedDay, pinnedLastDay, pinnedMonth, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

// The seeded pages only grow, so the specs of this file run in order.
test.describe.configure({ mode: "serial" });

// A 1x1 PNG for the fake OCR and a made-up tiny JPEG for the kept page photos. Never a real page photo.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const JPEG = Buffer.from(
  "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=",
  "base64",
);

// The pinned today is Sunday 15 November 2026.
const FRI = pinnedDay(-2);
const SAT = pinnedDay(-1);
const SUN = pinnedDay(0);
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

/** Keeps a made-up photo for a day or a collection page. */
async function keepPhoto(page: Page, query: string): Promise<void> {
  const stored = await page.request.post(`${app.baseUrl}/api/page-photos?${query}`, { data: JPEG, headers: { "content-type": "image/jpeg" } });
  expect(stored.status()).toBe(201);
}

/** The notebook of the screenshots in miniature: a future page, two monthly pages, four days (one not on paper yet) and two collections. */
async function seed(page: Page): Promise<void> {
  if (seeded) return;
  seeded = true;
  await scanAndApply(page, ["Urlaub planen"], { kind: "future", paperNumber: 2, itemMonths: [NEXT_MONTH] });
  await scanAndApply(page, ["Monatsziel"], { kind: "month-task", month: THIS_MONTH, paperNumber: 4 });
  await scanAndApply(page, ["Naechster Monat"], { kind: "month-task", month: NEXT_MONTH, paperNumber: 6 });
  await scanAndApply(page, ["Alpha Freitag"], { date: FRI, paperNumber: 18 }, FRI.split("-").reverse().join("."));
  await scanAndApply(page, ["Bravo Samstag", "Charlie Samstag"], { date: SAT, paperNumber: 19 }, SAT.split("-").reverse().join("."));
  await scanAndApply(page, ["Delta Sonntag"], { date: SUN, paperNumber: 20 }, SUN.split("-").reverse().join("."));
  await keepPhoto(page, `kind=day&ref=${SAT}&page=1`);
  await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: MON, type: "task", title: "Echo Montag" } });
  await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: SUN, type: "note", title: "Garten Notiz", body: "# Garten Notiz\n- Tomaten" } });
  const books = (await (await page.request.post(`${app.baseUrl}/api/collections`, { data: { name: "Books to read", paperPage: 40 } })).json()).collection;
  await page.request.post(`${app.baseUrl}/api/collections`, { data: { name: "Gift ideas" } });
  await keepPhoto(page, `collection=${books.id}&page=1`);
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

const rowOf = (page: Page, kind: string, ref: string) => page.locator(`[data-testid=home-row][data-kind=${kind}][data-ref="${ref}"]`);
const bar = (page: Page) => page.getByRole("navigation", { name: "Main" });

test("the Index shows the notebook name, the Index title, Settings, the page number and the search field", async ({ page }) => {
  await gotoIndex(page, app.baseUrl);
  await expect(page.getByTestId("index-notebook")).toHaveText("Notebook 1");
  await expect(page.getByRole("heading", { name: "Index", level: 1 })).toBeVisible();
  const home = page.getByTestId("index-home");
  await expect(home.getByTestId("open-settings")).toHaveAttribute("href", "/settings");
  await expect(home.getByTestId("page-number")).toHaveText("1");
  await expect(home.getByTestId("search-input")).toHaveAttribute("placeholder", "search the notebook");
  await expect(page.locator("#notes").getByTestId("notebook-frame")).toBeVisible();
  await expect(bar(page).locator("[aria-current=page]")).toHaveText("Index");
});

test("sections follow the core collections: Index row, Future log, Monthly log, Daily log, Custom collections", async ({ page }) => {
  await gotoIndex(page, app.baseUrl);
  await expect(page.getByTestId("index-heading")).toContainText(["Future log", "Monthly log", "Daily log", "Custom collections"]);
  await expect(page.getByTestId("index-row")).toContainText("Index");
  await expect(page.getByTestId("index-home").getByText("Future log", { exact: true })).toHaveCount(1);
  await expect(page.getByTestId("index-home").getByText("Daily log", { exact: true })).toHaveCount(1);
  await expect(page.locator("[data-testid=index-section-future] [data-testid=home-row]")).toHaveCount(1);
  await expect(page.locator("[data-testid=index-section-monthly] [data-testid=home-row]")).toHaveCount(2);
  await expect(page.locator("[data-testid=index-section-collections] [data-testid=home-row]")).toHaveCount(2);
});

test("future and monthly rows carry their page numbers", async ({ page }) => {
  await gotoIndex(page, app.baseUrl);
  await expect(rowOf(page, "future", "future")).toContainText("Future log");
  await expect(rowOf(page, "future", "future").getByTestId("index-page")).toHaveText("p. 2");
  await expect(rowOf(page, "month", THIS_MONTH).getByTestId("index-name")).toHaveText("November 2026");
  await expect(rowOf(page, "month", THIS_MONTH).getByTestId("index-page")).toHaveText("p. 4");
  await expect(rowOf(page, "month", NEXT_MONTH).getByTestId("index-name")).toHaveText("December 2026");
  await expect(rowOf(page, "month", NEXT_MONTH).getByTestId("index-page")).toHaveText("p. 6");
});

test("daily rows show open counts, the today marker, page numbers and a blank page number for a day not on paper", async ({ page }) => {
  await gotoIndex(page, app.baseUrl);
  const days = page.locator("[data-testid=index-section-daily] [data-testid=home-row]");
  await expect(days.getByTestId("index-name")).toHaveText(["Fri 13.11", "Sat 14.11", "Sun 15.11today", "Mon 16.11"]);
  await expect(days.getByTestId("index-page")).toHaveText(["p. 18", "p. 19", "p. 20", ""]);
  await expect(rowOf(page, "day", FRI).getByTestId("index-open")).toHaveText("1 open");
  await expect(rowOf(page, "day", SAT).getByTestId("index-open")).toHaveText("2 open");
  await expect(rowOf(page, "day", MON).getByTestId("index-open")).toHaveText("1 open");
  await expect(page.getByTestId("index-today")).toHaveCount(1);
  await expect(rowOf(page, "day", SUN)).toHaveAttribute("data-today", "1");
  await expect(rowOf(page, "day", SUN).getByTestId("index-today")).toHaveText("today");
});

test("rows show a photo thumbnail when the page has a photo and a dashed placeholder when it has none", async ({ page }) => {
  await gotoIndex(page, app.baseUrl);
  const withPhoto = rowOf(page, "day", SAT).getByTestId("index-thumb");
  await expect(withPhoto).toHaveAttribute("data-photo", "1");
  await expect(withPhoto.locator("img")).toHaveAttribute("src", /\/api\/page-photos\//);
  await expect(rowOf(page, "day", FRI).getByTestId("index-thumb")).toHaveAttribute("data-photo", "0");
  await expect(rowOf(page, "future", "future").getByTestId("index-thumb")).toHaveAttribute("data-photo", "0");
  const books = page.locator("[data-testid=index-section-collections] [data-testid=home-row]");
  await expect(books.nth(0).getByTestId("index-page")).toHaveText("p. 40");
  await expect(books.nth(0).getByTestId("index-thumb")).toHaveAttribute("data-photo", "1");
  await expect(books.nth(1).getByTestId("index-thumb")).toHaveAttribute("data-photo", "0");
  await expect(page.getByTestId("new-collection")).toBeVisible();
});

test("the old switcher row is gone on Today, the Month page, the Future page and the Index", async ({ page }) => {
  await page.goto(app.baseUrl);
  await expect(page.getByTestId("page-date")).toBeVisible();
  await expect(page.getByTestId("view-switcher")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Future", exact: true })).toHaveCount(0);
  await gotoIndex(page, app.baseUrl);
  await expect(page.getByTestId("view-switcher")).toHaveCount(0);
  await rowOf(page, "month", THIS_MONTH).click();
  await expect(page.getByTestId("month-heading")).toHaveText("November 2026");
  await expect(page.getByTestId("view-switcher")).toHaveCount(0);
  await bar(page).locator("[data-tab=heft]").click();
  await rowOf(page, "future", "future").click();
  await expect(page.getByTestId("future-heading")).toBeVisible();
  await expect(page.getByTestId("view-switcher")).toHaveCount(0);
});

test("a tap on the Future log, a monthly log, a daily log and a collection opens that page", async ({ page }) => {
  await gotoIndex(page, app.baseUrl);
  await rowOf(page, "future", "future").click();
  await expect(page.getByRole("heading", { name: "Future Log", level: 1 })).toBeVisible();
  await expect(page.getByTestId("future-heading")).toBeVisible();

  await bar(page).locator("[data-tab=heft]").click();
  await rowOf(page, "month", NEXT_MONTH).click();
  await expect(page.getByTestId("month-heading")).toHaveText("December 2026");

  await bar(page).locator("[data-tab=heft]").click();
  await rowOf(page, "day", SAT).click();
  await expect(page.getByTestId("page-body")).toHaveAttribute("data-date", SAT);
  await expect(page.locator(".paper-row", { hasText: "Bravo Samstag" })).toBeVisible();

  await bar(page).locator("[data-tab=heft]").click();
  await page.locator("[data-testid=index-section-collections] [data-testid=home-row]").first().click();
  await expect(page.getByTestId("collection-title")).toHaveText("Books to read");
  await page.locator("[data-action=collection-back]").click();
  await expect(page.getByTestId("index-home")).toBeVisible();
  await expect(page.getByTestId("index-section-daily")).toBeVisible();
});

test("Today in the bottom bar jumps to today's page", async ({ page }) => {
  await gotoIndex(page, app.baseUrl);
  await rowOf(page, "day", FRI).click();
  await expect(page.getByTestId("page-body")).toHaveAttribute("data-date", FRI);
  await bar(page).getByRole("button", { name: "Today", exact: true }).click();
  await expect(page.getByTestId("sticky-note")).toBeVisible();
  await expect(bar(page).locator("[aria-current=page]")).toHaveText("Today");
});

test("the notebook name opens the notebooks to switch, start or manage, and the Index tab brings the index back", async ({ page }) => {
  await gotoIndex(page, app.baseUrl);
  await page.getByTestId("index-notebook").click();
  await expect(page.getByTestId("notebook-row").first()).toContainText("Notebook 1");
  await expect(page.getByRole("button", { name: "Start new notebook" })).toBeVisible();
  await expect(page.getByTestId("index-home")).toHaveCount(0);
  await bar(page).locator("[data-tab=heft]").click();
  await expect(page.getByTestId("index-section-daily")).toBeVisible();
});

test("a new collection can be started from the Index", async ({ page }) => {
  await gotoIndex(page, app.baseUrl);
  await page.getByTestId("new-collection").click();
  await page.getByTestId("collection-name").fill("Plan ideas");
  await page.getByTestId("collection-name").press("Enter");
  await expect(page.getByTestId("collection-title")).toHaveText("Plan ideas");
});

test("typing in the search finds entries across pages with their page numbers and hides the sections", async ({ page }) => {
  await gotoIndex(page, app.baseUrl);
  await page.getByTestId("search-input").fill("samstag");
  await expect(page.getByTestId("search-result")).toHaveCount(2);
  await expect(page.getByTestId("index-section-daily")).toBeHidden();
  await expect(page.getByTestId("search-page")).toHaveText(["p. 19", "p. 19"]);
  await page.getByTestId("search-input").fill("urlaub");
  await expect(page.getByTestId("search-result")).toHaveCount(1);
  await expect(page.getByTestId("search-page")).toHaveText("p. 2");
  await expect(page.getByTestId("search-where")).toContainText("December 2026");
  await page.getByTestId("search-input").fill("Echo");
  await expect(page.getByTestId("search-result")).toHaveCount(1);
  await expect(page.getByTestId("search-page")).toHaveCount(0);
  await page.getByTestId("search-input").fill("zzzz");
  await expect(page.getByTestId("search-note")).toHaveText("Nothing found.");
});

test("clearing the search shows the index sections again", async ({ page }) => {
  await gotoIndex(page, app.baseUrl);
  await page.getByTestId("search-input").fill("alpha");
  await expect(page.getByTestId("search-result")).toHaveCount(1);
  await page.getByTestId("search-input").fill("");
  await expect(page.getByTestId("index-section-daily")).toBeVisible();
  await expect(page.getByTestId("search-result")).toHaveCount(0);
});

test("a tap on a search result opens its page, and a free note opens its sheet", async ({ page }) => {
  await gotoIndex(page, app.baseUrl);
  await page.getByTestId("search-input").fill("alpha");
  await page.getByTestId("search-result").click();
  await expect(page.getByTestId("page-body")).toHaveAttribute("data-date", FRI);
  await expect(page.locator(".paper-row", { hasText: "Alpha Freitag" })).toBeVisible();

  await bar(page).locator("[data-tab=heft]").click();
  await page.getByTestId("search-input").fill("tomaten");
  await expect(page.getByTestId("search-where")).toHaveText("Note");
  await page.getByTestId("search-result").click();
  await expect(page.getByTestId("note-sheet")).toBeVisible();
});
