import { expect, test } from "@playwright/test";
import { gotoNotebook, openIndexPage, pinClock, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

test("the index subpage of a notebook has the page list row, and the page list opens and goes back", async ({ page }) => {
  await gotoNotebook(page, app.baseUrl);
  await openIndexPage(page);
  await expect(page.getByTestId("index-grid")).toBeVisible();
  await page.getByTestId("open-page-list").click();
  await expect(page.getByTestId("index-title")).toBeVisible();
  await page.locator("[data-action=index-back]").click();
  await expect(page.getByTestId("notebook-index-title")).toBeVisible();
});
