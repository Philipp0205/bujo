import { expect, test, type Page } from "@playwright/test";
import { line } from "../fake-ocr.ts";
import { pinClock, pinnedDay, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";
import { openScan } from "./scan-helpers.ts";

const app = useBujo();
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const photo = { name: "synthetic-page.png", mimeType: "image/png", buffer: PNG };
const day = pinnedDay;
const header = line("none", `${day(0).slice(8, 10)}.${day(0).slice(5, 7)}.${day(0).slice(0, 4)}`);

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
  app.ocr.failWith(0);
  app.ocr.delay(0);
});

test.afterEach(async ({ page }) => {
  const response = await page.request.get(`${app.baseUrl}/api/entries?from=${day(-30)}&to=${day(3)}`);
  for (const entry of (await response.json()).entries as Array<{ id: string }>) {
    await page.request.delete(`${app.baseUrl}/api/entries/${entry.id}`);
  }
});

async function seed(page: Page, date: string, title: string): Promise<string> {
  const response = await page.request.post(`${app.baseUrl}/api/entries`, { data: { type: "task", date, title } });
  expect(response.status()).toBe(201);
  return ((await response.json()).entry as { id: string }).id;
}

test("phone review shows its real photo, resolves uncertainty, adds a missed bullet, previews, then requires approval", async ({ page }) => {
  const carriedId = await seed(page, day(-5), "Post abholen");
  await seed(page, day(-5), "Zahnarzt Termin");
  await seed(page, day(-4), "Zahnarzt Rechnung");
  app.ocr.setLines([header, line("•", "Post abholen"), line("•", "Zahnarzt vereinbaren")]);

  await page.goto(`${app.baseUrl}/journal`);
  const camera = await openScan(page);
  await camera.setFiles(photo);
  const review = page.getByTestId("scan-review");
  await expect(review).toBeVisible();
  await expect(review.getByTestId("scan-source-photo")).toHaveAttribute("src", /^data:image\/png;base64,/);

  const rows = review.locator(".scan-row");
  const ambiguous = rows.nth(1);
  await expect(ambiguous.getByTestId("scan-suggest-q")).toHaveText("Which one?");
  const skipMatch = ambiguous.locator('[data-field="suggest-new"]');
  await expect(skipMatch).toHaveText("Skip match");
  await skipMatch.click();
  await expect(ambiguous.getByTestId("scan-suggest")).toBeHidden();

  await review.locator('[data-action="add-missed"]').click();
  const missed = rows.last().locator('[data-field="title"]');
  await missed.fill("Milch kaufen");
  await missed.press("Tab");
  await expect(review.locator("[data-action=apply]")).toBeEnabled();

  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/apply")) writes.push(request.url());
  });
  const previewButton = review.locator('[data-action="apply"]');
  await previewButton.click();
  const preview = review.getByTestId("scan-preview");
  await expect(preview).toBeVisible();
  await expect(preview.getByTestId("scan-preview-list")).toContainText("Carry this same entry forward");
  await expect(preview.getByTestId("scan-preview-list")).toContainText("Milch kaufen");
  expect(writes).toEqual([]);

  await review.locator('[data-action="back-to-review"]').click();
  await expect(review.getByTestId("scan-preview")).toBeHidden();
  await previewButton.click();
  await expect(preview).toBeVisible();
  expect(writes).toEqual([]);

  const applied = page.waitForRequest((request) => request.method() === "POST" && request.url().endsWith("/apply"));
  await review.locator('[data-step="approve"]').click();
  expect((await applied).postDataJSON().items).toHaveLength(3);
  await expect(review).toHaveCount(0);
  const entries = (await (await page.request.get(`${app.baseUrl}/api/entries?from=${day(-30)}&to=${day(3)}`)).json()).entries as Array<{ id: string; date: string; title: string }>;
  expect(entries.find((entry) => entry.title === "Post abholen")).toMatchObject({ id: carriedId, date: day(0) });
  expect(entries.filter((entry) => entry.title === "Milch kaufen")).toHaveLength(1);
});
