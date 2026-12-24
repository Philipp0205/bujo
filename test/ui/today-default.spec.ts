import { expect, test, type Page } from "@playwright/test";
import { pinClock, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

/** Makes this page report itself as an installed app (display-mode: standalone and iOS navigator.standalone). */
async function installed(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (query: string) => (query.includes("display-mode: standalone") ? ({ ...real("all"), matches: true, media: query } as MediaQueryList) : real(query));
    Object.defineProperty(navigator, "standalone", { value: true });
  });
}

const path = (page: Page) => new URL(page.url()).pathname + new URL(page.url()).search;

test("an installed cold start whose address is /journal opens the daily log", async ({ page }) => {
  await installed(page);
  await page.goto(`${app.baseUrl}/journal`);
  await expect(page.getByTestId("sticky-input")).toBeVisible();
  expect(path(page)).toBe("/");
  await expect(page.getByRole("navigation", { name: "Main" }).locator("[data-tab=journal]")).toHaveAttribute("aria-current", "page");
});

test("an installed cold start whose address is /open opens the daily log", async ({ page }) => {
  await installed(page);
  await page.goto(`${app.baseUrl}/open`);
  await expect(page.getByTestId("sticky-input")).toBeVisible();
  expect(path(page)).toBe("/");
});

test("after tapping Today, a reload in the same session stays on the Journal", async ({ page }) => {
  await installed(page);
  await page.goto(`${app.baseUrl}/`);
  await page.getByRole("navigation", { name: "Main" }).locator("[data-tab=open]").click();
  await expect.poll(() => path(page)).toBe("/open");
  await page.getByRole("navigation", { name: "Main" }).locator("[data-tab=journal]").click();
  await expect.poll(() => path(page)).toBe("/journal");
  await page.reload();
  expect(path(page)).toBe("/journal");
  await expect(page.getByRole("navigation", { name: "Main" }).locator("[data-tab=journal]")).toHaveAttribute("aria-current", "page");
});

test("an installed cold start on a ?day= link keeps the Journal", async ({ page }) => {
  await installed(page);
  await page.goto(`${app.baseUrl}/journal?day=2026-11-14`);
  await expect(page.getByRole("navigation", { name: "Main" }).locator("[data-tab=journal]")).toHaveAttribute("aria-current", "page");
  expect(path(page)).toMatch(/^\/journal/);
});

test("a normal browser tab on /journal stays on the Journal", async ({ page }) => {
  await page.goto(`${app.baseUrl}/journal`);
  await expect(page.getByRole("navigation", { name: "Main" }).locator("[data-tab=journal]")).toHaveAttribute("aria-current", "page");
  expect(path(page)).toBe("/journal");
});
