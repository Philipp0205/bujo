import { expect, test, type Page } from "@playwright/test";
import { pinClock, pinnedDay, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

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
    window.__copied = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: (text: string) => (window.__copied.push(text), Promise.resolve()), readText: () => Promise.resolve("") },
    });
  });
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

/** Every test starts from an empty log: all entries of the throwaway account go. The page is left first, so a line still waiting in its queue cannot be sent after the cleanup. */
test.afterEach(async ({ page }) => {
  await page.goto("about:blank");
  await page.context().setOffline(false);
  const response = await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedDay(-60)}&to=${pinnedDay(10)}`);
  for (const entry of (await response.json()).entries as Array<{ id: string }>) await page.request.delete(`${app.baseUrl}/api/entries/${entry.id}`);
});

const rows = (page: Page) => page.getByTestId("inbox-row");
const rowOf = (page: Page, title: string) => rows(page).filter({ hasText: title });
const pendingMarks = (page: Page) => page.getByTestId("inbox-pending");
const QUEUE_KEY = "bujo-inbox-queue";

/** The titles the server holds, so a duplicate shows up as a second one. */
async function serverTitles(page: Page): Promise<string[]> {
  const response = await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedDay(-60)}&to=${pinnedDay(10)}`);
  return ((await response.json()).entries as Array<{ title: string }>).map((entry) => entry.title);
}

/** The lines waiting in the offline queue of the page. */
const queued = (page: Page): Promise<number> => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "[]").length, QUEUE_KEY);

/** Opens the Inbox online, so its scripts are in the page before the connection goes (the service worker is blocked in tests). */
async function openInbox(page: Page): Promise<void> {
  await page.goto(`${app.baseUrl}/?view=inbox`);
  await expect(page.getByTestId("inbox-page")).toBeVisible();
  await expect(page.getByTestId("inbox-sub")).toHaveText("Nothing left to write down");
}

async function typeLine(page: Page, text: string): Promise<void> {
  await page.getByTestId("inbox-add-input").fill(text);
  await page.getByTestId("inbox-add").click();
}

test("offline, an added line shows at once as pending, counts in the list, and has only Delete", async ({ page }) => {
  await openInbox(page);
  await page.context().setOffline(true);
  await typeLine(page, "Brot kaufen");

  await expect(rows(page)).toHaveCount(1);
  await expect(rowOf(page, "Brot kaufen").getByTestId("inbox-pending")).toHaveText("not synced yet");
  await expect(page.getByTestId("inbox-sub")).toHaveText("1 entry to write down");
  await expect(page.getByTestId("inbox-add-input")).toHaveValue("");
  const row = rowOf(page, "Brot kaufen");
  await expect(row.locator("[data-action=inbox-delete]")).toHaveCount(1);
  await expect(row.locator("[data-action=inbox-edit]")).toHaveCount(0);
  await expect(row.locator("[data-action=mark-written]")).toHaveCount(0);
  expect(await queued(page)).toBe(1);
});

