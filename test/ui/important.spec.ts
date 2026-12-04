import { expect, test, type Page } from "@playwright/test";
import { pinClock, pinnedDay, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

/** The entries this spec made in its own throwaway database, removed after each test. */
const made: string[] = [];

test.afterEach(async ({ page }) => {
  for (const id of made.splice(0)) await page.request.delete(`${app.baseUrl}/api/entries/${id}`);
});

const today = () => pinnedDay(0);

/** A fake entry through the API with the page's session. Never a real list. */
async function seed(page: Page, title: string, important = false): Promise<void> {
  const response = await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: today(), type: "task", title, important } });
  expect(response.status()).toBe(201);
  made.push((await response.json()).entry.id);
}

const row = (page: Page, title: string) => page.locator(".paper-row", { hasText: title });
const marker = (page: Page, title: string) => row(page, title).locator(".paper-sym");

async function openLog(page: Page): Promise<void> {
  await page.goto(`${app.baseUrl}/journal`);
  await expect(page.getByRole("heading", { name: "Daily Log", level: 1 })).toBeVisible();
}

test("an important row shows a * in the margin before the bullet, off the left edge and clear of the title", async ({ page }) => {
  await seed(page, "Wichtig", true);
  await seed(page, "Gewohnt");
  await openLog(page);

  const star = row(page, "Wichtig").getByTestId("important-star");
  await expect(star).toBeVisible();
  await expect(row(page, "Gewohnt").getByTestId("important-star")).toHaveCount(0);
  const [s, bullet, title] = await Promise.all([star.boundingBox(), marker(page, "Wichtig").boundingBox(), row(page, "Wichtig").locator(".paper-title").boundingBox()]);
  expect(s!.x).toBeGreaterThanOrEqual(24);
  expect(s!.x + s!.width).toBeLessThanOrEqual(bullet!.x + bullet!.width / 2);
  expect(s!.x + s!.width).toBeLessThanOrEqual(title!.x);
});
