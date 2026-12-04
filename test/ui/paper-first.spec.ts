import { expect, test, type Page } from "@playwright/test";
import { line } from "../fake-ocr.ts";
import { gotoNotebook, pinClock, pinnedDay, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";
import { openScan } from "./scan-helpers.ts";
import { finger } from "./touch.ts";

const app = useBujo();

declare global {
  interface Window {
    __copied: string[];
  }
}

// A 1x1 PNG. The fake OCR service ignores the pixels and answers the lines the test sets.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const photo = { name: "page.png", mimeType: "image/png", buffer: PNG };

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  app.ocr.failWith(0);
  app.ocr.delay(0);
  app.ocr.setPageNumber(undefined);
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

/** Every test starts from an empty log: all entries and collections of the throwaway account go. */
test.afterEach(async ({ page }) => {
  const response = await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedDay(-60)}&to=${pinnedDay(10)}`);
  for (const entry of (await response.json()).entries as Array<{ id: string }>) await page.request.delete(`${app.baseUrl}/api/entries/${entry.id}`);
  const collections = await page.request.get(`${app.baseUrl}/api/collections`);
  for (const collection of (await collections.json()).collections as Array<{ id: string }>) await page.request.delete(`${app.baseUrl}/api/collections/${collection.id}`);
});

/** A fake entry through the API with the page's session. Resolves with its id. */
async function seed(page: Page, date: string, title: string, type = "task"): Promise<string> {
  const response = await page.request.post(`${app.baseUrl}/api/entries`, { data: { date, type, title } });
  expect(response.status()).toBe(201);
  return (await response.json()).entry.id as string;
}

/** The entries the server holds from 60 days back to 10 ahead, by title. */
async function serverEntries(page: Page): Promise<Array<{ id: string; title: string; type: string; date: string; onPaper: boolean }>> {
  const response = await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedDay(-60)}&to=${pinnedDay(10)}`);
  return (await response.json()).entries;
}

const row = (page: Page, title: string) => page.locator(".paper-row", { hasText: title });
const inboxButton = (page: Page) => page.getByTestId("inbox-open");
const sheet = (page: Page) => page.getByTestId("inbox-sheet");
const listed = (page: Page) => sheet(page).getByTestId("inbox-row");

async function openLog(page: Page): Promise<void> {
  await page.goto(app.baseUrl);
  await expect(page.getByRole("heading", { name: "Daily Log", level: 1 })).toBeVisible();
  await expect(row(page, "Rechts")).toBeVisible();
}

// ----- A row has no controls -----

test("a log row has no per-entry controls: no bullet button, no add row, no migrate line, no select bar", async ({ page }) => {
  await seed(page, pinnedDay(0), "Rechts");
  await seed(page, pinnedDay(0), "Erledigt", "done");
  await seed(page, pinnedDay(-2), "Ueberfaellig");
  await openLog(page);
  await expect(page.locator(".paper-row")).toHaveCount(2);
  await expect(page.locator("[data-testid=toggle-done], .paper-sym-btn")).toHaveCount(0);
  await expect(page.locator("[data-action=add-entry], .paper-add")).toHaveCount(0);
  await expect(page.locator("[data-testid=migrate-open], [data-testid=migrate-prompt]")).toHaveCount(0);
  await expect(page.locator(".select-bar, .inline-bar, .drag-handle, [draggable=true]")).toHaveCount(0);
  await expect(page.locator(".paper-row button")).toHaveCount(0);
});

test("a tap on the bullet or the title changes nothing and opens nothing", async ({ page }) => {
  const id = await seed(page, pinnedDay(0), "Rechts");
  await openLog(page);
  await row(page, "Rechts").locator(".paper-sym").click();
  await row(page, "Rechts").locator(".paper-title").click();
  await page.locator("#log").click({ position: { x: 200, y: 700 } });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".inline-bar, .edit-row, .type-chooser")).toHaveCount(0);
  await expect(row(page, "Rechts")).toHaveAttribute("data-type", "task");
  expect((await serverEntries(page)).find((entry) => entry.id === id)?.type).toBe("task");
});

