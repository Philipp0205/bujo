import { expect, test, type Page } from "@playwright/test";
import { pinClock, pinnedDay, pinnedMonth, REMIND_FUTURE_KEY, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
});

/** A calendar day as YYYY-MM-DD in the local time zone, n days from today. */
function day(offset: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Opens select mode on a fresh fake entry through a clock-frozen long press. */
async function selectOne(page: Page, title: string): Promise<void> {
  const made = await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: day(20), type: "task", title } });
  expect(made.status()).toBe(201);
  await page.goto(`${app.baseUrl}/?day=${day(20)}`);
  await page.waitForLoadState("networkidle");
  const row = page.locator(".paper-row", { hasText: title });
  await row.evaluate((node) => node.scrollIntoView({ block: "center" }));
  const box = (await row.boundingBox())!;
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 60_000));
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.clock.runFor(650);
  await page.mouse.up();
  await expect(page.getByTestId("select-bar")).toBeVisible();
}

const plugin = (page: Page) => page.locator("[data-plugin-id='bujo.bulk-delete']");

test("the Plugins page lists the plugin with name, description and a switch that is on, and no version", async ({ page }) => {
  await page.goto(`${app.baseUrl}/plugins`);
  await expect(plugin(page)).toContainText("Bulk delete");
  await expect(plugin(page)).toContainText("Delete several entries");
  await expect(plugin(page)).not.toContainText("Version");
  await expect(plugin(page).getByRole("switch")).toHaveAttribute("aria-checked", "true");
});

test("the Plugins page has both section headings, a two-column grid and the community empty state", async ({ page }) => {
  await page.goto(`${app.baseUrl}/plugins`);
  await expect(page.getByRole("heading", { name: "Plugins", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Core plugins", level: 2 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Community plugins", level: 2 })).toBeVisible();
  await expect(page.locator("[data-empty=community]")).toHaveText("No community plugins yet.");
  const cards = page.locator("[data-list=core] > [data-plugin-id]");
  expect(await cards.count()).toBeGreaterThan(4);
  const lefts = await cards.evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().left)));
  expect(new Set(lefts).size).toBe(2);
  const box = (await cards.first().boundingBox())!;
  expect(box.width).toBeLessThan(195);
});

