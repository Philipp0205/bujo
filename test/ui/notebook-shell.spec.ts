import { expect, test, type Page } from "@playwright/test";
import { pinClock, pinnedDay, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await app.signIn(page);
  await pinClock(page);
  // The install banner and the what's new sheet would sit over the page, so both are out of the way before any page script runs.
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
  // Yesterday needs an entry to be a page of its own.
  const made = await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: pinnedDay(-1), type: "task", title: "Shell yesterday" } });
  expect(made.status()).toBe(201);
});

/** The pages are the days that have entries, so every test leaves an empty log. */
test.afterEach(async ({ page }) => {
  const response = await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedDay(-6)}&to=${pinnedDay(40)}`);
  for (const entry of (await response.json()).entries as Array<{ id: string }>) await page.request.delete(`${app.baseUrl}/api/entries/${entry.id}`);
});

const input = (page: Page) => page.getByTestId("daily-add-input");
const ribbon = (page: Page) => page.getByTestId("notebook-ribbon");

test("the app opens on today with the capture input focused", async ({ page }) => {
  await page.goto(`${app.baseUrl}/`);
  await expect(input(page)).toBeFocused();
});

test("a link to another day does not focus the capture input", async ({ page }) => {
  await page.goto(`${app.baseUrl}/journal?day=${pinnedDay(-1)}`);
  await expect(page.getByTestId("page-date")).toBeEnabled();
  await expect(input(page)).toBeVisible();
  await expect(input(page)).not.toBeFocused();
});

test("the Open tab on a cold start does not focus the daily input", async ({ page }) => {
  await page.goto(`${app.baseUrl}/open`);
  await expect(page.getByTestId("open-title")).toBeVisible();
  await expect(input(page)).toHaveCount(0);
});

test("a long day keeps the page where it is instead of scrolling to the capture input", async ({ page }) => {
  for (let i = 1; i <= 30; i++) await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: pinnedDay(0), type: "task", title: `Zeile ${i}` } });
  await page.goto(`${app.baseUrl}/`);
  await expect(page.locator(".paper-row", { hasText: "Zeile 30" })).toBeAttached();
  await expect(input(page)).not.toBeFocused();
  expect(await page.locator("#log").evaluate((el) => el.scrollTop)).toBe(0);
});

test("the ribbon hangs on today and not on another day", async ({ page }) => {
  await page.goto(`${app.baseUrl}/`);
  await expect(ribbon(page)).toBeVisible();
  await page.getByTestId("page-prev").click();
  await expect(page.getByTestId("page-date")).toContainText("14");
  await expect(ribbon(page)).toHaveCount(0);
});

test("the ribbon covers no control of the header", async ({ page }) => {
  await page.goto(`${app.baseUrl}/`);
  const band = (await ribbon(page).boundingBox())!;
  for (const id of ["open-settings", "page-prev", "page-next", "page-date"]) {
    const box = (await page.getByTestId(id).boundingBox())!;
    const apart = band.x + band.width <= box.x || box.x + box.width <= band.x || band.y + band.height <= box.y || box.y + box.height <= band.y;
    expect(apart, `${id} is clear of the ribbon`).toBe(true);
  }
});

test("the page sits inset between cover edges and page edges", async ({ page }) => {
  await page.goto(`${app.baseUrl}/`);
  const width = page.viewportSize()!.width;
  for (const id of ["frame-cover-left", "frame-cover-right", "frame-edges-left", "frame-edges-right"]) await expect(page.getByTestId(id)).toBeVisible();
  const cover = (await page.getByTestId("frame-cover-left").boundingBox())!;
  expect(cover.x).toBe(0);
  expect(cover.width).toBeGreaterThanOrEqual(5);
  const sheet = (await page.getByTestId("frame-page").boundingBox())!;
  expect(sheet.x).toBeGreaterThanOrEqual(13);
  expect(sheet.x + sheet.width).toBeLessThanOrEqual(width - 13);
  const date = (await page.getByTestId("page-date").boundingBox())!;
  expect(date.x).toBeGreaterThan(sheet.x);
  expect(date.x + date.width).toBeLessThan(sheet.x + sheet.width);
});
