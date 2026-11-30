import { expect, test } from "@playwright/test";
import { pinClock, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

test("Settings > Plugins lists Calendar events as Always on with no switch", async ({ page }) => {
  await page.goto(`${app.baseUrl}/settings`);
  const row = page.locator("[data-plugin-id='bujo.calendar']");
  await expect(row).toContainText("Calendar events");
  await expect(row.locator("[data-plugin-core='bujo.calendar']")).toHaveText("Always on");
  await expect(row.getByRole("switch")).toHaveCount(0);
});