test("pressing anywhere on a card toggles it, a key works too, and the card shows On or Off", async ({ page }) => {
  await page.goto(`${app.baseUrl}/plugins`);
  const card = plugin(page);
  await expect(card).toHaveAttribute("data-on", "true");
  await expect(card.locator(".bj-plugin-state")).toContainText("On");
  await card.locator(".bj-plugin-desc").click();
  await expect(card.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(card).toHaveAttribute("data-on", "false");
  await expect(card.locator(".bj-plugin-state")).toContainText("Off");
  await card.getByRole("switch").focus();
  await page.keyboard.press("Space");
  await expect(card.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Enter");
  await expect(card.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  const size = (await card.getByRole("switch").boundingBox())!;
  expect(size.width).toBeGreaterThan(120);
});

test("a core card is not pressable: no switch, no button", async ({ page }) => {
  await page.goto(`${app.baseUrl}/plugins`);
  const core = page.locator("[data-plugin-id='bujo.theme']");
  await expect(core).toContainText("Always on");
  await expect(core.getByRole("switch")).toHaveCount(0);
  await expect(core.getByRole("button")).toHaveCount(0);
});

test("a toggleable card keeps its choice after a reload", async ({ page }) => {
  await page.goto(`${app.baseUrl}/plugins`);
  await plugin(page).getByRole("switch").click();
  await expect(plugin(page).getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await page.reload();
  await expect(plugin(page).getByRole("switch")).toHaveAttribute("aria-checked", "false");
});

test("Settings has a link to the Plugins page instead of the plugin switches, and the link opens it", async ({ page }) => {
  await page.goto(`${app.baseUrl}/settings`);
  await expect(page.locator("[data-section=plugins]")).toBeVisible();
  await expect(page.locator("[data-plugin-id]")).toHaveCount(0);
  await expect(page.locator("[data-action=toggle-plugin]")).toHaveCount(0);
  await page.locator("[data-action=open-plugins]").click();
  await expect(page).toHaveURL(/\/plugins$/);
  await expect(page.getByRole("heading", { name: "Core plugins", level: 2 })).toBeVisible();
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/settings$/);
});

test("switching bulk delete off removes Delete from the select bar, and on brings it back", async ({ page }) => {
  await page.goto(`${app.baseUrl}/plugins`);
  await plugin(page).getByRole("switch").click();
  await expect(plugin(page).getByRole("switch")).toHaveAttribute("aria-checked", "false");

  await selectOne(page, "Ohne Loeschen");
  await expect(page.locator("[data-action=select-copy]")).toBeVisible();
  await expect(page.getByTestId("select-delete")).toHaveCount(0);

  await page.goto(`${app.baseUrl}/plugins`);
  await expect(plugin(page).getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await plugin(page).getByRole("switch").click();
  await expect(plugin(page).getByRole("switch")).toHaveAttribute("aria-checked", "true");

  await selectOne(page, "Mit Loeschen");
  await expect(page.getByTestId("select-delete")).toBeEnabled();
  await page.getByTestId("select-delete").click();
  await page.getByTestId("select-delete-confirm").click();
  await expect(page.locator(".paper-row", { hasText: "Mit Loeschen" })).toHaveCount(0);
});

const row = (page: Page, id: string) => page.locator(`[data-plugin-id='${id}']`);
const FEEL_KEY = "bujo-feedback";

/** The settings sections top to bottom, each named by its section, card or button marker. */
const sectionOrder = (page: Page) =>
  page.locator("#app > section").evaluateAll((nodes) =>
    nodes.map((node) => (node as HTMLElement).dataset.section ?? node.querySelector("[data-card]")?.getAttribute("data-card") ?? node.querySelector("[data-action]")?.getAttribute("data-action") ?? "?"));

test("the Plugins page shows theme and font as Always on, and sound and haptics with a switch", async ({ page }) => {
  await page.goto(`${app.baseUrl}/plugins`);
  for (const id of ["bujo.theme", "bujo.font"]) {
    await expect(row(page, id).locator(`[data-plugin-core='${id}']`)).toHaveText("Always on");
    await expect(row(page, id).getByRole("switch")).toHaveCount(0);
  }
  await expect(row(page, "bujo.feel")).toContainText("Sound and haptics");
  await expect(row(page, "bujo.feel").getByRole("switch")).toHaveAttribute("aria-checked", "true");
});

test("the settings sections keep their order", async ({ page }) => {
  await page.goto(`${app.baseUrl}/settings`);
  await expect(page.locator("[data-section=feel]")).toBeVisible();
  expect(await sectionOrder(page)).toEqual(["account", "theme", "font", "feel", "plugins", "new-token-form", "whats-new", "sign-out"]);
});

test("switching sound and haptics off on the Plugins page removes its settings section, and on brings it back", async ({ page }) => {
  await page.goto(`${app.baseUrl}/plugins`);
  await row(page, "bujo.feel").getByRole("switch").click();
  await expect(row(page, "bujo.feel").getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await page.goto(`${app.baseUrl}/settings`);
  await expect(page.locator("[data-section=plugins]")).toBeVisible();
  await expect(page.locator("[data-section=feel]")).toHaveCount(0);
  expect(await sectionOrder(page)).toEqual(["account", "theme", "font", "plugins", "new-token-form", "whats-new", "sign-out"]);
  await page.goto(`${app.baseUrl}/plugins`);
  await row(page, "bujo.feel").getByRole("switch").click();
  await page.goto(`${app.baseUrl}/settings`);
  await expect(page.locator("[data-section=feel]")).toBeVisible();
});

test("with bujo.feel off, a done tick never vibrates even when the stored choice is on", async ({ page }) => {
  await pinClock(page);
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
  // The future-log nudge is marked as seen for the pinned month, so its sheet never sits over the tick.
  await page.addInitScript(([key, remind, month]) => {
    localStorage.setItem(key, "on");
    localStorage.setItem(remind, month);
    const calls: number[] = [];
    (window as unknown as { __vib: number[] }).__vib = calls;
    navigator.vibrate = (ms) => (calls.push(Number(ms)), true);
  }, [FEEL_KEY, REMIND_FUTURE_KEY, pinnedMonth(0)]);
  const vibrations = () => page.evaluate(() => (window as unknown as { __vib: number[] }).__vib.length);
  const tick = async (title: string) => {
    const made = await page.request.post(`${app.baseUrl}/api/entries`, { data: { date: pinnedDay(0), type: "task", title } });
    expect(made.status()).toBe(201);
    await page.goto(app.baseUrl);
    await page.waitForFunction(() => !!document.querySelector(".paper-add"));
    const entry = page.locator(".paper-row", { hasText: title });
    await entry.getByTestId("toggle-done").click();
    await expect(entry.locator(".ink-bullet")).toHaveAttribute("data-glyph", "done");
  };

  await page.goto(`${app.baseUrl}/plugins`);
  await row(page, "bujo.feel").getByRole("switch").click();
  await tick("Still");
  expect(await vibrations()).toBe(0);

  await page.goto(`${app.baseUrl}/plugins`);
  await row(page, "bujo.feel").getByRole("switch").click();
  await tick("Laut");
  expect(await vibrations()).toBe(1);
});

test("the Plugins page shows What's new as Always on, and Agent tokens with a switch that is on", async ({ page }) => {
  await page.goto(`${app.baseUrl}/plugins`);
  await expect(row(page, "bujo.whats-new").locator("[data-plugin-core='bujo.whats-new']")).toHaveText("Always on");
  await expect(row(page, "bujo.whats-new").getByRole("switch")).toHaveCount(0);
  await expect(row(page, "bujo.agent-tokens")).toContainText("Agent tokens");
  await expect(row(page, "bujo.agent-tokens").getByRole("switch")).toHaveAttribute("aria-checked", "true");
});

test("switching Agent tokens off on the Plugins page removes its settings section, also after a reload, and on brings it back", async ({ page }) => {
  await page.goto(`${app.baseUrl}/settings`);
  await expect(page.locator("[data-card=new-token-form]")).toBeVisible();
  await page.goto(`${app.baseUrl}/plugins`);
  await row(page, "bujo.agent-tokens").getByRole("switch").click();
  await page.goto(`${app.baseUrl}/settings`);
  await expect(page.locator("[data-section=plugins]")).toBeVisible();
  await expect(page.locator("[data-card=new-token-form]")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Agent tokens", level: 2 })).toHaveCount(0);
  expect(await sectionOrder(page)).toEqual(["account", "theme", "font", "feel", "plugins", "whats-new", "sign-out"]);

  await page.reload();
  await expect(page.locator("[data-section=plugins]")).toBeVisible();
  await expect(page.locator("[data-card=new-token-form]")).toHaveCount(0);

  await page.goto(`${app.baseUrl}/plugins`);
  await expect(row(page, "bujo.agent-tokens").getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await row(page, "bujo.agent-tokens").getByRole("switch").click();
  await page.goto(`${app.baseUrl}/settings`);
  await expect(page.locator("[data-card=new-token-form]")).toBeVisible();
  expect(await sectionOrder(page)).toEqual(["account", "theme", "font", "feel", "plugins", "new-token-form", "whats-new", "sign-out"]);
});

test("a typed token name survives a scope switch", async ({ page }) => {
  await page.goto(`${app.baseUrl}/settings`);
  await page.locator("#token-name").fill("Claude");
  await page.locator("[data-scope=write]").click();
  await expect(page.locator("[data-scope=write]")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#token-name")).toHaveValue("Claude");
});
