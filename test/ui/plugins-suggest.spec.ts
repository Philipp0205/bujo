import { expect, test, type Page } from "@playwright/test";
import { pinClock, pinnedDay, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

const STATE_KEY = "bujo.plugins.enabled";

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

/** Saves one plugin as switched off before any page script runs. */
async function switchOff(page: Page, id: string): Promise<void> {
  await page.addInitScript(([key, off]) => localStorage.setItem(key, JSON.stringify({ [off]: false })), [STATE_KEY, id]);
}

const row = (page: Page, id: string) => page.locator(`[data-plugin-id='${id}']`);
const strip = (page: Page) => page.getByTestId("suggest-strip");
const line = (page: Page) => page.locator(".paper-line .paper-edit-input");
const chips = (page: Page) => page.locator(".sheet-chips .pill");

/** A fake tagged entry on the pinned day, so the tag pool has something to suggest. */
async function seedTag(page: Page): Promise<void> {
  const data = { date: pinnedDay(0), type: "note", title: "Zaun", tags: ["Gartenzaun"] };
  expect((await page.request.post(`${app.baseUrl}/api/entries`, { data })).status()).toBe(201);
}

/** Opens a new line on today and focuses its title. */
async function newLine(page: Page): Promise<void> {
  await page.goto(app.baseUrl);
  await page.locator("[data-action=add-entry]").click();
  await expect(line(page)).toBeFocused();
}

/** The entries stored for a day. */
async function stored(page: Page, offset: number): Promise<Array<{ title: string; tags: string[] }>> {
  const day = pinnedDay(offset);
  const response = await page.request.get(`${app.baseUrl}/api/entries?from=${day}&to=${day}`);
  return (await response.json()).entries;
}

test("Settings > Plugins lists the tag and date suggestions with switches that are on", async ({ page }) => {
  await page.goto(`${app.baseUrl}/settings`);
  await expect(row(page, "bujo.tag-suggest")).toContainText("Tag suggestions");
  await expect(row(page, "bujo.tag-suggest").getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await expect(row(page, "bujo.date-suggest")).toContainText("Date suggestions");
  await expect(row(page, "bujo.date-suggest").getByRole("switch")).toHaveAttribute("aria-checked", "true");
});

test("with bujo.tag-suggest off, a # word shows no strip, @mo still does, and the tag still saves", async ({ page }) => {
  await seedTag(page);
  await switchOff(page, "bujo.tag-suggest");
  await newLine(page);
  await page.keyboard.type("Rechnung #gart");
  await page.waitForTimeout(300);
  await expect(strip(page)).toBeHidden();
  await page.keyboard.type("enzaun ");
  await expect(chips(page)).toHaveText(["Gartenzaun"]);
  await page.keyboard.type("@mo");
  await expect(strip(page)).toBeVisible();
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await expect(strip(page)).toBeHidden();
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await stored(page, 0)).find((entry) => entry.title === "Rechnung")?.tags).toEqual(["Gartenzaun"]);
});

test("with bujo.date-suggest off, @mo shows no strip, # still does, and a typed @morgen still saves", async ({ page }) => {
  await seedTag(page);
  await switchOff(page, "bujo.date-suggest");
  await newLine(page);
  await page.keyboard.type("Mira anrufen @mo");
  await page.waitForTimeout(300);
  await expect(strip(page)).toBeHidden();
  await page.keyboard.type("rgen ");
  await expect(chips(page)).toHaveCount(1);
  await page.keyboard.type("#gart");
  await expect(strip(page)).toBeVisible();
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await expect(strip(page)).toBeHidden();
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await stored(page, 1)).map((entry) => entry.title)).toContain("Mira anrufen");
});
