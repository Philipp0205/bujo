import { expect, test, type Page } from "@playwright/test";
import { pinClock, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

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
  await page.goto(app.baseUrl);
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

test("Notes keeps its last notebooks list and says it is offline", async ({ page }) => {
  await page.goto(`${app.baseUrl}/notes`);
  await expect(page.getByTestId("notebook-list")).toBeVisible();
  // The log joins the document in the background; the tab switch below needs it there, as no page can load offline.
  await page.waitForFunction(() => !!document.querySelector("#log") && !!document.querySelector('script[src="/js/log/main.js"]'));
  await page.waitForTimeout(500);
  await page.context().setOffline(true);
  const bar = page.getByRole("navigation", { name: "Main" });
  await bar.locator("[data-tab=log]").click();
  await expect(page.getByTestId("offline-hint")).toBeVisible();
  await bar.locator("[data-tab=notes]").click();
  const notes = page.getByRole("main", { name: "Notes" });
  await expect(notes.getByTestId("notebook-list")).toBeVisible();
  await expect(notes.getByTestId("offline-hint")).toBeVisible();
  await expect(notes.locator("[data-state=error]")).toHaveCount(0);
});
