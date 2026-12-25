import { expect, test, type Page } from "@playwright/test";
import { line } from "../fake-ocr.ts";
import { pinClock, pinnedDay, useBujo } from "./harness.ts";
import { applyText, openScan, withYear } from "./scan-helpers.ts";

const app = useBujo();

// A 1x1 PNG. The fake OCR service ignores the pixels and answers the lines the test sets.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const photo = { name: "page.png", mimeType: "image/png", buffer: PNG };

test.beforeEach(async ({ page }) => {
  await pinClock(page, { ticking: true });
  await app.signIn(page);
  app.ocr.failWith(0);
  app.ocr.delay(0);
});

const headerLine = (iso: string) => line("none", `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`, 0.9);
const review = (page: Page) => page.getByTestId("scan-review");
const goes = (page: Page) => page.getByTestId("scan-goes");
const apply = (page: Page) => review(page).locator("[data-action=apply]");

async function scanPage(page: Page, lines: ReturnType<typeof line>[]): Promise<void> {
  app.ocr.setLines(lines);
  await page.goto(`${app.baseUrl}/journal`);
  const chooser = await openScan(page);
  await chooser.setFiles(photo);
  await expect(review(page)).toBeVisible();
}

test("the goes-to box names the kind, the day with its year and the page number, and Apply repeats them", async ({ page }) => {
  await scanPage(page, [headerLine(pinnedDay(0)), line("\u2022", "Briefmarken kaufen", 0.9), line("\u2022", "Anna antworten", 0.9)]);
  await review(page).getByTestId("scan-paper-number").fill("20");

  await expect(goes(page).getByTestId("scan-goes-kind")).toHaveText("goes to \u00b7 daily log");
  await expect(goes(page).getByTestId("scan-goes-date")).toHaveText(withYear(pinnedDay(0)));
  await expect(goes(page).getByTestId("scan-goes-page")).toHaveText("p. 20");
  await expect(goes(page).getByTestId("scan-goes-warning")).toBeHidden();
  await expect(apply(page)).toHaveText(applyText("Apply 2 entries", pinnedDay(0), 20));
});

test("the goes-to box follows a picked day, and its change control takes you to the date field", async ({ page }) => {
  await scanPage(page, [headerLine(pinnedDay(0)), line("\u2022", "Briefmarken kaufen", 0.9)]);
  await goes(page).getByTestId("scan-goes-change").click();
  await expect(review(page).locator('[data-field="date"]')).toBeFocused();

  await review(page).locator('[data-field="date"]').fill(pinnedDay(3));
  await expect(goes(page).getByTestId("scan-goes-date")).toHaveText(withYear(pinnedDay(3)));
  await expect(goes(page).getByTestId("scan-goes-page")).toHaveText("no page number");
  await expect(apply(page)).toHaveText(applyText("Apply 1 entry", pinnedDay(3)));
});

test("a header with a year far from today (15.11.25) is read as the nearest year, not as a day a year back", async ({ page }) => {
  await scanPage(page, [line("none", "15.11.25", 0.9), line("\u2022", "Briefmarken kaufen", 0.9)]);
  await expect(goes(page).getByTestId("scan-goes-date")).toHaveText(withYear("2026-11-15"));
  await expect(goes(page).getByTestId("scan-goes-warning")).toBeHidden();
});

test("a scanned day more than 200 days back warns in the box, repeats the day in Apply and lands on that page", async ({ page }) => {
  const far = pinnedDay(-250);
  await scanPage(page, [line("\u2022", "Alte Seite", 0.9), line("\u2022", "Noch eine", 0.9)]);
  await review(page).getByTestId("scan-paper-number").fill("7");
  await review(page).locator('[data-field="date"]').fill(far);

  await expect(goes(page).getByTestId("scan-goes-date")).toHaveText(withYear(far));
  await expect(goes(page).getByTestId("scan-goes-warning")).toBeVisible();
  await expect(goes(page).getByTestId("scan-goes-warning")).toHaveText("That is 250 days ago. Check the day and the year before you apply.");
  await expect(apply(page)).toHaveText(applyText("Apply 2 entries", far, 7));

  await apply(page).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId("page-body")).toHaveAttribute("data-date", far);
  await expect(page.getByTestId("page-number")).toHaveText("7");
  await expect(page.locator(".paper-row", { hasText: "Alte Seite" })).toHaveCount(1);
  await expect(page.locator(".paper-row", { hasText: "Noch eine" })).toHaveCount(1);
});

test("a day 50 days back shows no warning", async ({ page }) => {
  await scanPage(page, [headerLine(pinnedDay(-50)), line("\u2022", "Mittel alt", 0.9)]);
  await expect(goes(page).getByTestId("scan-goes-warning")).toBeHidden();
});
