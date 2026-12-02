import { expect, test, type Page } from "@playwright/test";
import { line } from "../fake-ocr.ts";
import { pinClock, pinnedDay, useBujo } from "./harness.ts";
import { doneButton, reviewButton, scanPill, scanTab } from "./scan-helpers.ts";

const app = useBujo();

// A 1x1 PNG. The fake OCR service ignores the pixels and answers the lines the test sets.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const photo = { name: "page.png", mimeType: "image/png", buffer: PNG };
const headerLine = (iso: string) => line("none", `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`, 0.9);
const FIRST = [headerLine(pinnedDay(0)), line("•", "Erster Scan", 0.9)];

let seenCalls = 0;
const allCalls = () => app.ocr.requests.filter((request) => request.path === "/ocr").length;
/** The OCR calls this test caused (the fake OCR keeps the calls of every test of the file). */
const ocrCalls = () => allCalls() - seenCalls;

test.beforeEach(async ({ page }) => {
  seenCalls = allCalls();
  await pinClock(page, { ticking: true });
  await app.signIn(page);
  app.ocr.failWith(0);
  app.ocr.delay(0);
  app.ocr.hang(false);
  app.ocr.script([]);
  app.ocr.setLines(FIRST);
});

const review = (page: Page) => page.getByTestId("scan-review");
const notice = (page: Page) => page.getByTestId("scanq-notice");
const label = (page: Page) => page.getByTestId("scanq-label");
const tabBar = (page: Page) => page.getByRole("navigation", { name: "Main" });

/** Taps the Scan tab, sends one photo and taps Done: the camera closes and the page is read in the background. */
async function send(page: Page): Promise<void> {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), scanTab(page).click()]);
  await chooser.setFiles(photo);
  await doneButton(page).click();
  await expect(page.getByTestId("scan-screen")).toHaveCount(0);
}

/** How many scans (with their photos) the device holds right now. */
const stored = (page: Page): Promise<number> =>
  page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const open = indexedDB.open("bujo-scan-queue");
        open.onsuccess = () => {
          const request = open.result.transaction("jobs").objectStore("jobs").count();
          request.onsuccess = () => resolve(request.result);
        };
      }),
  );

/** Makes every stored scan look as if it was read a day and an hour ago (what a server draft that ran out looks like to the page). */
const ageStored = (page: Page): Promise<void> =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const open = indexedDB.open("bujo-scan-queue");
        open.onsuccess = () => {
          const store = open.result.transaction("jobs", "readwrite").objectStore("jobs");
          const all = store.getAll();
          all.onsuccess = () => {
            for (const job of all.result) store.put({ ...job, readyAt: Date.now() - 25 * 3600 * 1000 });
            resolve();
          };
        };
      }),
  );

test("the page is read while the person uses other screens, the pill follows them, and the ready notice opens the review", async ({ page }) => {
  app.ocr.delay(2500);
  await page.goto(app.baseUrl);
  await send(page);

  await expect(scanPill(page)).toHaveAttribute("data-state", "running");
  await expect(label(page)).toHaveText("Reading your page\u2026");
  await expect(page.getByTestId("scanq-pill").locator("[data-action]")).toHaveCount(0);

  // On Notes and on Account: the same pill, the scan goes on, nothing reloads.
  await tabBar(page).locator("[data-tab=notes]").click();
  await expect(page.locator("#notes")).toBeVisible();
  await expect(scanPill(page)).toHaveAttribute("data-state", "running");
  await tabBar(page).locator("[data-tab=account]").click();
  await expect(page.locator("#app")).toBeVisible();
  await expect(scanPill(page)).toBeVisible();
  expect(ocrCalls()).toBe(1);

  // The pill sits above the tab bar and never covers it.
  const bar = (await tabBar(page).boundingBox())!;
  const pill = (await scanPill(page).boundingBox())!;
  expect(pill.y + pill.height).toBeLessThanOrEqual(bar.y);

  // Ready: the notice and the pill both offer the review. Nothing opens by itself.
  await expect(scanPill(page)).toHaveAttribute("data-state", "ready");
  await expect(notice(page)).toContainText("Scan ready");
  await expect(review(page)).toHaveCount(0);
  await expect(page.locator("[data-action=scanq-notice-review]")).toBeVisible();

  await page.locator("[data-action=scanq-notice-review]").click();
  await expect(review(page)).toBeVisible();
  await expect(page.locator("#log")).toBeVisible();
  await expect(review(page).locator(".scan-row").first().locator('[data-field="title"]')).toHaveValue("Erster Scan");
  await expect(scanPill(page)).toHaveCount(0);
  expect(await stored(page)).toBe(1);

  // Nothing was written before Apply; Apply writes it, and the stored photo goes.
  await expect(page.locator(".paper-row", { hasText: "Erster Scan" })).toHaveCount(0);
  await review(page).locator("[data-action=apply]").click();
  await expect(page.locator(".paper-row", { hasText: "Erster Scan" })).toBeVisible();
  await expect.poll(() => stored(page)).toBe(0);
});

