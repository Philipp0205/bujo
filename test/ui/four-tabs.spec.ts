import { expect, test, type Page } from "@playwright/test";
import { pinClock, pinnedDay, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

/** Every test starts from an empty log: all entries of the throwaway account go. */
test.afterEach(async ({ page }) => {
  const response = await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedDay(-60)}&to=${pinnedDay(10)}`);
  for (const entry of (await response.json()).entries as Array<{ id: string }>) await page.request.delete(`${app.baseUrl}/api/entries/${entry.id}`);
});

const bar = (page: Page) => page.getByRole("navigation", { name: "Main" });

test("the tab bar has Index, Today, Scan and Migrate", async ({ page }) => {
  await page.goto(app.baseUrl);
  await expect(bar(page).locator(".ak-tab")).toHaveText(["Index", "Today", "Scan", "Migrate"]);
  await expect(bar(page).locator("[data-tab=journal]")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("scan-page")).toBeVisible();
});

test("there is no Backlog: not in the tab bar, and its page and API are gone", async ({ page }) => {
  await page.goto(app.baseUrl);
  await expect(bar(page)).not.toContainText("Backlog");
  expect((await page.request.get(`${app.baseUrl}/backlog`)).status()).toBe(404);
  expect((await page.request.get(`${app.baseUrl}/api/backlog`)).status()).toBe(404);
});

test("the app starts on the daily log and Enter adds an item on the sticky note", async ({ page }) => {
  await page.goto(app.baseUrl);
  const field = page.getByTestId("sticky-input");
  await field.fill("Brot kaufen");
  await field.press("Enter");
  await expect(page.locator(".paper-row").filter({ hasText: "Brot kaufen" })).toBeVisible();
  await expect(field).toHaveValue("");
  const listed = await (await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedDay(0)}&to=${pinnedDay(0)}`)).json();
  expect(listed.entries.map((entry: { title: string }) => entry.title)).toEqual(["Brot kaufen"]);
});

test("the sticky note keeps written and Copy all, and the page row keeps edit and delete", async ({ page }) => {
  await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: pinnedDay(0), type: "task", title: "Zahnarzt anrufen" } });
  await page.goto(app.baseUrl);
  const line = page.getByTestId("sticky-line").filter({ hasText: "Zahnarzt anrufen" });
  const row = page.locator(".paper-row").filter({ hasText: "Zahnarzt anrufen" });
  await expect(row.locator("[data-action=digital-edit]")).toBeVisible();
  await expect(row.locator("[data-action=digital-delete]")).toBeVisible();
  await expect(page.getByTestId("copy-all")).toBeEnabled();
  await line.locator("[data-action=sticky-written]").click();
  await expect(line).toHaveAttribute("data-written", "true");
  await expect(page.getByTestId("copy-all")).toBeDisabled();
});

test("the tabs switch in place and each tab has a Settings link", async ({ page }) => {
  await page.goto(app.baseUrl);
  await bar(page).getByRole("button", { name: "Migrate" }).click();
  await expect(page).toHaveURL(`${app.baseUrl}/open`);
  await expect(page.getByRole("heading", { name: "Migrate", level: 1 })).toBeVisible();
  await expect(page.getByTestId("open-settings").locator("visible=true")).toHaveCount(1);
  await bar(page).locator("[data-tab=journal]").click();
  await expect(page).toHaveURL(`${app.baseUrl}/journal`);
  await expect(page.getByTestId("page-head")).toBeVisible();
  await page.getByTestId("open-settings").locator("visible=true").click();
  await expect(page).toHaveURL(`${app.baseUrl}/settings`);
  await page.getByTestId("settings-back").click();
  await expect(page).toHaveURL(`${app.baseUrl}/`);
});

test("the Migrate tab groups by age, shows the page or date or Inbox, and only a bullet and a close button per row", async ({ page }) => {
  const make = (date: string, title: string, extra: object = {}) => page.request.post(`${app.baseUrl}/api/entries`, { data: { date, type: "task", title, ...extra } });
  const written = async (title: string, date: string) => {
    const made = await make(date, title);
    await page.request.post(`${app.baseUrl}/api/entries/${(await made.json()).entry.id}/written`);
  };
  await written("heute geschrieben", pinnedDay(0));
  await make(pinnedDay(0), "heute im Posteingang");
  await written("gestern offen", pinnedDay(-1));
  await written("diese Woche offen", pinnedDay(-4));
  await written("alt offen", pinnedDay(-20));
  await make(pinnedDay(-2), "erledigt", { type: "done" });
  await page.goto(`${app.baseUrl}/open`);
  const groups = page.getByTestId("open-group");
  await expect(groups.locator(".todo-day-head")).toHaveText(["Today", "Yesterday", "This week", "Older"]);
  const today = groups.filter({ hasText: "Today" });
  await expect(today.getByTestId("open-row")).toHaveCount(2);
  await expect(today.getByTestId("open-row").filter({ hasText: "heute im Posteingang" }).getByTestId("open-place")).toHaveText("Inbox");
  await expect(groups.filter({ hasText: "Yesterday" }).getByTestId("open-place")).toHaveText("Sat 14.11");
  await expect(groups.filter({ hasText: "Older" }).getByTestId("open-place")).toHaveText(/\d\d\.\d\d/);
  await expect(page.getByText("erledigt")).toHaveCount(0);
  await expect(page.getByTestId("open-page").locator("button, a, input, [role=button]")).toHaveCount(2 * (await page.getByTestId("open-row").count()) + 1);
  await expect(page.getByTestId("open-page").locator("button:not([data-testid=open-close]):not([data-testid=migrate-bullet]):not([data-testid=migrate-all])")).toHaveCount(0);
  await page.getByTestId("open-row").first().dispatchEvent("click");
  await page.getByTestId("open-row").first().dispatchEvent("contextmenu");
  await expect(page.getByTestId("open-page").locator("[data-state=editing], .ak-sheet")).toHaveCount(0);
});

test("the Open tab shows a quiet empty state when nothing is open", async ({ page }) => {
  await page.goto(`${app.baseUrl}/open`);
  await expect(page.locator("[data-state=empty]")).toHaveText("Nothing is open. Everything is done or moved on.");
});

test("an Open row without a notebook page number shows its date", async ({ page }) => {
  const made = await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: pinnedDay(-1), type: "task", title: "auf Seite 12" } });
  await page.request.post(`${app.baseUrl}/api/entries/${(await made.json()).entry.id}/written`);
  await page.goto(`${app.baseUrl}/open`);
  await expect(page.getByTestId("open-place")).toHaveText("Sat 14.11");
});
