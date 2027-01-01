import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { BrowserContext, Page } from "@playwright/test";
import { test } from "@playwright/test";
import { loadCalDavConfig } from "../../src/caldav/config.ts";
import { openDb } from "../../src/db.ts";
import { createOcrClient } from "../../src/scan/ocr-client.ts";
import { createSyncService, type SyncService } from "../../src/sync/service.ts";
import { fakeEnv, startFakeCalDav, SYNC_SETTINGS, syncEnv, type FakeCalDav } from "../fake-caldav.ts";
import { startFakeOcr, type FakeOcr } from "../fake-ocr.ts";
import { startApp, signUp, type TestApp } from "../helpers.ts";

/** The id of the newest what's-new entry, read from the shipped catalog (newest first) so a new entry needs no test edit. */
export const WHATS_NEW_NEWEST: string = JSON.parse(
  readFileSync(new URL("../../public/whats-new.json", import.meta.url), "utf8"),
)[0].id;

/** The pinned "now" for specs that assert dates: Sunday 15 November 2026, noon in the browser's local time, so small offsets stay in the same month. */
export const PINNED_NOW = new Date(2026, 10, 15, 12, 0, 0);

/** Fixes the page's Date at PINNED_NOW while timers keep running. Call it before the page loads. With `ticking` the pinned time moves on with real time instead, for specs that read an elapsed time. */
export async function pinClock(page: Page, options: { ticking?: boolean; at?: Date } = {}): Promise<void> {
  const at = options.at ?? PINNED_NOW;
  if (options.ticking) await page.clock.install({ time: at });
  else await page.clock.setFixedTime(at);
  await page.addInitScript(repinReminders, { real: reminderValues(new Date()), pinned: reminderValues(at) });
}

/** The two log reminders' dismissed values for a moment: the day (monthly nudge) and the month (future nudge). */
function reminderValues(now: Date): { day: string; month: string } {
  const pad = (n: number) => String(n).padStart(2, "0");
  const month = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  return { day: `${month}-${pad(now.getDate())}`, month };
}

/**
 * Moves the reminders that signIn() seeded for the real day over to the pinned day. Without it, once the real month differs from the pinned
 * one the future-log nudge is due on the pinned page and its sheet covers the log. A value a spec set itself is left alone.
 */
function repinReminders(values: { real: { day: string; month: string }; pinned: { day: string; month: string } }): void {
  const move = (key: string, real: string, pinned: string) => {
    try {
      if (localStorage.getItem(key) === real) localStorage.setItem(key, pinned);
    } catch {
      /* storage blocked */
    }
  };
  move("bujo-remind-month", values.real.day, values.pinned.day);
  move("bujo-remind-future", values.real.month, values.pinned.month);
}

