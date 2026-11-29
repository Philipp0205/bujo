import { expect, test, type Page } from "@playwright/test";
import { line } from "../fake-ocr.ts";
import { openDetails, pinClock, pinnedDay, pinnedLastDay, pinnedMonth, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";
import { openScan } from "./scan-helpers.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

const made: string[] = [];

test.afterEach(async ({ page }) => {
  for (const id of made.splice(0)) await page.request.delete(`${app.baseUrl}/api/entries/${id}`);
});

const today = () => pinnedDay(0);

type Saved = { id: string; type: string; agent: boolean; title: string; date: string };

/** A fake entry through the API with the page's session. Never a real list. */
async function seed(page: Page, title: string, agent: boolean, type = "task"): Promise<string> {
  const response = await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: today(), type, title, agent } });
  expect(response.status()).toBe(201);
  const id: string = (await response.json()).entry.id;
  made.push(id);
  return id;
}

/** The entries the API holds for a window of days around today that carry the word. */
async function saved(page: Page, word: string): Promise<Saved[]> {
  const response = await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedDay(-10)}&to=${pinnedDay(45)}`);
  const entries = (await response.json()).entries as Saved[];
  for (const entry of entries) if (entry.title.includes(word) && !made.includes(entry.id)) made.push(entry.id);
  return entries.filter((entry) => entry.title.includes(word));
}

const row = (page: Page, title: string) => page.locator(".paper-row", { hasText: title });
const marker = (page: Page, title: string) => row(page, title).locator(".paper-sym");
const glyph = (page: Page, title: string) => row(page, title).locator(".paper-sym svg.ink-bullet");
const picker = (page: Page) => page.getByTestId("type-chooser");
const option = (page: Page, type: string) => picker(page).locator(`.type-option[data-type="${type}"]`);

async function openLog(page: Page): Promise<void> {
  await page.goto(app.baseUrl);
  await expect(page.getByRole("heading", { name: "Daily Log", level: 1 })).toBeVisible();
  await page.waitForFunction(() => !!document.querySelector(".paper-add"));
}

/** A long press with the mouse on a locator: press, hold past the hold time, release. */
async function hold(page: Page, target: ReturnType<typeof marker>): Promise<void> {
  const box = (await target.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(650);
  await page.mouse.up();
}

test("an agent task seeded through the API draws the ^ and is named an agent task, a plain task keeps its dot", async ({ page }) => {
  await seed(page, "Agent eins", true);
  await seed(page, "Plain eins", false);
  await openLog(page);

  await expect(glyph(page, "Agent eins")).toHaveAttribute("data-glyph", "agent");
  expect(await glyph(page, "Agent eins").locator("path").count()).toBe(2);
  await expect(row(page, "Agent eins")).toHaveAttribute("data-type", "task");
  await expect(row(page, "Agent eins")).toHaveAttribute("data-agent", "true");
  await expect(marker(page, "Agent eins")).toHaveAttribute("aria-label", "Mark agent task as done");
  await expect(glyph(page, "Plain eins")).toHaveAttribute("data-glyph", "task");
  await expect(row(page, "Plain eins")).not.toHaveAttribute("data-agent", "true");
});

test("an agent task that is important keeps both marks", async ({ page }) => {
  const response = await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: today(), type: "task", title: "Agent wichtig", agent: true, important: true } });
  made.push((await response.json()).entry.id);
  await openLog(page);
  await expect(glyph(page, "Agent wichtig")).toHaveAttribute("data-glyph", "agent");
  await expect(row(page, "Agent wichtig").getByTestId("important-star")).toBeVisible();
});

test("the long-press picker offers Agent next to Task, presses Agent on an agent task, and a pick persists after a reload", async ({ page }) => {
  const id = await seed(page, "Picker eins", true);
  await openLog(page);

  await hold(page, marker(page, "Picker eins"));
  await expect(picker(page)).toBeVisible();
  await expect(option(page, "agent")).toHaveAttribute("aria-pressed", "true");
  await expect(option(page, "task")).toHaveAttribute("aria-pressed", "false");
  await expect(option(page, "agent").locator("use")).toHaveAttribute("href", "#g-agent");

  await option(page, "task").click();
  await expect(glyph(page, "Picker eins")).toHaveAttribute("data-glyph", "task");
  await expect.poll(async () => (await saved(page, "Picker eins"))[0].agent).toBe(false);
  await page.reload();
  await page.waitForFunction(() => !!document.querySelector(".paper-add"));
  await expect(glyph(page, "Picker eins")).toHaveAttribute("data-glyph", "task");

  await hold(page, marker(page, "Picker eins"));
  await option(page, "agent").click();
  await expect(glyph(page, "Picker eins")).toHaveAttribute("data-glyph", "agent");
  await expect.poll(async () => (await saved(page, "Picker eins"))[0].agent).toBe(true);
  await page.reload();
  await page.waitForFunction(() => !!document.querySelector(".paper-add"));
  await expect(glyph(page, "Picker eins")).toHaveAttribute("data-glyph", "agent");
  expect((await saved(page, "Picker eins"))[0]).toMatchObject({ id, type: "task", agent: true });
});

test("a new line written with the Agent type from the rapid-log marker is saved as an agent task", async ({ page }) => {
  await page.goto(app.baseUrl);
  await page.locator("[data-action=add-entry]").click();
  await page.keyboard.type("Agent neu");
  const typeMarker = page.getByTestId("type-marker");
  await typeMarker.click();
  await option(page, "agent").click();
  await expect(typeMarker.locator("use")).toHaveAttribute("href", "#g-agent");
  await expect(typeMarker).toHaveAccessibleName("Entry type: Agent");
  await page.keyboard.press("Enter");

  await expect(glyph(page, "Agent neu")).toHaveAttribute("data-glyph", "agent");
  await expect.poll(async () => (await saved(page, "Agent neu"))[0]?.agent).toBe(true);
  expect((await saved(page, "Agent neu"))[0].type).toBe("task");
  await page.reload();
  await page.waitForFunction(() => !!document.querySelector(".paper-add"));
  await expect(glyph(page, "Agent neu")).toHaveAttribute("data-glyph", "agent");
});

test("the inline editor of a saved task can switch it to Agent, and the flag is saved", async ({ page }) => {
  await seed(page, "Inline eins", false);
  await openLog(page);
  await row(page, "Inline eins").locator(".paper-open").click();
  const sheetMarker = page.getByTestId("type-marker");
  await expect(sheetMarker).toHaveAccessibleName("Entry type: Task");
  await sheetMarker.click();
  await option(page, "agent").click();
  await page.keyboard.press("Enter");

  await expect(glyph(page, "Inline eins")).toHaveAttribute("data-glyph", "agent");
  await expect.poll(async () => (await saved(page, "Inline eins"))[0].agent).toBe(true);
});

test("the details sheet type grid has Agent, presses it for an agent task, and saving a change of kind sets the flag", async ({ page }) => {
  await seed(page, "Sheet eins", true);
  await openLog(page);
  await openDetails(page, "Sheet eins");

  const sheet = page.getByRole("dialog");
  await expect(sheet.locator(".type-btn[data-type='agent']")).toHaveAttribute("aria-pressed", "true");
  await expect(sheet.locator(".type-btn[data-type='task']")).toHaveAttribute("aria-pressed", "false");
  await sheet.locator(".type-btn[data-type='task']").click();
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  await expect(glyph(page, "Sheet eins")).toHaveAttribute("data-glyph", "task");
  await expect.poll(async () => (await saved(page, "Sheet eins"))[0].agent).toBe(false);
});

test("marking an agent task done draws the x and keeps the flag, and toggling back shows the ^ again", async ({ page }) => {
  await seed(page, "Agent fertig", true);
  await openLog(page);

  await marker(page, "Agent fertig").click();
  await expect(row(page, "Agent fertig")).toHaveAttribute("data-type", "done");
  await expect(glyph(page, "Agent fertig")).toHaveAttribute("data-glyph", "done");
  await expect.poll(async () => (await saved(page, "Agent fertig"))[0].type).toBe("done");
  expect((await saved(page, "Agent fertig"))[0].agent).toBe(true);

  await page.reload();
  await page.waitForFunction(() => !!document.querySelector(".paper-add"));
  await expect(glyph(page, "Agent fertig")).toHaveAttribute("data-glyph", "done");

  await marker(page, "Agent fertig").click();
  await expect(glyph(page, "Agent fertig")).toHaveAttribute("data-glyph", "agent");
  await expect(marker(page, "Agent fertig")).toHaveAttribute("aria-label", "Mark agent task as done");
  await expect.poll(async () => (await saved(page, "Agent fertig"))[0].type).toBe("task");
  expect((await saved(page, "Agent fertig"))[0].agent).toBe(true);
});

test("moving an agent task keeps its id, leaves a trace and the moved entry is still an agent task", async ({ page }) => {
  const id = await seed(page, "Agent wandert", true);
  await openLog(page);

  await hold(page, marker(page, "Agent wandert"));
  await option(page, "migrated").click();
  const chooser = page.getByTestId("move-chooser");
  await expect(chooser).toHaveAttribute("data-kind", "migrate");
  await chooser.locator(`[data-dest="month:${pinnedMonth(1)}"]`).click();
  await expect(page.getByTestId("trace-row")).toHaveAttribute("data-trace", "migrated");

  await expect.poll(async () => {
    const response = await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedDay(0)}&to=${pinnedLastDay(1)}`);
    return ((await response.json()).entries as Array<{ id: string; date: string; horizon: string; type: string; agent: boolean }>).find((entry) => entry.id === id);
  }).toMatchObject({ id, date: pinnedLastDay(1), horizon: "month-task", type: "task", agent: true });
});

