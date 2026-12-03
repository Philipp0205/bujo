import { expect, test, type Page } from "@playwright/test";
import { pinClock, pinnedDay, pinnedLastDay, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();
const day = pinnedDay;

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

/** Every test starts from an empty log: all entries of the throwaway account go. */
test.afterEach(async ({ page }) => {
  const response = await page.request.get(`${app.baseUrl}/api/entries?from=${day(-40)}&to=${pinnedLastDay(3)}`);
  for (const entry of (await response.json()).entries as Array<{ id: string }>) await page.request.delete(`${app.baseUrl}/api/entries/${entry.id}`);
});

/** A fake task created 12 days back, then moved forward `times` times with a "migrated" trace (still before today). */
async function seedMigrated(page: Page, title: string, times: number): Promise<void> {
  const made = await page.request.post(`${app.baseUrl}/api/entries`, { data: { type: "task", date: day(-12), title } });
  expect(made.status()).toBe(201);
  const id = (await made.json()).entry.id as string;
  for (let step = 1; step <= times; step++) {
    const moved = await page.request.patch(`${app.baseUrl}/api/entries/${id}`, { data: { date: day(-12 + step * 3), trace: "migrated" } });
    expect(moved.status()).toBe(200);
  }
}

/** Opens the review on the one open task. */
async function openReview(page: Page): Promise<void> {
  await page.goto(`${app.baseUrl}/`);
  await page.waitForFunction(() => !!document.querySelector(".paper-add"));
  await page.getByTestId("migrate-open").click();
  await expect(page.getByTestId("migrate-review")).toBeVisible();
}

test("a task migrated twice says so, with no hint yet", async ({ page }) => {
  await seedMigrated(page, "Zweimal verschoben", 2);
  await openReview(page);
  await expect(page.getByTestId("migrate-item")).toHaveText("Zweimal verschoben");
  await expect(page.getByTestId("migrate-moved")).toHaveText("Moved 2 times before");
  await expect(page.getByTestId("migrate-moved-hint")).toHaveCount(0);
});

test("a task migrated three times also gets the hint", async ({ page }) => {
  await seedMigrated(page, "Dreimal verschoben", 3);
  await openReview(page);
  await expect(page.getByTestId("migrate-moved")).toHaveText("Moved 3 times before");
  await expect(page.getByTestId("migrate-moved-hint")).toHaveText("Still worth doing? Monthly, Future or Drop may fit better.");
  await expect(page.getByTestId("migrate-daily")).toBeEnabled();
});

test("a task migrated once says 1 time, and a task never migrated shows neither line", async ({ page }) => {
  await seedMigrated(page, "Einmal verschoben", 1);
  await openReview(page);
  await expect(page.getByTestId("migrate-moved")).toHaveText("Moved 1 time before");
  await page.getByTestId("migrate-review").locator("[data-action=migrate-close]").click();
  await expect(page.getByTestId("migrate-review")).toHaveCount(0);
  await page.request.delete(`${app.baseUrl}/api/entries/${(await (await page.request.get(`${app.baseUrl}/api/entries?openBefore=${day(0)}`)).json()).entries[0].id}`);

  await seedMigrated(page, "Nie verschoben", 0);
  await openReview(page);
  await expect(page.getByTestId("migrate-item")).toHaveText("Nie verschoben");
  await expect(page.getByTestId("migrate-moved")).toHaveCount(0);
  await expect(page.getByTestId("migrate-moved-hint")).toHaveCount(0);
});
