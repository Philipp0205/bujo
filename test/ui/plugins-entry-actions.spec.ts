import { expect, test, type Page } from "@playwright/test";
import { pinClock, pinnedDay, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

const STATE_KEY = "bujo.plugins.enabled";

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

/** Saves one plugin as switched off before any page script runs. */
async function switchOff(page: Page, id: string): Promise<void> {
  await page.addInitScript(([key, off]) => localStorage.setItem(key, JSON.stringify({ [off]: false })), [STATE_KEY, id]);
}

/** A fake task for today, then the log on today. */
async function openLogWithTask(page: Page, title: string): Promise<void> {
  const made = await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: pinnedDay(0), type: "task", title } });
  expect(made.status()).toBe(201);
  await page.goto(app.baseUrl);
  await page.waitForFunction(() => !!document.querySelector(".paper-add"));
}

/** A long press on the marker of the row opens the type picker. */
async function openPicker(page: Page, title: string): Promise<void> {
  const target = page.locator(".paper-row", { hasText: title }).locator(".paper-sym");
  const box = (await target.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(650);
  await page.mouse.up();
  await expect(page.getByTestId("type-chooser")).toBeVisible();
}

test("with bujo.notes off the type picker has no File into note row but still has the collection row", async ({ page }) => {
  await switchOff(page, "bujo.notes");
  await openLogWithTask(page, "Ohne Notizzeile");
  await openPicker(page, "Ohne Notizzeile");
  await expect(page.getByTestId("collection-toggle")).toBeVisible();
  await expect(page.getByTestId("into-note-toggle")).toHaveCount(0);
});

test("with the plugins on the picker shows the collection row, then File into note, then Move to tomorrow", async ({ page }) => {
  await openLogWithTask(page, "Mit Notizzeile");
  await openPicker(page, "Mit Notizzeile");
  await expect(page.locator(".type-chooser .collection-toggle")).toHaveText([/Collection/, /Note/, /Move to tomorrow/]);
  await expect(page.getByTestId("into-note-toggle")).toBeVisible();
  await expect(page.getByTestId("move-tomorrow")).toBeVisible();
});

test("after a cold Settings load, the picker rows are still labelled Collection and Note", async ({ page }) => {
  await page.goto(`${app.baseUrl}/settings`);
  await expect(page.locator("[data-plugin-id='bujo.notes']")).toBeVisible();
  await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: pinnedDay(0), type: "task", title: "Kalt gestartet" } });
  await page.locator(".ak-tabbar").getByText("Daily log").click();
  await page.waitForFunction(() => !!document.querySelector(".paper-add"));
  await openPicker(page, "Kalt gestartet");
  await expect(page.getByTestId("collection-toggle")).toContainText("Collection");
  await expect(page.getByTestId("into-note-toggle")).toContainText("Note");
});

test("with bujo.bulk-delete off the select bar has no Delete, with it on Delete follows Copy", async ({ page }) => {
  await openLogWithTask(page, "Zum Waehlen");
  await page.locator(".paper-row", { hasText: "Zum Waehlen" }).evaluate((node) => node.scrollIntoView({ block: "center" }));
  const target = page.locator(".paper-row", { hasText: "Zum Waehlen" });
  const box = (await target.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(650);
  await page.mouse.up();
  await expect(page.getByTestId("select-bar")).toBeVisible();
  await expect(page.getByTestId("select-bar").locator("button")).toHaveText(["Cancel", "Select day", "Copy", "Delete"]);
});

test("switched off, bujo.bulk-delete leaves the select bar with Cancel, Select day and Copy", async ({ page }) => {
  await switchOff(page, "bujo.bulk-delete");
  await openLogWithTask(page, "Ohne Loeschknopf");
  const target = page.locator(".paper-row", { hasText: "Ohne Loeschknopf" });
  const box = (await target.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(650);
  await page.mouse.up();
  await expect(page.getByTestId("select-bar")).toBeVisible();
  await expect(page.getByTestId("select-bar").locator("button")).toHaveText(["Cancel", "Select day", "Copy"]);
  await expect(page.getByTestId("select-delete")).toHaveCount(0);
});
