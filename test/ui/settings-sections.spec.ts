import { expect, test, type Page } from "@playwright/test";
import { useBujo } from "./harness.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
});

/** The settings sections top to bottom, each named by its section, card or button marker. */
const sectionOrder = (page: Page) =>
  page.locator("#app > section").evaluateAll((nodes) =>
    nodes.map((node) => (node as HTMLElement).dataset.section ?? node.querySelector("[data-card]")?.getAttribute("data-card") ?? node.querySelector("[data-action]")?.getAttribute("data-action") ?? "?"));

test("the settings sections keep their order and there is no Plugins entry", async ({ page }) => {
  await page.goto(`${app.baseUrl}/settings`);
  await expect(page.locator("[data-section=feel]")).toBeVisible();
  expect(await sectionOrder(page)).toEqual(["account", "theme", "font", "feel", "new-token-form", "whats-new", "sign-out"]);
  await expect(page.locator("[data-action=open-plugins]")).toHaveCount(0);
});

test("the old Plugins page answers 404", async ({ page }) => {
  for (const path of ["/plugins", "/plugins.html"]) expect((await page.request.get(`${app.baseUrl}${path}`)).status()).toBe(404);
});

test("the saved on/off switches of the old Plugins page are dropped once at boot", async ({ page }) => {
  await page.addInitScript(() => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem("bujo.plugins.enabled", "{\"bujo.feel\":false}"); } });
  await page.goto(`${app.baseUrl}/journal`);
  await expect(page.getByTestId("view-daily")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("bujo.plugins.enabled"))).toBeNull();
});

test("a typed token name survives a scope switch", async ({ page }) => {
  await page.goto(`${app.baseUrl}/settings`);
  await page.locator("#token-name").fill("Claude");
  await page.locator("[data-scope=write]").click();
  await expect(page.locator("[data-scope=write]")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#token-name")).toHaveValue("Claude");
});