test("a long press opens no type picker and starts no select mode", async ({ page }) => {
  await seed(page, pinnedDay(0), "Rechts");
  await openLog(page);
  const box = (await row(page, "Rechts").boundingBox())!;
  const touch = await finger(page);
  await touch.down(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(900);
  await touch.up();
  await expect(page.locator(".type-chooser, .select-bar, [data-testid=type-picker]")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a swipe on a row opens no migrate or schedule chooser and moves nothing", async ({ page }) => {
  const id = await seed(page, pinnedDay(0), "Rechts");
  await openLog(page);
  const box = (await row(page, "Rechts").boundingBox())!;
  for (const dx of [140, -140]) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + dx / 2, box.y + box.height / 2, { steps: 4 });
    await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2, { steps: 4 });
    await page.mouse.up();
  }
  await expect(page.locator("[data-testid=move-chooser], .move-overlay")).toHaveCount(0);
  const entry = (await serverEntries(page)).find((item) => item.id === id)!;
  expect([entry.type, entry.date]).toEqual(["task", pinnedDay(0)]);
});

test("a collection page has no add-entry field", async ({ page }) => {
  const made = await page.request.post(`${app.baseUrl}/api/collections`, { data: { name: "Buecher" } });
  const collection = (await made.json()).collection as { id: string };
  expect((await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: pinnedDay(0), type: "task", title: "Dune lesen", collectionId: collection.id } })).status()).toBe(201);
  await gotoNotebook(page, app.baseUrl);
  await page.locator(`[data-testid=collection-row][data-id="${collection.id}"]`).click();
  await expect(page.getByTestId("collection-page")).toBeVisible();
  await expect(page.locator(".paper-row", { hasText: "Dune lesen" })).toBeVisible();
  await expect(page.locator("[data-testid=collection-add-input], .collection-add, [data-action=collection-add]")).toHaveCount(0);
  await expect(page.locator(".paper-row button")).toHaveCount(0);
});

// ----- The Inbox -----

test("the header has an Inbox button; its count follows what is not on paper", async ({ page }) => {
  await seed(page, pinnedDay(0), "Rechts");
  await seed(page, pinnedDay(0), "Schon notiert");
  expect((await page.request.post(`${app.baseUrl}/api/entries/${(await serverEntries(page))[1].id}/written`)).status()).toBe(200);
  await openLog(page);
  await expect(inboxButton(page)).toHaveText("Inbox 1");
  await expect(inboxButton(page)).toHaveAttribute("aria-label", "Inbox, 1 entry to write down");
});

test("the Inbox button is there with an empty inbox, and the Add tab opens it with the add field ready", async ({ page }) => {
  await page.goto(app.baseUrl);
  await expect(inboxButton(page)).toHaveText("Inbox");
  await page.getByRole("navigation", { name: "Main" }).locator("[data-tab=add]").click();
  await expect(sheet(page)).toBeVisible();
  await expect(page.getByTestId("inbox-add-input")).toBeFocused();
  await expect(sheet(page).getByText("Everything is on paper.")).toBeVisible();
  await expect(sheet(page).getByTestId("copy-all")).toBeDisabled();
});

test("add a line from the phone: it is a task for today, listed in the Inbox, counted, and shown in the log with its page mark", async ({ page }) => {
  await page.goto(app.baseUrl);
  await inboxButton(page).click();
  await page.getByTestId("inbox-add-input").fill("Zahnarzt anrufen");
  await page.getByTestId("inbox-add").click();
  await expect(listed(page)).toHaveCount(1);
  await expect(listed(page).locator(".paper-title")).toHaveText("Zahnarzt anrufen");
  await expect(page.getByTestId("inbox-add-input")).toHaveValue("");
  await expect(sheet(page).getByTestId("inbox-sub")).toHaveText("1 entry to write down");
  const [added] = await serverEntries(page);
  expect([added.title, added.type, added.date, added.onPaper]).toEqual(["Zahnarzt anrufen", "task", pinnedDay(0), false]);
  await page.keyboard.press("Escape");
  await expect(inboxButton(page)).toHaveText("Inbox 1");
  await expect(row(page, "Zahnarzt anrufen").getByTestId("not-on-paper-mark")).toHaveCount(1);
});

