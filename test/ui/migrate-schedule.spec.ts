import { expect, test, type Page } from "@playwright/test";
import { pinClock, pinnedDay, pinnedLastDay, pinnedMonth, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

type Entry = { id: string; date: string; horizon: string; type: string; title: string; collectionId?: string | null };
type Trace = { entryId: string; date: string; horizon: string; kind: string; title: string };

/** Every test starts from an empty log: its entries and collections go (their traces go with them). */
test.afterEach(async ({ page }) => {
  const response = await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedDay(-3)}&to=${pinnedLastDay(5)}`);
  for (const entry of (await response.json()).entries as Array<{ id: string }>) await page.request.delete(`${app.baseUrl}/api/entries/${entry.id}`);
  const lists = await page.request.get(`${app.baseUrl}/api/collections`);
  for (const collection of (await lists.json()).collections as Array<{ id: string }>) await page.request.delete(`${app.baseUrl}/api/collections/${collection.id}`);
});

/** A fake entry through the API with the page's session. Never a real list. */
async function seed(page: Page, type: string, title: string): Promise<string> {
  const response = await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: pinnedDay(0), type, title } });
  expect(response.status()).toBe(201);
  return (await response.json()).entry.id as string;
}

/** The entries and traces the API holds from three days back through the sixth month. */
async function stored(page: Page): Promise<{ entries: Entry[]; traces: Trace[] }> {
  const response = await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedDay(-3)}&to=${pinnedLastDay(5)}&traces=1`);
  return response.json();
}

const row = (page: Page, title: string) => page.locator(".paper-row:not(.paper-trace)", { hasText: title });
const marker = (page: Page, title: string) => row(page, title).locator(".paper-sym");
const picker = (page: Page) => page.getByTestId("type-chooser");
const chooser = (page: Page) => page.getByTestId("move-chooser");
const traces = (page: Page) => page.getByTestId("trace-row");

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

/** A drag across a row with the mouse (negative dx is left). */
async function drag(page: Page, title: string, dx: number): Promise<void> {
  const box = (await row(page, title).boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y, { steps: 4 });
  await page.mouse.move(x + dx, y, { steps: 4 });
  await page.mouse.up();
}

test("the type picker has a labelled Move to tomorrow row under the types", async ({ page }) => {
  await seed(page, "task", "Morgen Probe");
  await seed(page, "done", "Schon fertig");
  await openLog(page);

  await hold(page, marker(page, "Morgen Probe"));
  const tomorrow = picker(page).getByTestId("move-tomorrow");
  await expect(tomorrow).toContainText("Move to tomorrow");
  const rows = await picker(page).locator(".type-option, .important-toggle, .collection-toggle").evaluateAll((nodes) => nodes.map((node) => node.className.split(" ")[0]));
  expect(rows[rows.length - 1]).toBe("collection-toggle");
  await page.mouse.click(5, 400);

  await hold(page, marker(page, "Schon fertig"));
  await expect(picker(page)).toBeVisible();
  await expect(picker(page).getByTestId("move-tomorrow")).toHaveCount(0);
});

test("Move to tomorrow: the same id on the next daily log as a plain task, with no mark and no trace", async ({ page }) => {
  const id = await seed(page, "scheduled", "Auf morgen");
  await openLog(page);
  await hold(page, marker(page, "Auf morgen"));
  await picker(page).getByTestId("move-tomorrow").click();

  await expect(row(page, "Auf morgen")).toHaveCount(0);
  await expect(traces(page)).toHaveCount(0);
  await expect.poll(async () => (await stored(page)).entries.map((entry) => entry.date)).toEqual([pinnedDay(1)]);
  const now = await stored(page);
  expect(now.entries[0]).toMatchObject({ id, date: pinnedDay(1), horizon: "day", type: "task" });
  expect(now.traces).toHaveLength(0);

  await page.goto(`${app.baseUrl}/?day=${pinnedDay(1)}`);
  await expect(row(page, "Auf morgen")).toHaveAttribute("data-type", "task");
  await expect(traces(page)).toHaveCount(0);
});

