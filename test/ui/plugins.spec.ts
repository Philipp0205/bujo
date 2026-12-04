import { expect, test, type Page } from "@playwright/test";
import { useBujo } from "./harness.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
});

const plugin = (page: Page) => page.locator("[data-plugin-id='bujo.remind']");

test("the Plugins page lists the plugin with name, description and a switch that is on, and no version", async ({ page }) => {
  await page.goto(`${app.baseUrl}/plugins`);
  await expect(plugin(page)).toContainText("Future log reminder");
  await expect(plugin(page)).toContainText("monthly nudge");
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

const row = (page: Page, id: string) => page.locator(`[data-plugin-id='${id}']`);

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
  expect(await sectionOrder(page)).toEqual(["account", "theme", "font", "feel", "backlog", "plugins", "new-token-form", "whats-new", "sign-out"]);
});

test("switching sound and haptics off on the Plugins page removes its settings section, and on brings it back", async ({ page }) => {
  await page.goto(`${app.baseUrl}/plugins`);
  await row(page, "bujo.feel").getByRole("switch").click();
  await expect(row(page, "bujo.feel").getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await page.goto(`${app.baseUrl}/settings`);
  await expect(page.locator("[data-section=plugins]")).toBeVisible();
  await expect(page.locator("[data-section=feel]")).toHaveCount(0);
  expect(await sectionOrder(page)).toEqual(["account", "theme", "font", "backlog", "plugins", "new-token-form", "whats-new", "sign-out"]);
  await page.goto(`${app.baseUrl}/plugins`);
  await row(page, "bujo.feel").getByRole("switch").click();
  await page.goto(`${app.baseUrl}/settings`);
  await expect(page.locator("[data-section=feel]")).toBeVisible();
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
  expect(await sectionOrder(page)).toEqual(["account", "theme", "font", "feel", "backlog", "plugins", "whats-new", "sign-out"]);

  await page.reload();
  await expect(page.locator("[data-section=plugins]")).toBeVisible();
  await expect(page.locator("[data-card=new-token-form]")).toHaveCount(0);

  await page.goto(`${app.baseUrl}/plugins`);
  await expect(row(page, "bujo.agent-tokens").getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await row(page, "bujo.agent-tokens").getByRole("switch").click();
  await page.goto(`${app.baseUrl}/settings`);
  await expect(page.locator("[data-card=new-token-form]")).toBeVisible();
  expect(await sectionOrder(page)).toEqual(["account", "theme", "font", "feel", "backlog", "plugins", "new-token-form", "whats-new", "sign-out"]);
});

test("a typed token name survives a scope switch", async ({ page }) => {
  await page.goto(`${app.baseUrl}/settings`);
  await page.locator("#token-name").fill("Claude");
  await page.locator("[data-scope=write]").click();
  await expect(page.locator("[data-scope=write]")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#token-name")).toHaveValue("Claude");
});
