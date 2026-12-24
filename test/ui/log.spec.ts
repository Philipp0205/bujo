import { expect, test, type Page } from "@playwright/test";
import { pinClock, pinnedDay, useBujo } from "./harness.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
});

/** A calendar day as YYYY-MM-DD in the local time zone, n days from today (the page uses the local day too). */
const day = pinnedDay;

/** The heading the page shows for a day: English weekday and German dd.mm. */
function heading(iso: string): string {
  const [year, month, dayOfMonth] = iso.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, dayOfMonth)).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
  return `${weekday} ${iso.slice(8, 10)}.${iso.slice(5, 7)}`;
}

type Seed = { date: string; type: string; title: string; tags?: string[]; time?: string };

/** Creates fake entries through the API with the page's session. Never touches a real list. */
async function seed(page: Page, entries: Seed[]): Promise<void> {
  for (const entry of entries) {
    const response = await page.request.post(`${app.baseUrl}/api/entries`, { data: entry });
    expect(response.status()).toBe(201);
  }
}

const row = (page: Page, title: string) => page.locator(".paper-row", { hasText: title });

test("without a session the daily log sends you to sign in", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${app.baseUrl}/journal`);
  await expect(page).toHaveURL(/\/signin$/);
  await context.close();
});

test("an empty log shows today, two primary tabs, scan and settings, and no error", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto(`${app.baseUrl}/journal`);

  await expect(page.getByRole("heading", { name: "Daily Log", level: 1 })).toBeVisible();
  const today = page.locator(`.paper-day[data-date="${day(0)}"]`);
  await expect(today).toContainText(heading(day(0)));
  await expect(today.locator("[data-testid=today-mark]")).toHaveText("Today");
  await expect(page.locator("[data-testid=today-mark]")).toHaveCount(1);

  await expect(page.locator("[data-action=scan]")).toHaveCount(0);
  await expect(page.locator("#log").getByTestId("open-settings")).toBeVisible();
  const tabs = page.getByRole("navigation", { name: "Main" });
  await expect(tabs.locator(".ak-tab")).toHaveText(["Index", "Today", "Scan", "Migrate"]);
  await expect(page.getByTestId("scan-page")).toBeEnabled();
  await expect(tabs.locator("[data-tab=journal]")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("scan-page")).not.toHaveAttribute("aria-current", "page");
  expect(errors).toEqual([]);
});

test("entries are grouped under day headers with glyph, tag, time and sync dot", async ({ page }) => {
  await seed(page, [
    { date: day(-1), type: "done", title: "Gestern erledigt", tags: ["Arbeit"] },
    { date: day(-1), type: "migrated", title: "Gestern verschoben" },
    { date: day(0), type: "task", title: "Heute Aufgabe", tags: ["Haushalt"] },
    { date: day(0), type: "event", title: "Mittagessen im Café Linde", tags: ["Freizeit"], time: "13:00" },
    { date: day(0), type: "note", title: "Küchengarten, Frühjahr" },
    { date: day(1), type: "scheduled", title: "Vermieter anrufen" },
    { date: day(-30), type: "task", title: "Viel zu alt" },
    { date: day(30), type: "task", title: "Viel zu weit weg" },
  ]);
  await page.goto(`${app.baseUrl}/journal`);
  await expect(row(page, "Heute Aufgabe")).toBeVisible();

  // One page per day: today opens, with its own heading and rows only. Days outside the window show none of their rows here.
  await expect(page.locator(".paper-day")).toHaveText([new RegExp(`^${heading(day(0))}\\s*Today$`)]);
  await expect(page.getByTestId("page-folio")).toHaveText("2");
  await expect(row(page, "Gestern erledigt")).toHaveCount(0);
  await expect(row(page, "Vermieter")).toHaveCount(0);

  // Yesterday is one page back, tomorrow one forward. An older day (a page too) lies before the first day shown here, so there is always a page before.
  await page.getByTestId("page-prev").click();
  await expect(page.locator(".paper-day")).toHaveText([heading(day(-1))]);
  await expect(page.getByTestId("page-body")).toHaveAttribute("data-date", day(-1));
  await expect(page.locator(".paper-row")).toHaveCount(2);
  await expect(page.getByTestId("page-prev")).toBeEnabled();
  await page.getByTestId("page-next").click();
  await page.getByTestId("page-next").click();
  await expect(page.locator(".paper-day")).toHaveText([heading(day(1))]);
  // A day beyond the usual window that still has an open task is a page too, and the last one in paper order.
  await page.getByTestId("page-next").click();
  await expect(page.getByTestId("page-body")).toHaveAttribute("data-date", day(30));
  await expect(row(page, "Viel zu weit weg")).toBeVisible();
  await expect(page.getByTestId("page-next")).toBeDisabled();
  await page.getByTestId("page-prev").click();
  await page.getByTestId("page-prev").click();
  await expect(page.getByTestId("page-body")).toHaveAttribute("data-date", day(0));
  await expect(row(page, "Viel zu alt")).toHaveCount(0);
  await expect(row(page, "Viel zu weit weg")).toHaveCount(0);

  // Each type has its pen-stroke glyph.
  const glyph = (title: string) => row(page, title).locator(".paper-sym svg").getAttribute("data-glyph");
  expect(await glyph("Heute Aufgabe")).toBe("task");
  expect(await glyph("Mittagessen")).toBe("event");
  expect(await glyph("Küchengarten")).toBe("note");
  await page.getByTestId("page-next").click();
  expect(await glyph("Vermieter")).toBe("scheduled");
  await page.getByTestId("page-prev").click();
  await page.getByTestId("page-prev").click();
  expect(await glyph("Gestern erledigt")).toBe("done");
  expect(await glyph("Gestern verschoben")).toBe("migrated");
  await expect(row(page, "Gestern erledigt")).toHaveAttribute("data-type", "done");
  await expect(row(page, "Gestern erledigt").locator(".paper-title")).toHaveCSS("text-decoration-line", "line-through");
  await expect(row(page, "Gestern verschoben")).toHaveCSS("opacity", "0.55");
  await page.getByTestId("page-next").click();

  // Pills under the title: the tag, then the time, or "not synced" when a local task has no tag. The dot says local.
  // A note is never synced, so it shows no label and no dot.
  await expect(row(page, "Heute Aufgabe").locator(".pill")).toHaveText(["Haushalt"]);
  await expect(row(page, "Mittagessen").locator(".pill")).toHaveText(["Freizeit", "13:00"]);
  await expect(row(page, "Küchengarten")).toHaveAttribute("data-sync", "local");
  // The words after its title hold only the "not on paper" mark: no pill and no sync dot.
  await expect(row(page, "Küchengarten").locator(".paper-meta > *")).toHaveCount(1);
  await expect(row(page, "Küchengarten").locator(".paper-meta .paper-off")).toHaveCount(1);
  await expect(row(page, "Küchengarten").locator(".pill")).toHaveCount(0);
  await expect(row(page, "Küchengarten").locator(".sync-mark")).toHaveCount(0);
  await expect(row(page, "Küchengarten")).not.toContainText("not synced");
  await expect(row(page, "Heute Aufgabe").locator(".sync-mark")).toHaveAttribute("data-sync", "local");
});

test("a note and an event show no sync label and no dot, a task next to them still does", async ({ page }) => {
  await seed(page, [
    { date: day(0), type: "note", title: "Notiz ohne Tag" },
    { date: day(0), type: "note", title: "Notiz mit Tag", tags: ["Garten"], time: "08:15" },
    { date: day(0), type: "task", title: "Aufgabe ohne Tag" },
    { date: day(0), type: "event", title: "Termin ohne Tag" },
  ]);
  await page.goto(`${app.baseUrl}/journal`);
  await expect(row(page, "Aufgabe ohne Tag")).toBeVisible();

  await expect(row(page, "Aufgabe ohne Tag").locator(".pill")).toHaveText(["not synced"]);
  await expect(row(page, "Aufgabe ohne Tag").locator(".sync-mark")).toHaveAttribute("data-sync", "local");
  for (const title of ["Notiz ohne Tag", "Termin ohne Tag"]) {
    await expect(row(page, title).locator(".pill")).toHaveCount(0);
    await expect(row(page, title).locator(".sync-mark")).toHaveCount(0);
  }
  await expect(row(page, "Notiz mit Tag").locator(".pill")).toHaveText(["Garten", "08:15"]);
  await expect(row(page, "Notiz mit Tag").locator(".sync-mark")).toHaveCount(0);
  await expect(page.locator('.paper-row[data-type="note"], .paper-row[data-type="event"]', { hasText: /not synced/i })).toHaveCount(0);
});

test("the paper is the page colour, never white, and its dot grid is on the scrolling sheet", async ({ page }, testInfo) => {
  await page.goto(`${app.baseUrl}/journal`);
  await expect(page.locator("[data-testid=today-mark]")).toBeVisible();
  // Computed styles can be empty until fonts and stylesheets have settled, especially under load.
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const dark = testInfo.project.name === "phone-dark";
  const grid = (selector: string) => page.locator(selector).first().evaluate((el) => {
    const style = getComputedStyle(el);
    return { bg: style.backgroundColor, image: style.backgroundImage, size: style.backgroundSize, attachment: style.backgroundAttachment, overflow: style.overflowY };
  });
  const paper = await grid("#log.paper");
  expect(paper.bg).toBe(dark ? "rgb(22, 19, 15)" : "rgb(244, 239, 228)");
  expect(paper.image).toContain("radial-gradient");
  expect(paper.size).toContain("24px 24px");
  // Two layers, both on the scrolling sheet: the margin line and the dots.
  expect(paper.attachment).toBe("local, local");
  expect(paper.overflow).toBe("auto");
  // The body of rows paints nothing of its own: the sheet's one grid runs under it.
  await expect.poll(async () => (await grid("[data-testid=page-body]")).image).toBe("none");
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(dark ? "rgb(22, 19, 15)" : "rgb(244, 239, 228)");
});

test("each entry is a borderless row: the symbol shares the title's line, the tags follow the title on it, a long title wraps", async ({ page }) => {
  const long = "Ein sehr langer Titel, der niemals auf eine Zeile passt und deshalb umbrechen muss ".repeat(2);
  await seed(page, [
    { date: day(0), type: "task", title: "Winzig", tags: ["Haushalt"] },
    { date: day(0), type: "event", title: long, tags: ["Arbeit"], time: "13:00" },
  ]);
  await page.goto(`${app.baseUrl}/journal`);
  await expect(row(page, "Winzig")).toBeVisible();
  await expect(row(page, "Winzig").locator(".pill")).toHaveText(["Haushalt"]);
  await expect(page.locator(".paper-row", { hasText: "Ein sehr langer" }).locator(".pill")).toHaveText(["Arbeit", "13:00"]);
  // Row geometry depends on the font metrics: measure only once the fonts are in and the layout has settled.
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const card = page.locator(".entry-card", { has: row(page, "Winzig") });
  await expect(card.locator(":scope > svg.ink-stroke")).toHaveCount(0);
  const short = row(page, "Winzig");
  const sym = (await short.locator(".paper-sym").boundingBox())!;
  const title = (await short.locator(".paper-title").boundingBox())!;
  const meta = (await short.locator(".paper-meta").boundingBox())!;
  expect(Math.abs(sym.y + sym.height / 2 - (title.y + title.height / 2))).toBeLessThan(4);
  expect(title.x).toBeGreaterThan(sym.x + sym.width - 1);
  // The tag is on the title's own line, after the title, not under it.
  expect(meta.x).toBeGreaterThanOrEqual(title.x + title.width - 1);
  expect(meta.y).toBeLessThan(title.y + title.height);
  await expect(short.locator(".pill")).toHaveText(["Haushalt"]);
  expect((await short.boundingBox())!.height - (await short.getByTestId("digital-actions").boundingBox())!.height).toBe(48);

  const wide = page.locator(".paper-row", { hasText: "Ein sehr langer" });
  const wideTitle = (await wide.locator(".paper-title").boundingBox())!;
  expect(wideTitle.height).toBeGreaterThan(30);
  const clipped = await wide.locator(".paper-body").evaluate((el) => el.scrollWidth > el.clientWidth);
  expect(clipped).toBe(false);
  const rowBox = (await wide.boundingBox())!;
  for (const pill of await wide.locator(".pill").all()) {
    const box = (await pill.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(rowBox.x + rowBox.width);
  }
  await expect(wide.locator(".pill")).toHaveText(["Arbeit", "13:00"]);
});

test("a failing list shows a quiet error with a retry", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/entries?*", (route) => {
    calls += 1;
    return calls === 1 ? route.fulfill({ status: 500, json: { error: "boom" } }) : route.continue();
  });
  await page.goto(`${app.baseUrl}/journal`);
  await expect(page.locator('[data-state="error"]')).toContainText("Could not load the log");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("[data-testid=today-mark]")).toBeVisible();
});
