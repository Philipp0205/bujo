import { expect, test, type Page } from "@playwright/test";
import { line } from "../fake-ocr.ts";
import { gotoNotebook, openIndexPage, pinClock, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";
import { applyText, openScan } from "./scan-helpers.ts";

const app = useBujo();

// The specs of this file build on each other: the index only grows.
test.describe.configure({ mode: "serial" });

// A 1x1 PNG for the camera. The fake OCR service ignores the pixels and answers the lines the test sets. Never a real page photo.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const photo = { name: "page.png", mimeType: "image/png", buffer: PNG };

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
  app.ocr.failWith(0);
  app.ocr.delay(0);
});

const review = (page: Page) => page.getByTestId("scan-review");
const apply = (page: Page) => review(page).locator("[data-action=apply]");

type Kind = { name: string; number: number; llm: [string | null, string | null]; label: string; where: string; lines: (bullet: "•" | "x") => ReturnType<typeof line>[] };

const KINDS: Kind[] = [
  { name: "daily", number: 5, llm: [null, null], label: "Wed 18.11", where: "2026-11-18", lines: (b) => [line("none", "18.11.2026"), line(b, "Alpha Tag")] },
  { name: "calendar", number: 6, llm: ["calendar", "2026-12"], label: "December 2026", where: "December 2026", lines: (b) => [line("none", "December 2026"), line(b, "4 Mi Konzert Kalender")] },
  { name: "month-task", number: 7, llm: ["month-task", "2026-12"], label: "December 2026, tasks", where: "December 2026", lines: (b) => [line(b, "Steuer Monat")] },
  { name: "future", number: 8, llm: ["future", "2027"], label: "Future log, from Apr 2027", where: "Future log", lines: (b) => [line("none", "Future log 2027"), line("none", "April"), line(b, "Urlaub Zukunft")] },
];

/** Scans the fake page of a kind and opens its review. */
async function scan(page: Page, kind: Kind, bullet: "•" | "x"): Promise<void> {
  app.ocr.setPage(kind.llm[0], kind.llm[1]);
  app.ocr.setLines(kind.lines(bullet));
  app.ocr.setPageNumber(kind.number);
  await page.goto(`${app.baseUrl}/journal`);
  await (await openScan(page)).setFiles(photo);
  await expect(review(page)).toBeVisible();
}

/** The pages of the active notebook as the detail lists them. */
async function detailPages(page: Page): Promise<Array<{ kind: string; ref: string; page: number; number: number; photos: Array<{ id: string }> }>> {
  const list = (await (await page.request.get(`${app.baseUrl}/api/notebooks`)).json()).notebooks as Array<{ id: string; active: boolean }>;
  const id = list.find((notebook) => notebook.active)!.id;
  return (await (await page.request.get(`${app.baseUrl}/api/notebooks/${id}`)).json()).pages;
}

for (const kind of KINDS) {
  test(`a ${kind.name} scan keeps its photo and its page number, and lists in the index with the photo`, async ({ page }) => {
    await scan(page, kind, "•");
    await expect(page.getByTestId("scan-paper-number")).toHaveValue(String(kind.number));
    const uploaded = page.waitForResponse((response) => response.url().includes("/api/page-photos") && response.request().method() === "POST");
    await apply(page).click();
    expect((await uploaded).status()).toBe(201);
    await expect(review(page)).toHaveCount(0);

    const kept = (await detailPages(page)).filter((entry) => entry.number === kind.number);
    expect(kept).toHaveLength(1);
    expect(kept[0].photos).toHaveLength(1);

    await gotoNotebook(page, app.baseUrl);
    await expect(page.getByTestId("log-row").filter({ hasText: kind.label })).toHaveCount(1);
    await expect(page.locator("li", { has: page.getByTestId("log-row").filter({ hasText: kind.label }) }).getByTestId("page-thumb")).toHaveCount(1);
    await openIndexPage(page);
    await expect(page.getByTestId("index-cell").and(page.locator(`[data-number="${kind.number}"]`))).toHaveAttribute("data-photo", "1");
  });
}

test("the calendar page and the tasks page of one month are two pages of the index", async ({ page }) => {
  const months = (await detailPages(page)).filter((entry) => entry.kind === "month");
  expect(months.map((entry) => [entry.ref, entry.number]).sort()).toEqual([["2026-12", 6], ["2026-12", 7]]);
});

for (const kind of KINDS) {
  test(`a rescan of a ${kind.name} page offers to update the line it already has`, async ({ page }) => {
    await scan(page, kind, "x");
    const row = review(page).locator(".scan-row").last();
    await expect(row).toHaveAttribute("data-status", "edited");
    await expect(row.locator('[data-role="note"]')).toContainText("matches, will be marked as done");
    await expect(apply(page)).toHaveText(applyText("Apply 1 update", kind.where, kind.number));
    await apply(page).click();
    await expect(review(page)).toHaveCount(0);
  });
}
