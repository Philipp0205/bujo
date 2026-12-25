import { expect, test, type Page } from "@playwright/test";
import { pinClock, pinnedDay, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

test.afterEach(async ({ page }) => {
  const response = await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedDay(-60)}&to=${pinnedDay(10)}`);
  for (const entry of (await response.json()).entries as Array<{ id: string }>) await page.request.delete(`${app.baseUrl}/api/entries/${entry.id}`);
});

/** Four open tasks on paper: today, yesterday and two older ones. */
async function seed(page: Page): Promise<string[]> {
  const ids: string[] = [];
  for (const [title, day] of [["eins heute", 0], ["zwei gestern", -1], ["drei alt", -9], ["vier alt", -20]] as const) {
    const made = await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: pinnedDay(day), type: "task", title } });
    const id = (await made.json()).entry.id as string;
    await page.request.post(`${app.baseUrl}/api/entries/${id}/written`);
    ids.push(id);
  }
  return ids;
}

const rowOf = (page: Page, title: string) => page.getByTestId("open-row").filter({ hasText: title });
const bullet = (page: Page, title: string) => rowOf(page, title).getByTestId("migrate-bullet");
const group = (page: Page, key: string) => page.getByTestId("write-group").and(page.locator(`[data-group=${key}]`));

/** The open entries as the server sees them: id, type and title, for the "nothing changed" checks. */
async function serverOpen(page: Page): Promise<unknown> {
  const response = await page.request.get(`${app.baseUrl}/api/open?today=${pinnedDay(0)}`);
  return (await response.json()).entries.map((e: { id: string; type: string; title: string }) => [e.id, e.type, e.title]);
}

test("the Migrate tab says Migrate, not Open", async ({ page }) => {
  await seed(page);
  await page.goto(`${app.baseUrl}/open`);
  await expect(page.getByRole("heading", { name: "Migrate", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Open", level: 1 })).toHaveCount(0);
  await expect(page.getByTestId("open-row")).toHaveCount(4);
});

test("tapping a bullet cycles open, x, >, <, open and never changes the entry", async ({ page }) => {
  await seed(page);
  const before = await serverOpen(page);
  await page.goto(`${app.baseUrl}/open`);
  const target = bullet(page, "zwei gestern");
  expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await expect(target).toHaveAttribute("data-plan", "open");
  for (const mark of ["x", ">", "<", "open", "x"]) {
    await target.click();
    await expect(target).toHaveAttribute("data-plan", mark);
  }
  expect(await serverOpen(page)).toEqual(before);
  const listed = await (await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedDay(-60)}&to=${pinnedDay(10)}`)).json();
  expect(listed.entries.every((e: { type: string }) => e.type === "task")).toBe(true);
});

test("All open to > marks the rest, skips marked ones, and Undo puts the plans back", async ({ page }) => {
  await seed(page);
  await page.goto(`${app.baseUrl}/open`);
  await bullet(page, "eins heute").click();
  await page.getByTestId("migrate-all").click();
  await expect(bullet(page, "eins heute")).toHaveAttribute("data-plan", "x");
  for (const title of ["zwei gestern", "drei alt", "vier alt"]) await expect(bullet(page, title)).toHaveAttribute("data-plan", ">");
  await expect(page.getByTestId("migrate-all")).toBeDisabled();
  await page.getByTestId("undo-toast").getByRole("button", { name: "Undo" }).click();
  await expect(bullet(page, "eins heute")).toHaveAttribute("data-plan", "x");
  for (const title of ["zwei gestern", "drei alt", "vier alt"]) await expect(bullet(page, title)).toHaveAttribute("data-plan", "open");
  await expect(page.getByTestId("migrate-all")).toBeEnabled();
});

test("Write down groups the plans by target and shows only groups with a plan", async ({ page }) => {
  await seed(page);
  await page.goto(`${app.baseUrl}/open`);
  await expect(page.getByTestId("write-down")).toHaveCount(0);
  await bullet(page, "eins heute").click();
  await bullet(page, "zwei gestern").click();
  await bullet(page, "zwei gestern").click();
  await bullet(page, "drei alt").click();
  await bullet(page, "drei alt").click();
  await bullet(page, "drei alt").click();
  await bullet(page, "vier alt").click();
  await bullet(page, "vier alt").click();
  await bullet(page, "vier alt").click();
  await expect(page.getByTestId("write-group").locator(".write-head")).toHaveText(["Tomorrow\u2019s daily", "The future log", "Cross off"]);
  await expect(group(page, "tomorrow")).toContainText("zwei gestern");
  await expect(group(page, "future")).toContainText("December 2026");
  await expect(group(page, "future")).toContainText("drei alt");
  await expect(group(page, "done")).toContainText("eins heute");

  await rowOf(page, "zwei gestern").getByTestId("migrate-target").click();
  await expect(group(page, "month")).toContainText("zwei gestern");
  await expect(group(page, "tomorrow")).toHaveCount(0);
  for (let n = 0; n < 3; n += 1) await rowOf(page, "drei alt").getByTestId("migrate-target").click();
  await expect(group(page, "tasks")).toContainText("drei alt");
  await expect(group(page, "future")).toContainText("vier alt");
  await expect(page.getByTestId("write-group").locator(".write-head")).toHaveText(["The monthly", "The future log", "Tasks / calendar", "Cross off"]);
});

test("plans survive a reload and do not change /api/open", async ({ page }) => {
  await seed(page);
  const before = await serverOpen(page);
  await page.goto(`${app.baseUrl}/open`);
  await bullet(page, "eins heute").click();
  await bullet(page, "drei alt").click();
  await bullet(page, "drei alt").click();
  await page.reload();
  await expect(bullet(page, "eins heute")).toHaveAttribute("data-plan", "x");
  await expect(bullet(page, "drei alt")).toHaveAttribute("data-plan", ">");
  await expect(bullet(page, "vier alt")).toHaveAttribute("data-plan", "open");
  await expect(group(page, "tomorrow")).toContainText("drei alt");
  expect(await serverOpen(page)).toEqual(before);
});

test("a plan for an entry that is no longer open is cleaned up", async ({ page }) => {
  const ids = await seed(page);
  await page.goto(`${app.baseUrl}/open`);
  await bullet(page, "eins heute").click();
  await bullet(page, "zwei gestern").click();
  await page.request.patch(`${app.baseUrl}/api/entries/${ids[0]}`, { data: { type: "done" } });
  await page.reload();
  await expect(rowOf(page, "eins heute")).toHaveCount(0);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("bujo-migrate-plans") || "{}"));
  expect(Object.keys(stored)).toEqual([ids[1]]);
});
