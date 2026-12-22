import { expect, test, type Page } from "@playwright/test";
import { pinClock, pinnedDay, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

const RESTING = { width: 390, height: 844 };
const KEYBOARD_OPEN = { width: 390, height: 480 };

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

const bar = (page: Page) => page.getByRole("navigation", { name: "Main" });

/** Stands in for the soft keyboard: Playwright cannot open one, so the visible height shrinks the way Chrome's does. */
async function openKeyboard(page: Page): Promise<void> {
  await page.setViewportSize(KEYBOARD_OPEN);
}

test("with the keyboard open the Inbox add field is above the keyboard and the tab bar is hidden, and both come back after it closes", async ({ page }) => {
  await page.goto(`${app.baseUrl}/?view=inbox`);
  const field = page.getByTestId("inbox-add-input");
  await field.focus();
  await expect(bar(page)).toBeVisible();
  await openKeyboard(page);
  await expect(page.locator("html")).toHaveClass(/ak-kb-open/);
  await expect(bar(page)).toBeHidden();
  const box = (await field.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(KEYBOARD_OPEN.height);
  await field.blur();
  await page.setViewportSize(RESTING);
  await expect(page.locator("html")).not.toHaveClass(/ak-kb-open/);
  await expect(bar(page)).toBeVisible();
});

test("the keyboard handler runs on the Inbox page with its tab bar rule", async ({ page }) => {
  await page.goto(`${app.baseUrl}/?view=inbox`);
  await expect(page.locator("html")).toHaveClass(/ak-kb-hide-tabbar/);
  await expect(page.locator("html")).not.toHaveClass(/ak-kb-open/);
});

test("the update guard is shared: it blocks with text in the Inbox field and allows when the field is empty and blurred", async ({ page }) => {
  await page.goto(`${app.baseUrl}/?view=inbox`);
  const field = page.getByTestId("inbox-add-input");
  const canReload = () => page.evaluate(() => (window as unknown as { BujoNav: { update: { canReload(): boolean } } }).BujoNav.update.canReload());
  await field.blur();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  expect(await canReload()).toBe(true);
  await field.fill("buy milk");
  await field.blur();
  expect(await canReload()).toBe(false);
  await field.fill("");
  await field.blur();
  expect(await canReload()).toBe(true);
});

test("an Inbox row being edited blocks the update reload", async ({ page }) => {
  await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: pinnedDay(0), type: "task", title: "call mum" } });
  await page.goto(`${app.baseUrl}/?view=inbox`);
  await page.getByTestId("inbox-row").first().waitFor();
  await page.locator("[data-action=inbox-edit]").first().click();
  await page.getByTestId("inbox-edit-input").blur();
  expect(await page.evaluate(() => (window as unknown as { BujoNav: { update: { canReload(): boolean } } }).BujoNav.update.canReload())).toBe(false);
  await page.locator("[data-action=inbox-cancel]").click();
  expect(await page.evaluate(() => (window as unknown as { BujoNav: { update: { canReload(): boolean } } }).BujoNav.update.canReload())).toBe(true);
});
