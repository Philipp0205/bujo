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

/** Every test starts from an empty log: all entries of the throwaway account go. */
test.afterEach(async ({ page }) => {
  await page.goto("about:blank");
  const response = await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedDay(-60)}&to=${pinnedDay(10)}`);
  for (const entry of (await response.json()).entries as Array<{ id: string }>) await page.request.delete(`${app.baseUrl}/api/entries/${entry.id}`);
});

const note = (page: Page) => page.getByTestId("sticky-note");
const title = (page: Page) => page.getByTestId("sticky-title");
const lines = (page: Page) => page.getByTestId("sticky-line");
const lineOf = (page: Page, text: string) => lines(page).filter({ hasText: text });
const input = (page: Page) => page.getByTestId("sticky-input");

async function seed(page: Page, date: string, type: string, text: string): Promise<string> {
  const response = await page.request.post(`${app.baseUrl}/api/entries`, { data: { date, type, title: text } });
  expect(response.status()).toBe(201);
  return (await response.json()).entry.id;
}

/** The entries of the days around the pinned today, as the server holds them. */
async function stored(page: Page): Promise<Array<{ title: string; type: string; date: string; onPaper: boolean }>> {
  const response = await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedDay(-60)}&to=${pinnedDay(10)}`);
  return (await response.json()).entries;
}

test("Today carries a tilted sticky note, 'to write down' with no count when nothing waits", async ({ page }) => {
  await page.goto(app.baseUrl);
  await expect(note(page)).toBeVisible();
  await expect(title(page)).toHaveText("to write down");
  await expect(lines(page)).toHaveCount(0);
  const transform = await note(page).evaluate((el) => getComputedStyle(el).transform);
  expect(transform).not.toBe("none");
});

test("capture lines from yesterday follow to Today with their bullet, until they are written", async ({ page }) => {
  await seed(page, pinnedDay(-1), "task", "Pick up parcel");
  await seed(page, pinnedDay(0), "event", "Call mum");
  await seed(page, pinnedDay(0), "note", "Idea for the garden");
  await page.goto(app.baseUrl);
  await expect(title(page)).toHaveText("to write down \u00b7 3");
  await expect(lines(page)).toHaveCount(3);
  await expect(lineOf(page, "Pick up parcel").getByTestId("sticky-bullet")).toHaveText("\u2022");
  await expect(lineOf(page, "Call mum").getByTestId("sticky-bullet")).toHaveText("\u25cb");
  await expect(lineOf(page, "Idea for the garden").getByTestId("sticky-bullet")).toHaveText("\u2013");
  await expect(lines(page).locator("[data-action=sticky-written]")).toHaveCount(3);
});

test("written strikes the line with an undo, the count falls, undo restores it, and a written line is gone after a reload", async ({ page }) => {
  await seed(page, pinnedDay(-1), "task", "Pick up parcel");
  await seed(page, pinnedDay(0), "task", "Order printer paper");
  await page.goto(app.baseUrl);
  await expect(title(page)).toHaveText("to write down \u00b7 2");

  const row = lineOf(page, "Order printer paper");
  await row.locator("[data-action=sticky-written]").click();
  await expect(row).toHaveAttribute("data-written", "true");
  await expect(row.getByTestId("sticky-text")).toHaveCSS("text-decoration-line", "line-through");
  await expect(row.locator("[data-action=sticky-undo]")).toHaveText("undo");
  await expect(title(page)).toHaveText("to write down \u00b7 1");
  expect((await stored(page)).find((e) => e.title === "Order printer paper")!.onPaper).toBe(true);

  await row.locator("[data-action=sticky-undo]").click();
  await expect(row).toHaveAttribute("data-written", "false");
  await expect(title(page)).toHaveText("to write down \u00b7 2");
  expect((await stored(page)).find((e) => e.title === "Order printer paper")!.onPaper).toBe(false);

  await row.locator("[data-action=sticky-written]").click();
  await expect(title(page)).toHaveText("to write down \u00b7 1");
  await page.reload();
  await expect(lines(page)).toHaveCount(1);
  await expect(lines(page).first()).toContainText("Pick up parcel");
});

test("copy all copies the lines that are not written yet", async ({ page }) => {
  await seed(page, pinnedDay(0), "task", "Pick up parcel");
  await seed(page, pinnedDay(0), "task", "Order printer paper");
  await page.goto(app.baseUrl);
  await lineOf(page, "Order printer paper").locator("[data-action=sticky-written]").click();
  await page.getByTestId("copy-all").click();
  expect(await page.evaluate(() => window.__copied)).toEqual(["\u2022 Pick up parcel"]);
  await expect(page.getByTestId("copied-toast")).toHaveText("Copied 1");
});

test("the app opens with the sticky note input focused, and a task, event and note can be jotted down", async ({ page }) => {
  await page.goto(app.baseUrl);
  await expect(input(page)).toBeFocused();
  await page.keyboard.type("Buy stamps");
  await page.keyboard.press("Enter");
  await expect(lineOf(page, "Buy stamps").getByTestId("sticky-bullet")).toHaveText("\u2022");
  await expect(input(page)).toHaveValue("");
  await expect(input(page)).toBeFocused();

  await page.getByTestId("sticky-type").selectOption("event");
  await input(page).fill("Dentist");
  await page.getByTestId("sticky-add").click();
  await page.getByTestId("sticky-type").selectOption("note");
  await input(page).fill("Parcel arrives tomorrow");
  await input(page).press("Enter");

  await expect(title(page)).toHaveText("to write down \u00b7 3");
  await expect(lineOf(page, "Dentist").getByTestId("sticky-bullet")).toHaveText("\u25cb");
  await expect(lineOf(page, "Parcel arrives tomorrow").getByTestId("sticky-bullet")).toHaveText("\u2013");
  expect((await stored(page)).map((e) => [e.title, e.type, e.date])).toEqual([
    ["Buy stamps", "task", pinnedDay(0)], ["Dentist", "event", pinnedDay(0)], ["Parcel arrives tomorrow", "note", pinnedDay(0)],
  ]);
});

test("a half typed line stays in the sticky note through a visit to another page", async ({ page }) => {
  await page.goto(app.baseUrl);
  await input(page).fill("Half a thought");
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Migrate", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Migrate", level: 1 })).toBeVisible();
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Today", exact: true }).click();
  await expect(input(page)).toHaveValue("Half a thought");
});

test("the Inbox link is gone from Today, Index and Migrate, and an old /?view=inbox address opens Today", async ({ page }) => {
  const bar = page.getByRole("navigation", { name: "Main" });
  await page.goto(app.baseUrl);
  await expect(page.getByRole("link", { name: "Inbox" })).toHaveCount(0);
  await bar.getByRole("button", { name: "Index", exact: true }).click();
  await expect(page.getByTestId("index-home")).toBeVisible();
  await expect(page.getByRole("link", { name: "Inbox" })).toHaveCount(0);
  await bar.getByRole("button", { name: "Migrate", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Migrate", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Inbox" })).toHaveCount(0);

  await page.goto(`${app.baseUrl}/?view=inbox`);
  await expect(note(page)).toBeVisible();
  await expect(page).toHaveURL(`${app.baseUrl}/`);
});

test("the sticky note is only on Today, not on another day's page", async ({ page }) => {
  await seed(page, pinnedDay(-1), "task", "Yesterday only");
  await page.goto(`${app.baseUrl}/?day=${pinnedDay(-1)}`);
  await expect(page.getByTestId("page-body")).toContainText("Yesterday only");
  await expect(note(page)).toHaveCount(0);
});
