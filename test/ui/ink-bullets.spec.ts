import { expect, test, type Page } from "@playwright/test";
import { pinClock, pinnedDay, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

const made: string[] = [];

test.afterEach(async ({ page }) => {
  for (const id of made.splice(0)) await page.request.delete(`${app.baseUrl}/api/entries/${id}`);
});

/** Today as YYYY-MM-DD in the local time zone, which is the day the page shows. */
const today = () => pinnedDay(0);

/** A fake entry through the API with the page's session. Never a real list. */
async function seed(page: Page, type: string, title: string): Promise<void> {
  const response = await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: today(), type, title } });
  expect(response.status()).toBe(201);
  made.push((await response.json()).entry.id);
}

const row = (page: Page, title: string) => page.locator(".paper-row", { hasText: title });

async function openLog(page: Page): Promise<void> {
  await page.goto(`${app.baseUrl}/journal`);
  await expect(page.getByRole("heading", { name: "Daily Log", level: 1 })).toBeVisible();
}

const KINDS = ["task", "done", "migrated", "scheduled", "note", "event"];

test("every bullet kind is an svg of pen strokes with its type on it", async ({ page }) => {
  for (const kind of KINDS) await seed(page, kind, `Bullet ${kind}`);
  await openLog(page);
  for (const kind of KINDS) {
    const svg = row(page, `Bullet ${kind}`).locator(".paper-sym svg.ink-bullet");
    await expect(svg).toHaveAttribute("data-glyph", kind);
    await expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(await svg.locator("path").count()).toBeGreaterThan(0);
  }
  await expect(row(page, "Bullet done").locator("svg path")).toHaveCount(2);
  await expect(row(page, "Bullet note").locator(".paper-sym")).toHaveAttribute("aria-label", "Note");
});
