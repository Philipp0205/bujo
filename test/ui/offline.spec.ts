import { expect, test, type Page } from "@playwright/test";
import { pinClock, useBujo, WHATS_NEW_NEWEST, gotoNotes } from "./harness.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  // The install banner and the what's new sheet would sit over the log, so both are out of the way before any page script runs.
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

/** Opens the log online, so its rows and scripts are in the page before the connection goes. The service worker is blocked in
 * tests, so the page cannot be reloaded offline here (the real app also opens from the service worker cache). */
async function openLog(page: Page): Promise<void> {
  await page.goto(`${app.baseUrl}/journal`);
  await expect(page.getByRole("heading", { name: "Daily Log", level: 1 })).toBeVisible();
}

test("the log shows the offline hint when the device goes offline and drops it when the connection is back", async ({ page }) => {
  await openLog(page);
  await expect(page.getByTestId("offline-hint")).toHaveCount(0);
  await page.context().setOffline(true);
  await expect(page.getByTestId("offline-hint")).toBeVisible();
  await page.context().setOffline(false);
  await expect(page.getByTestId("offline-hint")).toHaveCount(0);
});

test("the Notebook pane keeps its last notebooks list and says it is offline", async ({ page }) => {
  await gotoNotes(page, app.baseUrl);
  await expect(page.getByTestId("notebook-list")).toBeVisible();
  await page.context().setOffline(true);
  await page.getByRole("navigation", { name: "Main" }).locator("[data-tab=journal]").click();
  await expect(page.getByTestId("offline-hint")).toBeVisible();
  await page.getByRole("navigation", { name: "Main" }).locator("[data-tab=heft]").click();
  await page.getByTestId("index-notebook").click();
  const notes = page.getByRole("main", { name: "Notebook" });
  await expect(notes.getByTestId("notebook-list")).toBeVisible();
  await expect(notes.getByTestId("offline-hint")).toBeVisible();
  await expect(notes.locator("[data-state=error]")).toHaveCount(0);
});
