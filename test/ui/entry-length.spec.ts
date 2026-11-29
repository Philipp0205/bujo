import { expect, test, type Locator, type Page } from "@playwright/test";
import { pinClock, pinnedDay, useBujo } from "./harness.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
});

const day = pinnedDay;
const today = (page: Page) => page.locator(`.paper-day-group[data-date="${day(0)}"]`);
const field = (page: Page) => page.locator(".paper-line .paper-edit-input");

/** A dictated paragraph of 2000+ characters, unique per tag so each test finds its own row. */
function dictation(tag: string): string {
  const words = `${tag} sprachdiktat mit vielen Worten die niemals auf eine Zeile passen`.split(" ");
  let text = "";
  for (let i = 0; text.length < 2100; i++) text += `${words[i % words.length]}${i} `;
  return text.trim();
}

/** Loads a bujo URL, retrying the ERR_ABORTED that a service-worker takeover can throw on the first goto. */
async function openPage(page: Page, url: string = app.baseUrl): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await page.goto(url);
      break;
    } catch (error) {
      if (attempt >= 2 || !String(error).includes("ERR_ABORTED")) throw error;
    }
  }
}

/** Opens a new line on today and returns its field. */
async function openLine(page: Page): Promise<Locator> {
  await openPage(page);
  await page.locator("[data-action=add-entry]").click();
  await expect(field(page)).toBeFocused();
  return field(page);
}

/** Drops the whole text into the field as one insertText input event, like a phone dictation dump. */
async function insertAtOnce(input: Locator, text: string): Promise<void> {
  await input.evaluate((el, value) => {
    const area = el as HTMLTextAreaElement;
    area.setRangeText(value, 0, area.value.length, "end");
    area.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: value }));
  }, text);
}

/** Types the text as an IME composition: growing chunks of composing input, then compositionend. */
async function composeIn(input: Locator, text: string): Promise<void> {
  await input.evaluate(async (el, value) => {
    const area = el as HTMLTextAreaElement;
    area.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true, data: "" }));
    for (let end = 400; end < value.length + 400; end += 400) {
      const part = value.slice(0, Math.min(end, value.length));
      area.value = part;
      area.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertCompositionText", data: part, isComposing: true }));
      area.dispatchEvent(new CompositionEvent("compositionupdate", { bubbles: true, data: part }));
    }
    area.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: value }));
  }, text);
}

/** The titles the API holds for today. */
async function storedTitles(page: Page): Promise<string[]> {
  const response = await page.request.get(`${app.baseUrl}/api/entries?from=${day(0)}&to=${day(0)}`);
  return ((await response.json()).entries as Array<{ title: string }>).map((entry) => entry.title);
}

/** Checks the text is whole in the API and in the log row after a reload, and that the row wraps inside the page. */
async function expectSavedWhole(page: Page, text: string, probe: string): Promise<void> {
  await expect(today(page).locator(".paper-row[data-id]", { hasText: probe })).toBeVisible();
  expect(await storedTitles(page)).toContain(text);
  await openPage(page);
  const title = today(page).locator(".paper-row[data-id]", { hasText: probe }).locator(".paper-title");
  await expect(title).toHaveText(text);
  await expectWraps(page, title);
}

/** The title is taller than one line, sits inside the viewport width and wraps anywhere. */
async function expectWraps(page: Page, title: Locator): Promise<void> {
  const box = (await title.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
  expect(box.height).toBeGreaterThan(200);
  expect(await title.evaluate((el) => getComputedStyle(el).overflowWrap)).toBe("anywhere");
  expect(await title.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
}

test("one big insertText keeps every character, saves, and wraps in the log", async ({ page }) => {
  const text = dictation("alpha");
  const input = await openLine(page);
  await insertAtOnce(input, text);
  expect(await input.inputValue()).toBe(text);
  await page.keyboard.press("Enter");
  await expectSavedWhole(page, text, "alpha0");
});

test("a composition of 2000+ characters keeps every character and saves", async ({ page }) => {
  const text = dictation("beta");
  const input = await openLine(page);
  await composeIn(input, text);
  expect(await input.inputValue()).toBe(text);
  await page.keyboard.press("Enter");
  await expectSavedWhole(page, text, "beta0");
});
