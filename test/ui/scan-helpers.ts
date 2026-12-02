import type { FileChooser, Page } from "@playwright/test";

/** The bottom tab bar. */
export const mainBar = (page: Page) => page.getByRole("navigation", { name: "Main" });

/** The camera Scan tab of the bottom bar, right of Add (it starts a scan, it is never the current page). */
export const scanTab = (page: Page) => mainBar(page).locator("[data-tab=scan]");

/** The raised Add tab of the bottom bar (it starts a new entry, never a scan). */
export const addTab = (page: Page) => mainBar(page).locator("[data-tab=add]");

/** The Done button of the camera screen's page tray. */
export const doneButton = (page: Page) => page.locator("[data-action=scan-done]");

/** The Review button of the background scan indicator (the pill that says "Scan ready"). */
export const reviewButton = (page: Page) => page.locator("[data-action=scanq-review]");

/** The indicator pill itself, in any state (reading, ready, failed). */
export const scanPill = (page: Page) => page.getByTestId("scanq-pill");

/**
 * After a photo was sent from the camera: waits until the page was read in the background, then taps Review on the indicator, so the review
 * is up as it was when the camera read the page itself. Returns without a tap when the camera shows an error (the photo was refused)
 * or the scan failed (the indicator shows Retry): a test that expects those looks at them itself.
 */
export async function reviewWhenReady(page: Page): Promise<void> {
  const refused = page.locator(".scan-slot .ak-banner");
  const failed = scanPill(page).and(page.locator("[data-state=failed]"));
  await Promise.race([reviewButton(page).waitFor({ state: "visible" }), refused.waitFor({ state: "visible" }), failed.waitFor({ state: "visible" })]);
  if (await reviewButton(page).isVisible()) await reviewButton(page).click();
}

/** A camera chooser whose setFiles sends the photo, taps Done and opens the review once the page is read, so a test that wants one page read keeps one call. */
export type CameraChooser = Pick<FileChooser, "element" | "isMultiple"> & { setFiles(files: Parameters<FileChooser["setFiles"]>[0]): Promise<void> };

/**
 * Taps the Scan tab of the bottom bar. The tap opens the camera screen and clicks the camera input at once, so a file chooser always fires.
 * It is returned: a test that wants to send a camera photo calls setFiles on it (which also taps Done), any other test just ignores it, so none hangs on it.
 */
export async function openScan(page: Page): Promise<CameraChooser> {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), scanTab(page).click()]);
  return {
    element: () => chooser.element(),
    isMultiple: () => chooser.isMultiple(),
    setFiles: async (files) => {
      await chooser.setFiles(files);
      await doneButton(page).click();
      await reviewWhenReady(page);
    },
  };
}

/** Sends files through the camera input of an open camera screen, taps Done (a shutter photo waits for it), then opens the review once the page is read. */
export async function shootAndDone(page: Page, files: Parameters<FileChooser["setFiles"]>[0]): Promise<void> {
  await page.locator("#scan-file").setInputFiles(files);
  await doneButton(page).click();
  await reviewWhenReady(page);
}

/** The type picker on top of the scan review and the note sheet. */
export const picker = (page: Page) => page.getByTestId("scan-picker");

/** One word of the picker: step "type" (Log or Collection), "sub" (Daily, Monthly, Future, list ...), "target" (a page, a month, a range) or "part" (calendar or tasks of a month). */
export type PickStep = "type" | "sub" | "target" | "part";
export const pickStep = (page: Page, step: PickStep) => picker(page).locator(`.scan-pick[data-step="${step}"]`);

/** Opens the popover of a step and taps the choice with this label. */
export async function choose(page: Page, step: PickStep, label: string): Promise<void> {
  await pickStep(page, step).click();
  await picker(page).getByRole("option", { name: label, exact: true }).click();
}

/** Opens the camera screen, then taps its gallery button. The chooser it returns takes several files at once, and its setFiles opens the review once the pages are read. */
export async function openGallery(page: Page): Promise<CameraChooser> {
  await openScan(page);
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator("[data-action=gallery]").click()]);
  return {
    element: () => chooser.element(),
    isMultiple: () => chooser.isMultiple(),
    setFiles: async (files) => {
      await chooser.setFiles(files);
      await reviewWhenReady(page);
    },
  };
}