test("going online sends the queued line once and it becomes a normal row without a second one", async ({ page }) => {
  await openInbox(page);
  await page.context().setOffline(true);
  await typeLine(page, "Brot kaufen");
  await expect(pendingMarks(page)).toHaveCount(1);

  await page.context().setOffline(false);
  await expect(pendingMarks(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(1);
  await expect(rowOf(page, "Brot kaufen").locator("[data-action=mark-written]")).toHaveCount(1);
  expect(await serverTitles(page)).toEqual(["Brot kaufen"]);
  expect(await queued(page)).toBe(0);
});

test("a delete of a pending line drops it from the queue and nothing reaches the server", async ({ page }) => {
  await openInbox(page);
  await page.context().setOffline(true);
  await typeLine(page, "Doch nicht");
  await rowOf(page, "Doch nicht").locator("[data-action=inbox-delete]").click();
  await expect(rows(page)).toHaveCount(0);
  expect(await queued(page)).toBe(0);
  await page.context().setOffline(false);
  expect(await serverTitles(page)).toEqual([]);
});

test("a request whose answer is lost is retried with the same id: the server holds one entry", async ({ page }) => {
  await openInbox(page);
  let lost = 0;
  await page.route("**/api/entries", async (route) => {
    if (route.request().method() !== "POST" || lost > 0) return route.continue();
    lost += 1;
    await route.fetch();
    return route.abort("failed");
  });
  await typeLine(page, "Einmal nur");
  await expect(pendingMarks(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(1);
  expect(lost).toBe(1);
  expect(await serverTitles(page)).toEqual(["Einmal nur"]);
  expect(await queued(page)).toBe(0);
});

test("a reload in the middle of a send never adds the line twice", async ({ page }) => {
  await openInbox(page);
  await page.context().setOffline(true);
  await typeLine(page, "Mitten im Senden");
  await expect(pendingMarks(page)).toHaveCount(1);

  // Back online, but the answer of the send is lost: the server has the line, the phone does not know.
  let lose = true;
  await page.route("**/api/entries", async (route) => {
    if (route.request().method() !== "POST" || !lose) return route.continue();
    await route.fetch();
    return route.abort("failed");
  });
  await page.context().setOffline(false);
  await expect.poll(() => serverTitles(page)).toEqual(["Mitten im Senden"]);
  expect(await queued(page)).toBe(1);

  lose = false;
  await page.reload();
  await expect(pendingMarks(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(1);
  await expect.poll(() => queued(page)).toBe(0);
  expect(await serverTitles(page)).toEqual(["Mitten im Senden"]);
});

test("a failing server (500) queues the line, and it is sent when the server answers again", async ({ page }) => {
  await openInbox(page);
  await page.route("**/api/entries", (route) => (route.request().method() === "POST" ? route.fulfill({ status: 500, json: { error: "boom" } }) : route.continue()));
  await typeLine(page, "Server krank");
  await expect(rowOf(page, "Server krank").getByTestId("inbox-pending")).toBeVisible();
  expect(await queued(page)).toBe(1);

  await page.unroute("**/api/entries");
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(pendingMarks(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(1);
  expect(await serverTitles(page)).toEqual(["Server krank"]);
});

test("reopening the Inbox sends what waits", async ({ page }) => {
  await openInbox(page);
  await page.route("**/api/entries", (route) => (route.request().method() === "POST" ? route.fulfill({ status: 503, json: { error: "down" } }) : route.continue()));
  await typeLine(page, "Beim Öffnen");
  await expect(pendingMarks(page)).toHaveCount(1);
  await page.unroute("**/api/entries");

  await page.reload();
  await expect(pendingMarks(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(1);
  expect(await serverTitles(page)).toEqual(["Beim Öffnen"]);
});

test("lines wait and send in the order they were added", async ({ page }) => {
  await openInbox(page);
  await page.context().setOffline(true);
  await typeLine(page, "Erste");
  await expect(rows(page)).toHaveCount(1);
  await typeLine(page, "Zweite");
  await expect(rows(page).locator(".paper-title")).toHaveText(["Erste", "Zweite"]);
  await page.context().setOffline(false);
  await expect(pendingMarks(page)).toHaveCount(0);
  await expect(rows(page).locator(".paper-title")).toHaveText(["Erste", "Zweite"]);
  expect(await serverTitles(page)).toEqual(["Erste", "Zweite"]);
});

test("Copy all includes a pending line next to a synced one", async ({ page }) => {
  const seeded = await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: pinnedDay(0), type: "task", title: "Schon da" } });
  expect(seeded.status()).toBe(201);
  await page.goto(`${app.baseUrl}/?view=inbox`);
  await expect(rows(page)).toHaveCount(1);
  await page.context().setOffline(true);
  await typeLine(page, "Nur offline");
  await expect(rows(page)).toHaveCount(2);
  await expect(page.getByTestId("inbox-sub")).toHaveText("2 entries to write down");

  await page.getByTestId("copy-all").click();
  expect(await page.evaluate(() => window.__copied)).toEqual(["\u2022 Schon da\n\u2022 Nur offline"]);
  await expect(page.getByTestId("copied-toast")).toHaveText("Copied 2");
});

test("a refusal (400) is not queued: the line stays in the field and the failure is said", async ({ page }) => {
  await openInbox(page);
  await page.route("**/api/entries", (route) => (route.request().method() === "POST" ? route.fulfill({ status: 400, json: { error: "title is too long" } }) : route.continue()));
  await typeLine(page, "Zu lang");
  await expect(page.getByTestId("copy-failed-toast")).toHaveText("Could not add it. Try again.");
  await expect(page.getByTestId("inbox-add-input")).toHaveValue("Zu lang");
  await expect(rows(page)).toHaveCount(0);
  expect(await queued(page)).toBe(0);
});
