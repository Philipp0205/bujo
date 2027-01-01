import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { PINNED_NOW, pinnedDay, useBujo } from "./harness.ts";

const app = useBujo();
const DAY = pinnedDay(0);

test.beforeEach(async ({ page }) => {
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
});

/** The entries the server holds for the pinned day. */
async function entriesOfDay(page: Page): Promise<Array<{ id: string; title: string }>> {
  const listed = await page.request.get(`${app.baseUrl}/api/entries?from=${DAY}&to=${DAY}`);
  return (await listed.json()).entries;
}

/** Queues an Inbox line on the phone the way the offline queue stores it. */
async function queueLine(page: Page, id: string, title: string): Promise<void> {
  await page.addInitScript(
    ({ id, title, day }) => localStorage.setItem("bujo-inbox-queue", JSON.stringify([{ id, date: day, type: "task", title, queuedAt: 1 }])),
    { id, title, day: DAY },
  );
}

test("settings has a Download export entry that fits the 390px screen", async ({ page }) => {
  await page.goto(`${app.baseUrl}/settings`);
  const button = page.locator("[data-action=download-export]");
  await button.scrollIntoViewIfNeeded();
  await expect(page.locator("[data-section=export] .bj-group-title")).toHaveText("Export");
  await expect(button).toHaveText("Download export");
  const box = (await button.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(box.height).toBeGreaterThanOrEqual(40);
});

test("the button downloads a zip named for the day", async ({ page }) => {
  await page.goto(`${app.baseUrl}/settings`);
  const download = page.waitForEvent("download");
  await page.locator("[data-action=download-export]").click();
  const file = await download;
  const day = `${PINNED_NOW.getFullYear()}-${String(PINNED_NOW.getMonth() + 1).padStart(2, "0")}-${String(PINNED_NOW.getDate()).padStart(2, "0")}`;
  expect(file.suggestedFilename()).toBe(`bujo-export-${day}.zip`);
  const bytes = readFileSync((await file.path())!);
  expect(bytes.subarray(0, 2).toString("latin1")).toBe("PK");
  await expect(page.getByTestId("export-status")).toContainText("Export downloaded.");
  await expect(page.locator("[data-action=download-export]")).toBeEnabled();
});

test("lines waiting on the phone are sent to the server before the export", async ({ page }) => {
  const id = "11111111-1111-4111-8111-111111111111";
  await queueLine(page, id, "Waiting line for export");
  await page.goto(`${app.baseUrl}/settings`);
  expect((await entriesOfDay(page)).some((entry) => entry.id === id)).toBe(false);
  const download = page.waitForEvent("download");
  await page.locator("[data-action=download-export]").click();
  await download;
  expect((await entriesOfDay(page)).some((entry) => entry.id === id)).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem("bujo-inbox-queue"))).toBe("[]");
});

test("when the waiting lines cannot be sent nothing is downloaded and the person is told", async ({ page }) => {
  await queueLine(page, "22222222-2222-4222-8222-222222222222", "Line that cannot be sent");
  await page.route("**/api/entries", (route) => route.abort("internetdisconnected"));
  let exportCalls = 0;
  await page.route("**/api/export*", (route) => {
    exportCalls += 1;
    return route.continue();
  });
  let downloaded = false;
  page.on("download", () => { downloaded = true; });
  await page.goto(`${app.baseUrl}/settings`);
  await page.locator("[data-action=download-export]").click();
  await expect(page.getByTestId("export-status")).toContainText("nothing was downloaded");
  await expect(page.locator("[data-action=download-export]")).toBeEnabled();
  expect(exportCalls).toBe(0);
  expect(downloaded).toBe(false);
  expect(await page.evaluate(() => localStorage.getItem("bujo-inbox-queue"))).toContain("Line that cannot be sent");
});

test("local migration plans go along with the export request", async ({ page }) => {
  const created = await page.request.post(`${app.baseUrl}/api/entries`, { data: { id: "33333333-3333-4333-8333-333333333333", date: DAY, type: "task", title: "Planned task" } });
  expect(created.status()).toBe(201);
  await page.addInitScript(() => localStorage.setItem("bujo-migrate-plans", JSON.stringify({
    "33333333-3333-4333-8333-333333333333": { mark: ">", to: "tomorrow" },
    "44444444-4444-4444-8444-444444444444": { mark: "x", to: null },
  })));
  await page.goto(`${app.baseUrl}/settings`);
  const request = page.waitForRequest("**/api/export*");
  await page.locator("[data-action=download-export]").click();
  const plans = JSON.parse(new URL((await request).url()).searchParams.get("plans")!);
  const tomorrow = new Date(PINNED_NOW.getFullYear(), PINNED_NOW.getMonth(), PINNED_NOW.getDate() + 1);
  const date = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, "0")}-${String(tomorrow.getDate()).padStart(2, "0")}`;
  expect(plans).toEqual([{ entryId: "33333333-3333-4333-8333-333333333333", kind: "day", date }]);
});
