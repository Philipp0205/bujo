import { expect, test, type Page } from "@playwright/test";
import { line } from "../fake-ocr.ts";
import { pinClock, pinnedDay, useBujo } from "./harness.ts";
import { openScan, withYear } from "./scan-helpers.ts";

const app = useBujo();

// A 1x1 PNG. The fake OCR service ignores the pixels and answers the lines the test sets.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const photo = { name: "page.png", mimeType: "image/png", buffer: PNG };

const FIRST = pinnedDay(-2);
const SECOND = pinnedDay(-1);

test.beforeEach(async ({ page }) => {
  await pinClock(page, { ticking: true });
  await app.signIn(page);
  app.ocr.failWith(0);
  app.ocr.delay(0);
  app.ocr.setPageNumber(20);
});

/** A day title the way a short paper date is written: 13.11 */
const title = (iso: string) => line("none", `${iso.slice(8, 10)}.${iso.slice(5, 7)}`, 0.9);
const review = (page: Page) => page.getByTestId("scan-review");

/** A page with two day titles and entries under each, scanned and open in the review. */
async function scanTwoDays(page: Page): Promise<void> {
  app.ocr.setLines([title(FIRST), line("\u2022", "Briefmarken kaufen", 0.9), line("x", "Zahnarzt anrufen", 0.9), title(SECOND), line("\u2022", "Paket abholen", 0.9)]);
  await page.goto(`${app.baseUrl}/journal`);
  const chooser = await openScan(page);
  await chooser.setFiles(photo);
  await expect(review(page)).toBeVisible();
}

test("the review draws a heading for the later day title and the goes-to box names both days", async ({ page }) => {
  await scanTwoDays(page);
  await expect(review(page).getByTestId("scan-title")).toHaveCount(1);
  await expect(review(page).getByTestId("scan-title-day")).toHaveText(/^\w+ \d{2}\.\d{2}$/);
  await expect(review(page).getByTestId("scan-goes-date")).toHaveText(`${withYear(FIRST)} and ${withYear(SECOND)}`);
  await expect(review(page).locator("[data-action=apply]")).toContainText(`to ${withYear(FIRST)} and ${withYear(SECOND)}`);
  await expect(review(page).locator(".scan-row")).toHaveCount(3);
  const order = await review(page).locator(".scan-row, .scan-title").evaluateAll((nodes) => nodes.map((node) => (node.classList.contains("scan-title") ? "title" : node.querySelector("input")!.value)));
  expect(order).toEqual(["Briefmarken kaufen", "Zahnarzt anrufen", "title", "Paket abholen"]);
});

test("a far later day title is warned about by name", async ({ page }) => {
  await scanTwoDays(page);
  await review(page).getByTestId("scan-title").locator("input").fill(pinnedDay(-120));
  await expect(review(page).getByTestId("scan-goes-warning")).toContainText(`${withYear(pinnedDay(-120))}: That is 120 days ago.`);
});

test("applying writes each line to its own day and the page view shows both day titles on one page", async ({ page }) => {
  await scanTwoDays(page);
  await review(page).getByTestId("scan-paper-number").fill("20");
  await review(page).locator("[data-action=apply]").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await expect(page.getByTestId("page-body")).toHaveAttribute("data-date", FIRST);
  await expect(page.getByTestId("shared-page")).toBeVisible();
  await expect(page.getByTestId("day-title")).toHaveCount(1);
  await expect(page.getByTestId("day-title")).toHaveAttribute("data-date", SECOND);
  await expect(page.locator(".paper-day-group")).toHaveCount(2);
  await expect(page.locator(`.paper-day-group[data-date="${FIRST}"] .paper-row`)).toHaveCount(2);
  await expect(page.locator(`.paper-day-group[data-date="${SECOND}"] .paper-row`)).toHaveCount(1);
  await expect(page.getByTestId("page-number")).toHaveText("20");
});

test("opening the second day lands on the shared page, and a day with no shared page looks as before", async ({ page }) => {
  const [first, second] = [pinnedDay(-6), pinnedDay(-5)];
  app.ocr.setLines([title(first), line("\u2022", "Strom ablesen", 0.9), title(second), line("\u2022", "Pilze putzen", 0.9)]);
  await page.goto(`${app.baseUrl}/journal`);
  const chooser = await openScan(page);
  await chooser.setFiles(photo);
  await review(page).getByTestId("scan-paper-number").fill("22");
  await review(page).locator("[data-action=apply]").click();
  await expect(page.getByTestId("shared-page")).toBeVisible();

  await page.goto(`${app.baseUrl}/journal?day=${second}`);
  await expect(page.getByTestId("page-body")).toHaveAttribute("data-date", first);
  await expect(page.getByTestId("day-title")).toHaveCount(1);

  await page.goto(`${app.baseUrl}/journal`);
  await expect(page.getByTestId("shared-page")).toHaveCount(0);
  await expect(page.getByTestId("day-title")).toHaveCount(0);
});

test("a page with a single day title shows no day title heading in the review or on the page", async ({ page }) => {
  const day = pinnedDay(-8);
  app.ocr.setLines([title(day), line("\u2022", "Kerzen kaufen", 0.9)]);
  await page.goto(`${app.baseUrl}/journal`);
  const chooser = await openScan(page);
  await chooser.setFiles(photo);
  await expect(review(page).getByTestId("scan-title")).toHaveCount(0);
  await expect(review(page).getByTestId("scan-goes-date")).toHaveText(withYear(day));
  await review(page).getByTestId("scan-paper-number").fill("23");
  await review(page).locator("[data-action=apply]").click();
  await expect(page.getByTestId("page-body")).toHaveAttribute("data-date", day);
  await expect(page.getByTestId("shared-page")).toHaveCount(0);
});