test("a missed notice loses nothing: the pill stays ready across a reload and opens the review", async ({ page }) => {
  app.ocr.setLines([headerLine(pinnedDay(0)), line("•", "Verpasster Hinweis", 0.9)]);
  await page.goto(app.baseUrl);
  await send(page);
  await expect(scanPill(page)).toHaveAttribute("data-state", "ready");

  await page.reload();
  await expect(scanPill(page)).toHaveAttribute("data-state", "ready");
  await expect(label(page)).toHaveText("Scan ready");
  await expect(notice(page)).toHaveCount(0);
  await expect(review(page)).toHaveCount(0);
  expect(ocrCalls()).toBe(1);

  await reviewButton(page).click();
  await expect(review(page)).toBeVisible();
  // Dismissing the review without Apply ends the scan: the photo is deleted, nothing was written.
  await page.keyboard.press("Escape");
  await expect(review(page)).toHaveCount(0);
  await expect.poll(() => stored(page)).toBe(0);
  await expect(scanPill(page)).toHaveCount(0);
  await expect(page.locator(".paper-row", { hasText: "Verpasster Hinweis" })).toHaveCount(0);
});

test("a failed scan shows the error in the pill and the notice, keeps the photo, and Retry reads it again", async ({ page }) => {
  app.ocr.failWith(503);
  await page.goto(app.baseUrl);
  await send(page);

  await expect(scanPill(page)).toHaveAttribute("data-state", "failed");
  await expect(label(page)).toHaveText("Scan failed");
  await expect(page.getByTestId("scanq-reason")).toHaveText("The page could not be read right now.");
  await expect(page.getByTestId("scanq-reason")).not.toContainText(/OCR|503|category|not configured/i);
  await expect(notice(page)).toContainText("Scan failed");
  expect(await stored(page)).toBe(1);

  app.ocr.failWith(0);
  await page.locator("[data-action=scanq-retry]").click();
  await expect(scanPill(page)).toHaveAttribute("data-state", "ready");
  expect(ocrCalls()).toBe(2);
  await reviewButton(page).click();
  await expect(review(page).locator(".scan-row").first().locator('[data-field="title"]')).toHaveValue("Erster Scan");
});

test("the notice of a failure has Retry too, and a failed scan can be discarded with its photo", async ({ page }) => {
  app.ocr.failWith(500);
  await page.goto(app.baseUrl);
  await send(page);
  await expect(notice(page)).toContainText("Scan failed");
  app.ocr.failWith(0);
  await page.locator("[data-action=scanq-notice-retry]").click();
  await expect(scanPill(page)).toHaveAttribute("data-state", "ready");
  await reviewButton(page).click();
  await expect(review(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect.poll(() => stored(page)).toBe(0);

  app.ocr.failWith(500);
  await send(page);
  await expect(scanPill(page)).toHaveAttribute("data-state", "failed");
  expect(await stored(page)).toBe(1);
  await page.locator("[data-action=scanq-discard]").click();
  await expect(scanPill(page)).toHaveCount(0);
  await expect.poll(() => stored(page)).toBe(0);
});

test("two queued scans run one after the other, the pill counts them, and each opens its own review", async ({ page }) => {
  app.ocr.delay(1200);
  app.ocr.script([
    { lines: [headerLine(pinnedDay(1)), line("•", "Brot backen", 0.9)] },
    { lines: [headerLine(pinnedDay(2)), line("•", "Zahnarzt anrufen", 0.9)] },
  ]);
  await page.goto(app.baseUrl);
  await send(page);
  await send(page);

  await expect(scanPill(page)).toHaveAttribute("data-count", "2");
  await expect(label(page)).toHaveText("Reading your page, 2 scans queued");
  // One at a time: the second photo is not sent while the first is read.
  await page.waitForTimeout(500);
  expect(ocrCalls()).toBe(1);

  await expect(label(page)).toHaveText("2 scans ready", { timeout: 15000 });
  expect(ocrCalls()).toBe(2);
  expect(await stored(page)).toBe(2);

  await reviewButton(page).click();
  await expect(review(page).locator(".scan-row").first().locator('[data-field="title"]')).toHaveValue("Brot backen");
  // While one review is open the other cannot open over it.
  await expect(reviewButton(page)).toBeDisabled();
  await review(page).locator("[data-action=apply]").click();
  await expect(page.locator(".paper-row", { hasText: "Brot backen" })).toBeVisible();

  await expect(label(page)).toHaveText("Scan ready");
  await reviewButton(page).click();
  await expect(review(page).locator(".scan-row").first().locator('[data-field="title"]')).toHaveValue("Zahnarzt anrufen");
  await review(page).locator("[data-action=apply]").click();
  await expect(page.locator(".paper-row", { hasText: "Zahnarzt anrufen" })).toBeVisible();
  await expect.poll(() => stored(page)).toBe(0);
});

test("a reload in the middle of a scan starts it again from the stored photo", async ({ page }) => {
  app.ocr.delay(1500);
  await page.goto(app.baseUrl);
  await send(page);
  await expect(scanPill(page)).toHaveAttribute("data-state", "running");

  await page.reload();
  await expect(scanPill(page)).toHaveAttribute("data-state", "running");
  expect(await stored(page)).toBe(1);
  await expect(scanPill(page)).toHaveAttribute("data-state", "ready", { timeout: 15000 });
  await reviewButton(page).click();
  await expect(review(page).locator(".scan-row").first().locator('[data-field="title"]')).toHaveValue("Erster Scan");
});

test("too many waiting scans are refused with a message on the camera screen, and nothing more is stored", async ({ page }) => {
  app.ocr.hang(true);
  await page.goto(app.baseUrl);
  for (let index = 0; index < 5; index += 1) await send(page);
  expect(await stored(page)).toBe(5);

  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), scanTab(page).click()]);
  await chooser.setFiles(photo);
  await doneButton(page).click();
  await expect(page.getByTestId("scan-screen").getByRole("alert")).toHaveText("You already have 5 scans waiting. Review or discard one first.");
  expect(await stored(page)).toBe(5);
  await expect(scanPill(page)).toHaveAttribute("data-count", "5");
  app.ocr.hang(false);
});

