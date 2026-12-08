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

/** Three stale tasks on paper, oldest first. */
async function seed(page: Page): Promise<void> {
  for (const [title, day] of [["alt eins", -20], ["alt zwei", -9], ["gestern", -1]] as const) {
    const made = await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: pinnedDay(day), type: "task", title } });
    await page.request.post(`${app.baseUrl}/api/entries/${(await made.json()).entry.id}/written`);
  }
}

const rowOf = (page: Page, title: string) => page.getByTestId("open-row").filter({ hasText: title });

test("closing an Open row asks first, removes the row, offers Undo, and the close persists", async ({ page }) => {
  await seed(page);
  await page.goto(`${app.baseUrl}/open`);
  await expect(page.getByTestId("open-row")).toHaveCount(3);

  const row = rowOf(page, "alt zwei");
  const close = row.getByTestId("open-close");
  expect((await close.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await close.click();
  await expect(row.getByTestId("open-close-confirm")).toBeVisible();
  await row.getByTestId("open-close-keep").click();
  await expect(row.getByTestId("open-close")).toBeVisible();
  await expect(page.getByTestId("open-row")).toHaveCount(3);

  await close.click();
  await row.getByTestId("open-close-confirm").click();
  await expect(rowOf(page, "alt zwei")).toHaveCount(0);
  await expect(page.getByTestId("open-row")).toHaveText([/gestern/, /alt eins/]);
  const toast = page.getByTestId("undo-toast");
  await expect(toast).toBeVisible();

  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByTestId("open-row")).toHaveText([/gestern/, /alt eins/, /alt zwei/]);
  await expect(toast).toHaveCount(0);

  await rowOf(page, "alt zwei").getByTestId("open-close").click();
  await rowOf(page, "alt zwei").getByTestId("open-close-confirm").click();
  await expect(rowOf(page, "alt zwei")).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("open-row")).toHaveCount(2);
  await expect(rowOf(page, "alt zwei")).toHaveCount(0);
});

test("the Undo toast goes away by itself after a few seconds", async ({ page }) => {
  await seed(page);
  await page.goto(`${app.baseUrl}/open`);
  await rowOf(page, "gestern").getByTestId("open-close").click();
  await rowOf(page, "gestern").getByTestId("open-close-confirm").click();
  await expect(page.getByTestId("undo-toast")).toBeVisible();
  await expect(page.getByTestId("undo-toast")).toHaveCount(0, { timeout: 8000 });
  await expect(rowOf(page, "gestern")).toHaveCount(0);
});