test("a blank line is not added, and Enter adds", async ({ page }) => {
  await page.goto(app.baseUrl);
  await inboxButton(page).click();
  await page.getByTestId("inbox-add-input").fill("   ");
  await page.getByTestId("inbox-add").click();
  await expect(listed(page)).toHaveCount(0);
  await page.getByTestId("inbox-add-input").fill("Brot kaufen");
  await page.getByTestId("inbox-add-input").press("Enter");
  await expect(listed(page)).toHaveCount(1);
  expect(await serverEntries(page)).toHaveLength(1);
});

test("edit the text of an inbox item: Save keeps it, Cancel leaves it as it was", async ({ page }) => {
  await seed(page, pinnedDay(0), "Brot kaufen");
  await page.goto(app.baseUrl);
  await inboxButton(page).click();
  await listed(page).getByRole("button", { name: "Edit" }).click();
  await page.getByTestId("inbox-edit-input").fill("Vollkornbrot kaufen");
  await listed(page).getByRole("button", { name: "Cancel" }).click();
  await expect(listed(page).locator(".paper-title")).toHaveText("Brot kaufen");
  await listed(page).getByRole("button", { name: "Edit" }).click();
  await page.getByTestId("inbox-edit-input").fill("Vollkornbrot kaufen");
  await listed(page).getByRole("button", { name: "Save" }).click();
  await expect(listed(page).locator(".paper-title")).toHaveText("Vollkornbrot kaufen");
  expect((await serverEntries(page)).map((entry) => entry.title)).toEqual(["Vollkornbrot kaufen"]);
});

test("delete an inbox item: it is gone from the inbox, the count and the log", async ({ page }) => {
  await seed(page, pinnedDay(0), "Brot kaufen");
  await seed(page, pinnedDay(0), "Milch kaufen");
  await page.goto(app.baseUrl);
  await expect(inboxButton(page)).toHaveText("Inbox 2");
  await inboxButton(page).click();
  await listed(page).filter({ hasText: "Brot kaufen" }).getByRole("button", { name: "Delete" }).click();
  await expect(listed(page)).toHaveCount(1);
  await expect(sheet(page).getByTestId("inbox-sub")).toHaveText("1 entry to write down");
  expect((await serverEntries(page)).map((entry) => entry.title)).toEqual(["Milch kaufen"]);
  await page.keyboard.press("Escape");
  await expect(inboxButton(page)).toHaveText("Inbox 1");
  await expect(row(page, "Brot kaufen")).toHaveCount(0);
});

test("Copy all copies the inbox as paper lines grouped by day, and keeps the items listed", async ({ page }) => {
  await seed(page, pinnedDay(0), "Brot kaufen");
  await seed(page, pinnedDay(-1), "Zahnarzt anrufen");
  await page.goto(app.baseUrl);
  await inboxButton(page).click();
  await expect(listed(page)).toHaveCount(2);
  await sheet(page).getByTestId("copy-all").click();
  const copied = await page.evaluate(() => window.__copied);
  expect(copied).toHaveLength(1);
  expect(copied[0]).toContain("\u2022 Zahnarzt anrufen");
  expect(copied[0]).toContain("\u2022 Brot kaufen");
  await expect(page.getByTestId("copied-toast")).toHaveText("Copied 2");
  await expect(listed(page)).toHaveCount(2);
});

test("Written down takes the item out of the inbox and puts it on paper", async ({ page }) => {
  const id = await seed(page, pinnedDay(0), "Brot kaufen");
  await seed(page, pinnedDay(0), "Milch kaufen");
  await page.goto(app.baseUrl);
  await inboxButton(page).click();
  await listed(page).filter({ hasText: "Brot kaufen" }).getByRole("button", { name: "Written down" }).click();
  await expect(listed(page)).toHaveCount(1);
  await expect(listed(page).locator(".paper-title")).toHaveText("Milch kaufen");
  expect((await serverEntries(page)).find((entry) => entry.id === id)?.onPaper).toBe(true);
  await page.keyboard.press("Escape");
  await expect(inboxButton(page)).toHaveText("Inbox 1");
  await expect(row(page, "Brot kaufen").getByTestId("not-on-paper-mark")).toHaveCount(0);
});