test("a scan whose server draft ran out is not opened: the pill says so and Retry reads the photo again", async ({ page }) => {
  await page.goto(app.baseUrl);
  await send(page);
  await expect(scanPill(page)).toHaveAttribute("data-state", "ready");
  await ageStored(page);

  await page.reload();
  await expect(scanPill(page)).toHaveAttribute("data-state", "failed");
  await expect(page.getByTestId("scanq-reason")).toHaveText("This scan is too old to review. Read the photo again.");
  await expect(review(page)).toHaveCount(0);
  expect(await stored(page)).toBe(1);

  await page.locator("[data-action=scanq-retry]").click();
  await expect(scanPill(page)).toHaveAttribute("data-state", "ready");
  await reviewButton(page).click();
  await expect(review(page).locator(".scan-row").first().locator('[data-field="title"]')).toHaveValue("Erster Scan");
});

test("a page with no lines fails the scan in the pill instead of opening an empty review", async ({ page }) => {
  app.ocr.setLines([]);
  await page.goto(app.baseUrl);
  await send(page);
  await expect(scanPill(page)).toHaveAttribute("data-state", "ready");
  await reviewButton(page).click();
  await expect(scanPill(page)).toHaveAttribute("data-state", "failed");
  await expect(page.getByTestId("scanq-reason")).toHaveText("No lines were read from this page.");
  await expect(review(page)).toHaveCount(0);
  expect(await stored(page)).toBe(1);
});

test("the task scan page queues its photo too: it survives leaving the page, and Review brings the cards back", async ({ page }) => {
  app.ocr.delay(1200);
  await page.goto(`${app.baseUrl}/scan`);
  await page.locator("#photo-pick").setInputFiles(photo);
  await page.locator("[data-action=upload]").click();
  await expect(page.getByTestId("scan-queued")).toBeVisible();
  await expect(scanPill(page)).toHaveAttribute("data-state", "running");

  // A full page load kills the request in flight; the stored photo is read again on the next page.
  await page.goto(`${app.baseUrl}/settings`);
  await expect(scanPill(page)).toBeVisible();
  await expect(scanPill(page)).toHaveAttribute("data-state", "ready", { timeout: 15000 });
  await reviewButton(page).click();
  await expect(page).toHaveURL(`${app.baseUrl}/scan`);
  await expect(page.locator("#app")).toHaveAttribute("data-stage", "review");
  await expect(page.getByTestId("ocr-text").first()).toBeVisible();
  await expect(scanPill(page)).toHaveCount(0);
  await expect.poll(() => stored(page)).toBe(1);

  await page.locator("[data-action=discard]").click();
  await expect.poll(() => stored(page)).toBe(0);
});
