import { expect, test } from "@playwright/test";
import { pinClock, pinnedDay, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";

const app = useBujo();

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
  await page.goto(app.baseUrl);
});

/** Every test leaves an empty log: the page is left first, so a line still waiting in its queue cannot be sent after the cleanup. */
test.afterEach(async ({ page }) => {
  await page.goto("about:blank");
  const response = await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedDay(-60)}&to=${pinnedDay(10)}`);
  for (const entry of (await response.json()).entries as Array<{ id: string }>) await page.request.delete(`${app.baseUrl}/api/entries/${entry.id}`);
});

const lineOf = (page: import("@playwright/test").Page, text: string) => page.getByTestId("sticky-line").filter({ hasText: text });

for (const outcome of ["success", "failure"] as const) {
  test(`a line being sent survives a redraw, and a second line typed meanwhile is kept after ${outcome}`, async ({ page }) => {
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

    const input = page.getByTestId("sticky-input");
    const add = page.getByTestId("sticky-add");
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

    // A server failure does not lose the line: it waits in the offline queue and shows as not synced yet.
    const first = lineOf(page, `First synthetic ${outcome}`);
    await expect(first).toBeVisible();
    if (outcome === "failure") await expect(first.getByTestId("sticky-pending")).toHaveText("not synced yet");
    else await expect(first.getByTestId("sticky-pending")).toHaveCount(0);
    await expect(input).toHaveValue(`Next synthetic ${outcome}`);
    await expect(input).toBeFocused();
    await expect(add).toBeEnabled();
    // A failure is tried once more at once, as the offline queue sends what waits. One send for one line otherwise.
    expect(posts).toBe(outcome === "success" ? 1 : 2);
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
  const input = page.getByTestId("sticky-input");
  await input.fill("Unedited synthetic capture");
  await input.press("Enter");
  await started;
  try {
    await page.evaluate(() => window.dispatchEvent(new Event("offline")));
    await expect(page.getByTestId("sticky-add")).toBeDisabled();
  } finally {
    release();
  }
  await expect(lineOf(page, "Unedited synthetic capture")).toBeVisible();
  await expect(input).toHaveValue("");
  await expect(input).toBeFocused();
  await expect(page.getByTestId("sticky-add")).toBeEnabled();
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
  const input = page.getByTestId("sticky-input");
  await input.fill("Synthetic type change");
  await input.press("Enter");
  await started;
  try {
    await page.getByTestId("sticky-type").selectOption("note");
  } finally {
    release();
  }
  await expect(lineOf(page, "Synthetic type change")).toBeVisible();
  await expect(input).toHaveValue("Synthetic type change");
  await expect(page.getByTestId("sticky-type")).toHaveValue("note");
});