test("an inbox row has Edit, Delete and Written down only: no done, no type, no migrate", async ({ page }) => {
  await seed(page, pinnedDay(0), "Brot kaufen");
  await page.goto(app.baseUrl);
  await inboxButton(page).click();
  await expect(listed(page).getByRole("button")).toHaveText(["Edit", "Delete", "Written down"]);
});

// ----- A scan takes an item out of the inbox -----

const headerLine = (iso: string) => line("none", `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`, 0.9);
const review = (page: Page) => page.getByTestId("scan-review");
const applyButton = (page: Page) => review(page).locator("[data-action=apply]");

/** Scans today's page with these lines; the review is up after this. */
async function scanToday(page: Page, lines: ReturnType<typeof line>[]): Promise<void> {
  app.ocr.setLines([headerLine(pinnedDay(0)), ...lines]);
  await page.goto(app.baseUrl);
  const chooser = await openScan(page);
  await chooser.setFiles(photo);
  await expect(review(page)).toBeVisible();
}

test("a scan that matches an inbox item strongly marks it on paper: it leaves the inbox", async ({ page }) => {
  await seed(page, pinnedDay(0), "Zahnarzt anrufen");
  await seed(page, pinnedDay(0), "Brot kaufen");
  await scanToday(page, [line("\u2022", "Zahnarzt anrufen")]);
  await expect(review(page).locator(".scan-row").first()).toHaveAttribute("data-match", "matched");
  await expect(applyButton(page)).toHaveText("Mark 1 on paper");
  await applyButton(page).click();
  await expect(review(page)).toHaveCount(0);
  await expect(inboxButton(page)).toHaveText("Inbox 1");
  await inboxButton(page).click();
  await expect(listed(page).locator(".paper-title")).toHaveText(["Brot kaufen"]);
  const entries = await serverEntries(page);
  expect(entries.find((entry) => entry.title === "Zahnarzt anrufen")?.onPaper).toBe(true);
  expect(entries).toHaveLength(2);
});

test("a reworded scan line is only a suggestion: after Confirm in the review the inbox item leaves the inbox", async ({ page }) => {
  const id = await seed(page, pinnedDay(-1), "Zahnarzt anrufen");
  await scanToday(page, [line("\u2022", "Zahnarzt Termin vereinbaren")]);
  const suggest = review(page).getByTestId("scan-suggest");
  await expect(suggest.getByTestId("scan-suggest-q")).toHaveText("same as \u201cZahnarzt anrufen\u201d?");
  await suggest.locator('[data-field="suggest-confirm"]').click();
  await expect(review(page).locator(".scan-row").first()).toHaveAttribute("data-match", "matched");
  await applyButton(page).click();
  await expect(review(page)).toHaveCount(0);
  await expect(inboxButton(page)).toHaveText("Inbox");
  const entries = await serverEntries(page);
  expect(entries).toHaveLength(1);
  expect([entries[0].id, entries[0].date, entries[0].onPaper]).toEqual([id, pinnedDay(0), true]);
});

test("an unconfirmed suggestion adds a new entry and leaves the inbox item where it is", async ({ page }) => {
  await seed(page, pinnedDay(-1), "Zahnarzt anrufen");
  await scanToday(page, [line("\u2022", "Zahnarzt Termin vereinbaren")]);
  await applyButton(page).click();
  await expect(review(page)).toHaveCount(0);
  await expect(inboxButton(page)).toHaveText("Inbox 1");
});

// ----- The review says how often a task was moved before -----

/** A task created 12 days back, then moved on `times` times with a "migrated" trace, and `plain` times to tomorrow or scheduled (no count). */
async function seedMoved(page: Page, title: string, times: number, others: Array<{ trace?: string }> = []): Promise<void> {
  const id = await seed(page, pinnedDay(-12), title);
  let step = 0;
  for (const body of [...Array(times).fill({ trace: "migrated" }), ...others]) {
    step += 1;
    const moved = await page.request.patch(`${app.baseUrl}/api/entries/${id}`, { data: { date: pinnedDay(-12 + step), ...body } });
    expect(moved.status()).toBe(200);
  }
}

