import { expect, test, type Page } from "@playwright/test";
import { pinClock, pinnedDay, useBujo } from "./harness.ts";
import { openScan } from "./scan-helpers.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  // The install banner would sit over the sheets, so it is dismissed for the session before any page script runs.
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
});

/** A calendar day as YYYY-MM-DD in the local time zone, n days from today (the page uses the local day too). */
const day = pinnedDay;

/** One note through the API, so nothing is pushed anywhere. Each test uses its own day. */
async function seed(page: Page, offset: number, title: string): Promise<void> {
  const response = await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: day(offset), type: "note", title } });
  expect(response.status()).toBe(201);
}

const log = (page: Page) => page.getByRole("main", { name: "Daily Log" });
const inbox = (page: Page) => page.getByTestId("inbox-sheet");

/** The address of the log on the page of a day, n days from today. The log keeps ?day= in its address. */
function dayUrl(offset: number): string {
  return `${app.baseUrl}/?day=${day(offset)}`;
}

/** Opens the log on the page of a day (the day a test seeded). */
async function openDay(page: Page, offset: number): Promise<void> {
  await page.goto(dayUrl(offset));
  await expect(page.getByTestId("page-body")).toHaveAttribute("data-date", day(offset));
}

test("Back closes the Inbox sheet and stays on the log", async ({ page }) => {
  await seed(page, 1, "Eins");
  await openDay(page, 1);
  const tabs = page.getByRole("navigation", { name: "Main" });
  await expect(tabs).toBeVisible();
  await page.getByTestId("inbox-open").click();
  await expect(inbox(page)).toBeVisible();

  await page.goBack();
  await expect(inbox(page)).toBeHidden();
  await expect(tabs).toBeVisible();
  await expect(page).toHaveURL(dayUrl(1));
  await expect(log(page)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Daily Log" })).toBeVisible();
});

test("closing the Inbox sheet inside the app leaves no extra history entry", async ({ page }) => {
  await seed(page, 5, "Fuenf");
  await page.goto(`${app.baseUrl}/settings`);
  await openDay(page, 5);
  await expect(log(page)).toBeVisible();
  await page.getByTestId("inbox-open").click();
  await expect(inbox(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(inbox(page)).toBeHidden();
  // The kit drops the sheet's entry with history.go(-1). Wait until that has landed.
  await expect.poll(() => page.evaluate(() => history.state)).toBeNull();
  // One Back reaches the page before the log, so the closed sheet left no entry behind.
  await page.goBack();
  await expect(page).toHaveURL(`${app.baseUrl}/settings`);
});

test("Back from settings returns to the log", async ({ page }) => {
  await page.goto(app.baseUrl);
  await page.getByRole("button", { name: "Account" }).click();
  await expect(page).toHaveURL(`${app.baseUrl}/settings`);
  await expect(page.locator("[data-action=open-whats-new]")).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(`${app.baseUrl}/`);
  await expect(log(page)).toBeVisible();
});

test("settings opened first sends Back to the log", async ({ page }) => {
  await page.goto(app.baseUrl);
  // A popup has no earlier history entry, like the installed app started on this page.
  const [first] = await Promise.all([
    page.waitForEvent("popup"),
    page.evaluate((url) => { window.open(url); }, `${app.baseUrl}/settings`),
  ]);
  await expect(first.locator("[data-action=open-whats-new]")).toBeVisible();
  expect(await first.evaluate(() => history.length)).toBe(2);

  await first.goBack();
  await expect(first).toHaveURL(`${app.baseUrl}/`);
  await expect(log(first)).toBeVisible();
});

test("Back closes the scan camera and stays on the log", async ({ page }) => {
  await page.goto(app.baseUrl);
  await openScan(page);
  await expect(page.getByTestId("scan-screen")).toBeVisible();

  await page.goBack();
  await expect(page.getByTestId("scan-screen")).toHaveCount(0);
  await expect(page).toHaveURL(`${app.baseUrl}/`);
  await expect(log(page)).toBeVisible();
});
