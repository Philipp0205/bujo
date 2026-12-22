import { expect, test } from "@playwright/test";
import { pinClock, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
  await page.goto(app.baseUrl);
});

for (const outcome of ["success", "failure"] as const) {
  test(`pending capture survives a redraw and ${outcome}`, async ({ page }) => {
    let release!: () => void;
    let received!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const started = new Promise<void>((resolve) => { received = resolve; });
    let posts = 0;
    await page.route("**/api/entries", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      posts += 1;
      received();
      await gate;
      if (outcome === "failure") await route.fulfill({ status: 500, body: "failure" });
      else await route.continue();
    });

    const input = page.getByTestId("daily-add-input");
    const add = page.getByTestId("daily-add");
    await input.fill(`First synthetic ${outcome}`);
    await input.press("Enter");
    await started;
    try {
      await input.fill(`Next synthetic ${outcome}`);
      await page.evaluate(() => window.dispatchEvent(new Event("offline")));
      await expect(input).toHaveValue(`Next synthetic ${outcome}`);
      await expect(input).toBeFocused();
      await expect(add).toBeDisabled();
      await input.evaluate((element) => element.closest("form")!.requestSubmit());
      expect(posts).toBe(1);
    } finally {
      release();
    }

    if (outcome === "success") {
      await expect(page.locator(".paper-row").filter({ hasText: "First synthetic success" })).toBeVisible();
    } else {
      await expect(page.locator(".paper-toast")).toContainText("Could not save");
    }
    await expect(input).toHaveValue(`Next synthetic ${outcome}`);
    await expect(input).toBeFocused();
    await expect(add).toBeEnabled();
    expect(posts).toBe(1);
  });
}

test("an unedited submitted draft clears after a delayed response", async ({ page }) => {
  let release!: () => void;
  let received!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const started = new Promise<void>((resolve) => { received = resolve; });
  await page.route("**/api/entries", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    received();
    await gate;
    await route.continue();
  });
  const input = page.getByTestId("daily-add-input");
  await input.fill("Unedited synthetic capture");
  await input.press("Enter");
  await started;
  try {
    await page.evaluate(() => window.dispatchEvent(new Event("offline")));
    await expect(page.getByTestId("daily-add")).toBeDisabled();
  } finally {
    release();
  }
  await expect(page.locator(".paper-row").filter({ hasText: "Unedited synthetic capture" })).toBeVisible();
  await expect(input).toHaveValue("");
  await expect(input).toBeFocused();
  await expect(page.getByTestId("daily-add")).toBeEnabled();
});

test("changing only the capture type keeps the draft after saving", async ({ page }) => {
  let release!: () => void;
  let received!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const started = new Promise<void>((resolve) => { received = resolve; });
  await page.route("**/api/entries", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    received();
    await gate;
    await route.continue();
  });
  const input = page.getByTestId("daily-add-input");
  await input.fill("Synthetic type change");
  await input.press("Enter");
  await started;
  try {
    await page.locator(".capture-type").selectOption("note");
  } finally {
    release();
  }
  await expect(page.locator(".paper-row").filter({ hasText: "Synthetic type change" })).toBeVisible();
  await expect(input).toHaveValue("Synthetic type change");
  await expect(page.locator(".capture-type")).toHaveValue("note");
});