test("a carried task says how often it was moved before, with the hint from the third time", async ({ page }) => {
  await seedMoved(page, "Dreimal verschoben", 3);
  await scanToday(page, [line("\u2022", "Dreimal verschoben")]);
  const first = review(page).locator(".scan-row").first();
  await expect(first.getByTestId("scan-moved")).toHaveText("Moved 3 times before");
  await expect(first.getByTestId("scan-moved-hint")).toBeVisible();
  await expect(first.getByTestId("scan-moved-hint")).toHaveText("Still worth doing? Monthly, Future or Drop may fit better.");
});

test("two earlier moves say so with no hint, and one says 1 time", async ({ page }) => {
  await seedMoved(page, "Zweimal verschoben", 2);
  await seedMoved(page, "Einmal verschoben", 1);
  await scanToday(page, [line("\u2022", "Zweimal verschoben"), line("\u2022", "Einmal verschoben")]);
  const rows = review(page).locator(".scan-row");
  await expect(rows.nth(0).getByTestId("scan-moved")).toHaveText("Moved 2 times before");
  await expect(rows.nth(0).getByTestId("scan-moved-hint")).toBeHidden();
  await expect(rows.nth(1).getByTestId("scan-moved")).toHaveText("Moved 1 time before");
  await expect(rows.nth(1).getByTestId("scan-moved-hint")).toBeHidden();
});

test("tomorrow and scheduled moves count as zero: the carried task shows no count", async ({ page }) => {
  await seedMoved(page, "Nur geplant", 0, [{ trace: "scheduled" }, {}]);
  await scanToday(page, [line("\u2022", "Nur geplant")]);
  const first = review(page).locator(".scan-row").first();
  await expect(first.locator('[data-role="note"]')).toContainText("moved from");
  await expect(first.getByTestId("scan-moved")).toBeHidden();
  await expect(first.getByTestId("scan-moved-hint")).toBeHidden();
});

// ----- After the apply: the summary and the rescan -----

test("after an apply that moved tasks, a summary names the page and Rescan these pages opens the scan", async ({ page }) => {
  await seedMoved(page, "Post abholen", 1);
  app.ocr.setPageNumber(12);
  await scanToday(page, [line("\u2022", "Post abholen")]);
  await expect(page.getByTestId("scan-paper-number")).toHaveValue("12");
  await applyButton(page).click();
  const summary = page.getByTestId("scan-summary");
  await expect(summary).toBeVisible();
  await expect(summary.getByTestId("scan-summary-sub")).toHaveText("1 task moved");
  await expect(summary.getByTestId("scan-summary-pages")).toHaveText("Pages: 12");
  await expect(summary.getByRole("button", { name: "Rescan these pages" })).toBeVisible();
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), summary.getByRole("button", { name: "Rescan these pages" }).click()]);
  expect(chooser).toBeTruthy();
  await expect(page.getByTestId("scan-screen")).toBeVisible();
  await expect(summary).toHaveCount(0);
});

test("with no page number the summary names the day instead, and an apply that moved nothing shows no summary", async ({ page }) => {
  await seedMoved(page, "Post abholen", 1);
  await scanToday(page, [line("\u2022", "Post abholen")]);
  await applyButton(page).click();
  await expect(page.getByTestId("scan-summary-pages")).toContainText("Pages of");
  await page.getByTestId("scan-summary-close").click();
  await expect(page.getByTestId("scan-summary")).toHaveCount(0);

  app.ocr.setLines([headerLine(pinnedDay(0)), line("\u2022", "Etwas ganz Neues")]);
  const chooser = await openScan(page);
  await chooser.setFiles(photo);
  await applyButton(page).click();
  await expect(review(page)).toHaveCount(0);
  await expect(page.getByTestId("scan-summary")).toHaveCount(0);
});