/** A calendar day as YYYY-MM-DD in the local time zone, n days from the pinned today. */
export function pinnedDay(offset: number): string {
  const date = new Date(PINNED_NOW);
  date.setDate(date.getDate() + offset);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The month n months from the pinned one, as YYYY-MM. */
export function pinnedMonth(ahead: number): string {
  const date = new Date(PINNED_NOW.getFullYear(), PINNED_NOW.getMonth() + ahead, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/** The last day of the month n months from the pinned one: the date a month-task or future item carries. */
export function pinnedLastDay(ahead: number): string {
  const date = new Date(PINNED_NOW.getFullYear(), PINNED_NOW.getMonth() + ahead + 1, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Opens a notebook from the list on the Notes tab (the active one, the first row, unless a name is given) and waits for its detail. */
export async function openNotebook(page: Page, name?: string): Promise<void> {
  const rows = page.getByTestId("notebook-row");
  await (name ? rows.filter({ hasText: name }) : rows.first()).click();
  await page.getByTestId("notebook-title").waitFor();
  await page.locator("#notes [data-state=loading]").waitFor({ state: "detached" });
}

/** Opens the index subpage of the open notebook (the page number grid) and waits for its grid. */
export async function openIndexPage(page: Page): Promise<void> {
  await page.getByTestId("open-index").click();
  await page.getByTestId("notebook-index-title").waitFor();
  await page.getByTestId("index-grid").waitFor();
}

/** Switches the Index to its Pages view (the grid of every page and the list of scanned pages); the Index opens on the handwritten index by default. */
export async function showPagesView(page: Page): Promise<void> {
  await page.getByTestId("index-view-pages").click();
  await page.getByTestId("index-section-daily").waitFor();
}

/** Opens the Index tab (the front page of the notebook), switches to its Pages view and waits until the generated sections are drawn. */
export async function gotoIndex(page: Page, baseUrl: string): Promise<void> {
  await page.goto(`${baseUrl}/journal`);
  await page.getByRole("navigation", { name: "Main" }).locator("[data-tab=heft]").click();
  await page.getByTestId("index-notebook").waitFor();
  await showPagesView(page);
}

/** Goes to the Index and opens the list of notebooks from the notebook's name, where the notes, collections and index are. */
export async function gotoNotes(page: Page, baseUrl: string): Promise<void> {
  await gotoIndex(page, baseUrl);
  await page.getByTestId("index-notebook").click();
  await page.getByTestId("notebook-row").first().waitFor();
}

/**
 * Shows a log view the way a person gets there now (there is no switcher row): Daily is the Today tab, Month (this month's calendar, or the
 * month given as YYYY-MM) and Future are rows of the Index. Waits for the view's own heading.
 */
export async function showView(page: Page, view: "daily" | "month" | "future", month?: string): Promise<void> {
  const bar = page.getByRole("navigation", { name: "Main" });
  if (view === "daily") {
    await bar.locator("[data-tab=journal]").click();
    await page.getByTestId("page-date").waitFor();
    return;
  }
  await bar.locator("[data-tab=heft]").click();
  await page.getByTestId("index-view-pages").click();
  const ref = view === "month" ? month ?? (await page.evaluate(() => (window as unknown as { BujoLog: { dates: { todayIso(): string } } }).BujoLog.dates.todayIso().slice(0, 7))) : "future";
  await page.locator(`[data-testid=home-row][data-kind=${view}][data-ref="${ref}"]`).click();
  await page.getByTestId(`${view}-heading`).waitFor();
}

/** Goes to the Journal's Notebook pane and opens the active notebook, where the notes, collections and index are. */
export async function gotoNotebook(page: Page, baseUrl: string): Promise<void> {
  await gotoNotes(page, baseUrl);
  await openNotebook(page);
}

/** Opens a saved free note from the Notes screen (notes are on no day of the log): its card in the notebook, then its sheet. */
export async function openSavedNote(page: Page, baseUrl: string, title: string): Promise<void> {
  await gotoNotebook(page, baseUrl);
  await openNoteCard(page, title);
}

/**
 * On the Notes tab with the notebook list showing (where a saved scan lands): opens the notebook, then the sheet of the note with this title.
 * A free note is a title row; a note filed on a collection (a scanned page) is read on its collection's page, so that collection (found through the API) is opened first.
 */
export async function openNoteCard(page: Page, title: string): Promise<void> {
  const onPage = page.locator(".paper-row", { hasText: title });
  if (await page.getByTestId("collection-page").isVisible()) {
    await onPage.locator('[data-action="open-entry"]').click();
    await page.getByTestId("note-sheet").waitFor();
    return;
  }
  if (!(await page.getByTestId("notebook-title").isVisible())) await openNotebook(page);
  const free = page.getByTestId("note-list").getByTestId("note-row").filter({ hasText: title });
  const listed = await page.request.get(`${new URL(page.url()).origin}/api/entries?kind=notes`);
  const note = ((await listed.json()).entries as Array<{ title: string; collectionId: string | null }>).find((entry) => entry.title === title);
  // A free note waits for its row (the list may still be drawing); a filed one opens its collection first.
  if (!note?.collectionId) await free.click();
  else {
    await page.locator(`[data-testid=collection-row][data-id="${note.collectionId}"]`).click();
    await onPage.locator('[data-action="open-entry"]').click();
  }
  await page.getByTestId("note-sheet").waitFor();
}

/** The localStorage keys of the two log reminders (public/js/log/remind/store.js). */
export const REMIND_MONTHLY_KEY = "bujo-remind-month";
export const REMIND_FUTURE_KEY = "bujo-remind-future";
export const REMIND_MONTHLY_SNOOZE_KEY = "bujo-remind-month-snooze";
export const REMIND_FUTURE_SNOOZE_KEY = "bujo-remind-future-snooze";

/** Marks both reminders as dismissed for today and this month, unless a key is already set, so specs that are not about them stay stable. */
function seedReminders(): void {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const month = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  const set = (key: string, value: string) => {
    try {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
    } catch {
      /* storage blocked */
    }
  };
  set("bujo-remind-month", `${month}-${pad(now.getDate())}`);
  set("bujo-remind-future", month);
}

export type Harness = {
  baseUrl: string;
  fake: FakeCalDav;
  /** The fake OCR service the app talks to. It answers a fixed page. */
  ocr: FakeOcr;
  /** The recovery code of the seeded account. Empty when seedUser is false. */
  recoveryCode: string;
  /** The folder this app keeps page photos in (a temp dir). */
  photoDir: string;
  /** The mails the app "sent". Nothing real is ever sent. */
  mailer: TestApp["mailer"];
  /** Puts the seeded account's session cookie into the page's browser context. */
  signIn(target: Page | BrowserContext): Promise<void>;
};

/**
 * Starts a fake CalDAV server and the app on random 127.0.0.1 ports for one spec file, with an in-memory
 * database and the kit's stub mailer. Never reaches a real Nextcloud or a real mail provider.
 * By default one account exists already: call signIn(page) to be signed in. Pass seedUser: false to start
 * with no account at all (first-run sign-up). Pass emailOff: true to start the server without a mailer.
 * The browser, viewport and color scheme come from the Playwright project (playwright.config.ts).
 */
export function useBujo(options: { failCalDav?: number; seedUser?: boolean; emailOff?: boolean; sync?: boolean } = {}): Harness {
  const ctx: { fake?: FakeCalDav; ocr?: FakeOcr; app?: TestApp; sync?: SyncService; cookie?: string; recoveryCode?: string; photoDir?: string } = {};
  const seed = options.seedUser !== false;
  // Every page starts on the pinned day, so no spec follows the calendar. A spec can pin again (another day, or ticking).
  test.beforeEach(async ({ page }) => {
    await pinClock(page);
  });
  test.beforeAll(async () => {
    const fake = await startFakeCalDav(options.failCalDav ? { failWith: options.failCalDav } : {});
    const ocr = await startFakeOcr();
    const env = options.sync ? syncEnv(fake) : fakeEnv(fake);
    const db = openDb(":memory:");
    const sync = options.sync
      ? createSyncService({ db, caldav: loadCalDavConfig(env)!, sync: { ...SYNC_SETTINGS }, log: () => undefined })
      : undefined;
    // Page photos go to a temp folder that is removed after the spec, never next to a real database.
    ctx.photoDir = mkdtempSync(path.join(os.tmpdir(), "bujo-ui-page-photos-"));
    // The server's clock starts at PINNED_NOW and moves on with real time, so it agrees with the pinned browser day.
    const serverStart = Date.now();
    const app = await startApp({
      db,
      sync,
      now: () => PINNED_NOW.getTime() + (Date.now() - serverStart),
      photoDir: ctx.photoDir,
      ocr: createOcrClient(ocr.url),
      ...(options.emailOff ? { mailer: undefined } : {}),
    });
    ctx.fake = fake;
    ctx.ocr = ocr;
    ctx.app = app;
    ctx.sync = sync;
    if (seed) {
      const signed = await signUp(app.base);
      ctx.cookie = signed.cookie;
      ctx.recoveryCode = signed.recoveryCode;
    }
  });
  test.afterAll(async () => {
    // A push still in flight must end before the database closes under it.
    await ctx.sync?.idle();
    await ctx.app?.close();
    await ctx.ocr?.close();
    await ctx.fake?.close();
    if (ctx.photoDir) rmSync(ctx.photoDir, { recursive: true, force: true });
  });
  return {
    get baseUrl() {
      return ctx.app!.base;
    },
    get fake() {
      return ctx.fake!;
    },
    get ocr() {
      return ctx.ocr!;
    },
    get recoveryCode() {
      return ctx.recoveryCode ?? "";
    },
    get photoDir() {
      return ctx.photoDir!;
    },
    get mailer() {
      return ctx.app!.mailer;
    },
    async signIn(target) {
      if (!ctx.cookie) throw new Error("useBujo({ seedUser: false }) has no account to sign in to");
      const context = "context" in target && typeof target.context === "function" ? target.context() : (target as BrowserContext);
      const [name, value] = ctx.cookie.split("=");
      await context.addCookies([{ name, value, url: ctx.app!.base }]);
      await context.addInitScript(seedReminders);
    },
  };
}
