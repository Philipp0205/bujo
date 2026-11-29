import { expect, test, type Page } from "@playwright/test";
import { pinClock, pinnedDay, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";
import { finger } from "./touch.ts";

const app = useBujo();
const today = () => pinnedDay(0);

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

test.afterEach(async ({ page }) => {
  const { entries } = await (await page.request.get(`${app.baseUrl}/api/entries?from=${today()}&to=${today()}`)).json();
  for (const entry of entries) await page.request.delete(`${app.baseUrl}/api/entries/${entry.id}`);
});

const row = (page: Page, title: string) => page.locator(".paper-row", { hasText: title });
const shown = (page: Page) => page.locator(".paper-row:not(.paper-trace) .paper-title");

/** Fake tasks for today, then the log open on today. */
async function openLog(page: Page, titles: string[]): Promise<void> {
  for (const title of titles) {
    const made = await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: today(), type: "task", title } });
    expect(made.status()).toBe(201);
  }
  await page.goto(app.baseUrl);
  await page.waitForFunction(() => !!document.querySelector(".paper-add"));
  await page.waitForLoadState("networkidle");
}

/** Switches the reorder plugin on or off on the open page, as Settings does. */
async function setReorder(page: Page, enabled: boolean): Promise<void> {
  await page.evaluate((on) => (window as unknown as { BujoPlugins: { registry: { setEnabled(id: string, on: boolean): void } } }).BujoPlugins.registry.setEnabled("bujo.reorder", on), enabled);
}

/** A finger held on a row past the drag hold, then dragged onto another row and lifted. */
async function holdAndDrag(page: Page, from: string, to: string): Promise<void> {
  await row(page, from).evaluate((node) => node.scrollIntoView({ block: "center" }));
  const a = (await row(page, from).boundingBox())!;
  const b = (await row(page, to).boundingBox())!;
  const touch = await finger(page);
  await touch.down(a.x + a.width * 0.6, a.y + a.height / 2);
  await page.waitForTimeout(340);
  await touch.move(b.x + b.width * 0.6, b.y + b.height * 0.8, 10);
  await touch.up();
}

test("with bujo.reorder off a held row is not grabbed and a drag changes nothing", async ({ page }) => {
  await openLog(page, ["Alpha", "Bravo", "Charlie"]);
  await setReorder(page, false);
  await holdAndDrag(page, "Alpha", "Charlie");
  await expect(row(page, "Alpha")).not.toHaveClass(/is-grabbed/);
  await page.reload();
  await page.waitForFunction(() => !!document.querySelector(".paper-add"));
  await expect(shown(page)).toHaveText(["Alpha", "Bravo", "Charlie"]);
});

test("with bujo.reorder off a held-still press still starts select mode", async ({ page }) => {
  await openLog(page, ["Alpha", "Bravo"]);
  await setReorder(page, false);
  const box = (await row(page, "Alpha").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(650);
  await page.mouse.up();
  await expect(page.getByTestId("select-bar")).toBeVisible();
});

test("switching bujo.reorder off and on again needs no reload: the drag works again", async ({ page }) => {
  await openLog(page, ["Alpha", "Bravo", "Charlie"]);
  await setReorder(page, false);
  await setReorder(page, true);
  await holdAndDrag(page, "Alpha", "Charlie");
  await expect(shown(page)).toHaveText(["Bravo", "Charlie", "Alpha"]);
});