test("the type picker Moved and Scheduled, and both swipes, open the new choosers", async ({ page }) => {
  await seed(page, "task", "Wähle");
  await openLog(page);

  await hold(page, marker(page, "Wähle"));
  await picker(page).locator('[data-type="migrated"]').click();
  await expect(chooser(page)).toHaveAttribute("data-kind", "migrate");
  await expect(chooser(page).getByTestId("move-collection")).toBeVisible();
  await page.mouse.click(5, 400);
  await expect(chooser(page)).toHaveCount(0);

  await hold(page, marker(page, "Wähle"));
  await picker(page).locator('[data-type="scheduled"]').click();
  await expect(chooser(page)).toHaveAttribute("data-kind", "schedule");
  await expect(chooser(page).getByTestId("move-date")).toBeVisible();
  await page.mouse.click(5, 400);

  await drag(page, "Wähle", 140);
  await expect(chooser(page)).toHaveAttribute("data-kind", "migrate");
  await expect(chooser(page).locator("button")).toHaveCount(2);
  await page.mouse.click(5, 400);
  await drag(page, "Wähle", -140);
  await expect(chooser(page)).toHaveAttribute("data-kind", "schedule");
  await expect(chooser(page).locator(".move-chip")).toHaveCount(5);
  await page.mouse.click(5, 400);

  // Closing every chooser with no pick changed nothing.
  const now = await stored(page);
  expect(now.entries[0]).toMatchObject({ date: pinnedDay(0), horizon: "day", type: "task" });
  expect(now.traces).toHaveLength(0);
});

test("swipe right then the next monthly log: a month-task with a > trace; swipe left then a month: a future item with a < trace", async ({ page }) => {
  const a = await seed(page, "task", "Rechts weiter");
  const b = await seed(page, "task", "Links planen");
  await openLog(page);

  await drag(page, "Rechts weiter", 140);
  await chooser(page).locator(`[data-dest="month:${pinnedMonth(1)}"]`).click();
  await expect(traces(page)).toHaveCount(1);
  await drag(page, "Links planen", -140);
  await chooser(page).locator(`[data-dest="month:${pinnedMonth(2)}"]`).click();
  await expect(traces(page)).toHaveCount(2);

  const now = await stored(page);
  expect(now.entries.find((entry) => entry.id === a)).toMatchObject({ date: pinnedLastDay(1), horizon: "month-task", type: "task" });
  expect(now.entries.find((entry) => entry.id === b)).toMatchObject({ date: pinnedLastDay(2), horizon: "future", type: "task" });
  expect(now.traces.map((trace) => [trace.entryId, trace.kind]).sort()).toEqual([[a, "migrated"], [b, "scheduled"]].sort());
});

test("swipe right then a collection: the collection chooser opens, a pick files the task and leaves a > trace", async ({ page }) => {
  const collection = (await (await page.request.post(`${app.baseUrl}/api/collections`, { data: { name: "Filme" } })).json()).collection.id as string;
  const id = await seed(page, "task", "Film sehen");
  await openLog(page);

  await drag(page, "Film sehen", 140);
  await chooser(page).getByTestId("move-collection").click();
  await expect(chooser(page)).toHaveCount(0);
  await expect(page.getByTestId("collection-chooser")).toBeVisible();
  await page.getByTestId("collection-choice").filter({ hasText: "Filme" }).click();

  await expect(row(page, "Film sehen")).toHaveCount(0);
  await expect(traces(page)).toHaveCount(1);
  await expect(traces(page)).toHaveAttribute("data-trace", "migrated");
  const filed = await (await page.request.get(`${app.baseUrl}/api/entries?collection=${collection}`)).json();
  expect(filed.entries).toMatchObject([{ id, type: "task", collectionId: collection }]);
});

test("a tap on the veil of the collection chooser files nothing and leaves no trace", async ({ page }) => {
  await page.request.post(`${app.baseUrl}/api/collections`, { data: { name: "Leer" } });
  const id = await seed(page, "task", "Bleibt liegen");
  await openLog(page);

  await drag(page, "Bleibt liegen", 140);
  await chooser(page).getByTestId("move-collection").click();
  await expect(page.getByTestId("collection-chooser")).toBeVisible();
  await page.mouse.click(5, 400);
  await expect(page.getByTestId("collection-chooser")).toHaveCount(0);
  await expect(row(page, "Bleibt liegen")).toHaveCount(1);
  const now = await stored(page);
  expect(now.entries).toMatchObject([{ id, date: pinnedDay(0), type: "task", collectionId: null }]);
  expect(now.traces).toHaveLength(0);
});

test("a long press on the title still selects and the select bar is unchanged", async ({ page }) => {
  await seed(page, "task", "Auswahl");
  await openLog(page);
  await hold(page, row(page, "Auswahl").locator(".paper-title"));
  await expect(row(page, "Auswahl").getByTestId("select-check")).toHaveAttribute("data-checked", "true");
  await expect(page.getByTestId("select-bar")).toBeVisible();
  await expect(page.getByTestId("select-bar").getByRole("button", { name: /tomorrow/i })).toHaveCount(0);
  await expect(chooser(page)).toHaveCount(0);
});