// A 1x1 PNG. The fake OCR service ignores the pixels and answers the lines the test sets.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("a scanned ^ line is an agent task in the review, can be switched in its type picker, and applies as an agent task", async ({ page }) => {
  app.ocr.failWith(0);
  app.ocr.delay(0);
  const iso = today();
  app.ocr.setLines([line("none", `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`, 0.9), line("^", "Scan agent", 0.9), line("•", "Scan plain", 0.9)]);
  await page.goto(app.baseUrl);
  const chooser = await openScan(page);
  await chooser.setFiles({ name: "page.png", mimeType: "image/png", buffer: PNG });
  const review = page.getByTestId("scan-review");
  await expect(review).toBeVisible();
  const scanRow = (index: number) => review.locator(".scan-row").nth(index);
  const select = (index: number) => scanRow(index).locator('[data-field="type"]');
  await expect(select(0)).toHaveValue("agent");
  await expect(select(1)).toHaveValue("task");
  await expect(select(0).locator("option")).toHaveText(["Task", "Agent", "Note", "Event", "Done", "Moved", "Scheduled", "Dropped"]);
  await select(1).selectOption("agent");
  await expect(scanRow(1).locator(".scan-glyph use")).toHaveAttribute("href", "#g-agent");
  await review.locator("[data-action=apply]").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await expect(glyph(page, "Scan agent")).toHaveAttribute("data-glyph", "agent");
  await expect(glyph(page, "Scan plain")).toHaveAttribute("data-glyph", "agent");
  expect((await saved(page, "Scan agent"))[0]).toMatchObject({ type: "task", agent: true });
});
