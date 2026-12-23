import { expect, test, type Page } from "@playwright/test";
import { line, type OcrStep } from "../fake-ocr.ts";
import { pinClock, pinnedDay, useBujo, WHATS_NEW_NEWEST } from "./harness.ts";
import { approveScan, doneButton, reviewButton, scanPill, scanTab } from "./scan-helpers.ts";

const app = useBujo();

// A 1x1 PNG. The fake OCR service ignores the pixels and answers the lines each test scripts, one answer per photo.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const photo = { name: "page.png", mimeType: "image/png", buffer: PNG };
const YESTERDAY = pinnedDay(-1);
const TODAY = pinnedDay(0);
const TOMORROW = pinnedDay(1);
const headerLine = (iso: string) => line("none", `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`, 0.9);

test.beforeEach(async ({ page }) => {
  await pinClock(page);
  await app.signIn(page);
  app.ocr.failWith(0);
  app.ocr.delay(0);
  app.ocr.script([]);
  await page.addInitScript(() => sessionStorage.setItem("ak-install-prompt-dismissed", "1"));
  await page.request.put(`${app.baseUrl}/api/whats-new/seen`, { data: { id: WHATS_NEW_NEWEST } });
});

/** Every test starts from an empty log: all entries and collections of the throwaway account go. */
test.afterEach(async ({ page }) => {
  const response = await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedDay(-60)}&to=${pinnedDay(5)}`);
  for (const entry of (await response.json()).entries as Array<{ id: string }>) await page.request.delete(`${app.baseUrl}/api/entries/${entry.id}`);
  const collections = (await (await page.request.get(`${app.baseUrl}/api/collections`)).json()).collections as Array<{ id: string }>;
  for (const collection of collections) await page.request.delete(`${app.baseUrl}/api/collections/${collection.id}`);
});

type Entry = { id: string; date: string; type: string; title: string };
const listed = async (page: Page) => (await (await page.request.get(`${app.baseUrl}/api/entries?from=${pinnedDay(-10)}&to=${pinnedDay(5)}&traces=1`)).json()) as { entries: Entry[]; traces: Array<{ date: string; title: string }> };

async function seed(page: Page, date: string, title: string): Promise<void> {
  expect((await page.request.post(`${app.baseUrl}/api/entries`, { data: { date, type: "task", title } })).status()).toBe(201);
}

/** The three pages of the test migration: yesterday's > and x lines, today's lines and another page (tomorrow); "Zahnarzt anrufen" is on both, so it is ambiguous. */
const PAGES: OcrStep[] = [
  { lines: [headerLine(YESTERDAY), line(">", "Post abholen"), line(">", "Zahnarzt anrufen"), line(">", "Geschenk besorgen"), line("x", "Brot kaufen")] },
  { lines: [headerLine(TODAY), line("•", "Post abholen"), line("•", "Milch kaufen"), line("•", "Zahnarzt anrufen")] },
  { lines: [headerLine(TOMORROW), line("•", "Zahnarzt anrufen")] },
];

const camera = (page: Page) => page.getByTestId("scan-screen");
const chips = (page: Page) => page.getByTestId("scan-strip").locator(".scan-role");
const mode = (page: Page, name: "pages" | "migrate") => page.locator(`.scan-mode[data-mode=${name}]`);
const review = (page: Page) => page.getByTestId("migrate-review");
const rows = (page: Page) => review(page).getByTestId("migrate-row");
/** The row of a > line by its place on yesterday's page (the title is editable, so it cannot name the row). */
const ORDER = ["Post abholen", "Zahnarzt anrufen", "Geschenk besorgen"];
const rowOf = (page: Page, title: string) => rows(page).nth(ORDER.indexOf(title));
const apply = (page: Page) => review(page).locator("[data-action=apply]");

/** Opens the camera, adds the three photos and switches to Migrate. The camera is up after this. */
async function addThreePhotos(page: Page): Promise<void> {
  await page.goto(`${app.baseUrl}/journal`);
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), scanTab(page).click()]);
  await chooser.setFiles(photo);
  await page.locator("#scan-file").setInputFiles([photo]);
  await page.locator("#scan-file").setInputFiles([photo]);
  await mode(page, "migrate").click();
}

/** The whole way to the migrate review: seeds the tasks, scans the three pages as a migration and opens the review from the indicator. */
async function openReview(page: Page): Promise<void> {
  for (const title of ["Post abholen", "Zahnarzt anrufen", "Geschenk besorgen", "Brot kaufen"]) await seed(page, YESTERDAY, title);
  app.ocr.script(PAGES);
  await addThreePhotos(page);
  await doneButton(page).click();
  await expect(reviewButton(page)).toBeVisible();
  await reviewButton(page).click();
  await expect(review(page)).toBeVisible();
  await expect(rows(page)).toHaveCount(3);
}

test("the camera switches to Migrate: photos carry role chips (yesterday, today, other), a tap cycles them, Done needs one yesterday and one more page", async ({ page }) => {
  await addThreePhotos(page);
  await expect(mode(page, "migrate")).toHaveAttribute("aria-pressed", "true");
  await expect(chips(page)).toHaveText(["Yesterday", "Today", "Other page"]);
  await expect(doneButton(page)).toBeEnabled();
  await expect(page.getByTestId("scan-pick-yesterday")).toBeVisible();

  await chips(page).first().click();
  await expect(chips(page)).toHaveText(["Today", "Today", "Other page"]);
  await expect(doneButton(page)).toBeDisabled();
  await expect(page.getByTestId("scan-need")).toHaveText("Mark exactly one page as Yesterday.");

  await chips(page).nth(1).click();
  await chips(page).nth(1).click();
  await expect(chips(page)).toHaveText(["Today", "Yesterday", "Other page"]);
  await expect(doneButton(page)).toBeEnabled();

  await mode(page, "pages").click();
  await expect(chips(page).first()).toBeHidden();
  await expect(doneButton(page)).toBeEnabled();
});

test("the migrate review shows Moved (paired, which one, not found), Done and New, and Apply waits for the ambiguous row", async ({ page }) => {
  await openReview(page);
  await expect(page.getByTestId("migrate-strip").locator("li")).toHaveCount(3);
  await expect(rowOf(page, "Post abholen")).toHaveAttribute("data-status", "matched");
  await expect(rowOf(page, "Post abholen").getByTestId("migrate-where")).toHaveText("To Today: Post abholen");
  await expect(rowOf(page, "Zahnarzt anrufen")).toHaveAttribute("data-status", "ambiguous");
  await expect(rowOf(page, "Zahnarzt anrufen").getByTestId("migrate-where")).toHaveText("Which one?");
  await expect(rowOf(page, "Geschenk besorgen")).toHaveAttribute("data-status", "unmatched");
  await expect(rowOf(page, "Geschenk besorgen").getByTestId("migrate-where")).toHaveText("Not found on your pages");
  await expect(review(page).getByTestId("migrate-done-row")).toHaveText([/Brot kaufen/]);
  await expect(review(page).getByTestId("migrate-new-row").filter({ hasText: "Milch kaufen" })).toBeVisible();
  await expect(apply(page)).toBeDisabled();

  await rowOf(page, "Zahnarzt anrufen").getByTestId("migrate-choices").locator(".scan-suggest-option").first().click();
  await expect(rowOf(page, "Zahnarzt anrufen")).toHaveAttribute("data-status", "matched");
  await rowOf(page, "Geschenk besorgen").locator("[data-field=migrate-leave]").click();
  await expect(rowOf(page, "Geschenk besorgen")).toHaveAttribute("data-status", "kept");
  await expect(apply(page)).toBeEnabled();
  await expect(apply(page)).toHaveText("Apply migration");
  await expect(review(page).getByTestId("migrate-counts")).toContainText("2 moved, 1 done");
});

test("editing a source title pairs again after a pause, and Apply waits for the answer", async ({ page }) => {
  await openReview(page);
  await page.route("**/api/log/scan/migrate/check", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 700));
    await route.continue();
  });
  await rowOf(page, "Zahnarzt anrufen").locator("[data-field=migrate-leave]").click();
  const title = rowOf(page, "Geschenk besorgen").locator("[data-field=migrate-title]");
  await title.fill("Milch kaufen");
  await expect(apply(page)).toBeDisabled();
  await expect(rowOf(page, "Geschenk besorgen").getByTestId("migrate-where")).toHaveText("To Today: Milch kaufen");
  await expect(apply(page)).toBeEnabled();
});

test("a page that could not be read waits for Retry, and the review opens once it is read", async ({ page }) => {
  for (const title of ["Post abholen", "Zahnarzt anrufen", "Geschenk besorgen", "Brot kaufen"]) await seed(page, YESTERDAY, title);
  app.ocr.script([PAGES[0], { status: 503 }, PAGES[2]]);
  app.ocr.setLines(PAGES[1].lines!);
  await addThreePhotos(page);
  await doneButton(page).click();
  await reviewButton(page).click();
  await expect(page.getByTestId("scan-page-status")).toBeVisible();
  await expect(review(page)).toHaveCount(0);
  await page.locator("[data-action=retry]").click();
  await expect(review(page)).toBeVisible();
  await expect(rows(page)).toHaveCount(3);
  await expect(rowOf(page, "Post abholen")).toHaveAttribute("data-status", "matched");
});

test("an other page read as a collection asks for a place, and picking a collection files the moved task there and creates nothing on any day", async ({ page }) => {
  await seed(page, YESTERDAY, "Dune lesen");
  await seed(page, TODAY, "Milch kaufen");
  const made = await page.request.post(`${app.baseUrl}/api/collections`, { data: { name: "Reading list" } });
  const collection = (await made.json()).collection.id as string;
  app.ocr.script([
    { lines: [headerLine(YESTERDAY), line(">", "Dune lesen")] },
    { lines: [headerLine(TODAY), line("•", "Milch kaufen")] },
    { lines: [line("none", "Reading list"), line("•", "Dune lesen"), line("•", "Krieg und Frieden")] },
  ]);
  await addThreePhotos(page);
  await doneButton(page).click();
  await reviewButton(page).click();
  await expect(review(page)).toBeVisible();
  await expect(review(page).getByTestId("migrate-role").nth(2)).toHaveText("Other: pick a place");
  await expect(apply(page)).toBeDisabled();
  await expect(page.locator(".sheet-slot")).toContainText("Pick a place for every other page first.");
  await expect(rows(page).first()).toHaveAttribute("data-status", "unmatched");

  await review(page).getByTestId("migrate-change").click();
  await page.locator("[data-field=place-collection]").click();
  await page.getByTestId("collection-choice").filter({ hasText: "Reading list" }).click();
  await expect(review(page).getByTestId("migrate-role").nth(2)).toHaveText("Other: Reading list");
  await expect(rows(page).first().getByTestId("migrate-where")).toHaveText("To Reading list: Dune lesen");
  await expect(review(page).getByTestId("migrate-new-row")).toHaveCount(0);
  await expect(review(page).getByTestId("migrate-not-filed")).toContainText("2 lines on collection pages are not added");
  await expect(apply(page)).toBeEnabled();

  await approveScan(page);
  await expect(review(page)).toHaveCount(0);
  const onCollection = (await (await page.request.get(`${app.baseUrl}/api/entries?collection=${collection}`)).json()).entries as Entry[];
  expect(onCollection.map((entry) => entry.title)).toEqual(["Dune lesen"]);
  const after = await listed(page);
  expect(after.entries.map((entry) => entry.title)).toEqual(["Milch kaufen"]);
  expect(after.traces.some((trace) => trace.title === "Dune lesen" && trace.date === YESTERDAY)).toBe(true);
});

/** The review of a migration whose other page is a collection page (no place yet), with "Reading list" as an existing collection. Returns that collection's id. */
async function openCollectionReview(page: Page): Promise<string> {
  await seed(page, YESTERDAY, "Dune lesen");
  await seed(page, TODAY, "Milch kaufen");
  const made = await page.request.post(`${app.baseUrl}/api/collections`, { data: { name: "Reading list" } });
  app.ocr.script([
    { lines: [headerLine(YESTERDAY), line(">", "Dune lesen")] },
    { lines: [headerLine(TODAY), line("•", "Milch kaufen")] },
    { lines: [line("none", "Seed vault"), line("•", "Dune lesen"), line("•", "Krieg und Frieden")] },
  ]);
  await addThreePhotos(page);
  await doneButton(page).click();
  await reviewButton(page).click();
  await expect(review(page)).toBeVisible();
  await review(page).getByTestId("migrate-change").click();
  await page.locator("[data-field=place-collection]").click();
  return (await made.json()).collection.id as string;
}

const collectionsNow = async (page: Page) => ((await (await page.request.get(`${app.baseUrl}/api/collections`)).json()).collections as Array<{ id: string; name: string }>);

test("the Collection step lists the collections and New collection, and an existing collection can still be picked", async ({ page }) => {
  await openCollectionReview(page);
  await expect(page.getByTestId("collection-choice")).toHaveText([/Reading list/]);
  await expect(page.locator("[data-field=place-new-collection]")).toHaveText("New collection");
  await page.getByTestId("collection-choice").filter({ hasText: "Reading list" }).click();
  await expect(review(page).getByTestId("migrate-role").nth(2)).toHaveText("Other: Reading list");
  await expect(apply(page)).toBeEnabled();
});

test("a new collection name sets the place, sends nothing before Apply, then Apply sends newCollection and lands on the new collection", async ({ page }) => {
  const sent: Array<{ method: string; url: string; body: string | null }> = [];
  page.on("request", (request) => { if (request.method() !== "GET") sent.push({ method: request.method(), url: request.url(), body: request.postData() }); });
  await openCollectionReview(page);
  await page.locator("[data-field=place-new-collection]").click();
  const name = page.locator("[data-field=place-collection-name]");
  await expect(name).toBeFocused();

  await page.locator("[data-field=place-use]").click();
  await expect(page.getByTestId("migrate-place-hint")).toHaveText("Give the collection a name.");
  await name.fill("   ");
  await name.press("Enter");
  await expect(page.getByTestId("migrate-place")).toBeVisible();
  await expect(review(page).getByTestId("migrate-role").nth(2)).toHaveText("Other: pick a place");
  await expect(apply(page)).toBeDisabled();

  await name.fill("  Seed   vault ");
  await name.press("Enter");
  await expect(review(page).getByTestId("migrate-role").nth(2)).toHaveText("Other: Seed vault");
  await expect(rows(page).first().getByTestId("migrate-where")).toHaveText("To Seed vault: Dune lesen");
  await expect(apply(page)).toBeEnabled();
  expect((await collectionsNow(page)).map((collection) => collection.name)).toEqual(["Reading list"]);
  expect(sent.filter((request) => request.url.includes("/api/collections"))).toEqual([]);
  expect(sent.filter((request) => request.url.includes("/migrate/apply"))).toEqual([]);

  await approveScan(page);
  await expect(review(page)).toHaveCount(0);
  const apply1 = sent.filter((request) => request.url.includes("/migrate/apply"));
  expect(apply1).toHaveLength(1);
  const destinations = JSON.parse(apply1[0].body!).destinations as Array<Record<string, unknown>>;
  expect(destinations.map((entry) => [entry.newCollection ?? null, "collectionId" in entry])).toContainEqual(["Seed vault", false]);
  expect(sent.filter((request) => request.url.includes("/api/collections"))).toEqual([]);

  const made = (await collectionsNow(page)).find((collection) => collection.name === "Seed vault")!;
  expect(made).toBeTruthy();
  const onPage = (await (await page.request.get(`${app.baseUrl}/api/entries?collection=${made.id}`)).json()).entries as Entry[];
  expect(onPage.map((entry) => entry.title)).toEqual(["Dune lesen"]);
});

test("with no log page besides yesterday's, applying a new collection lands on it", async ({ page }) => {
  await seed(page, YESTERDAY, "Dune lesen");
  app.ocr.script([{ lines: [headerLine(YESTERDAY), line(">", "Dune lesen")] }, { lines: [line("none", "Seed vault"), line("•", "Dune lesen")] }]);
  await page.goto(`${app.baseUrl}/journal`);
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), scanTab(page).click()]);
  await chooser.setFiles(photo);
  await page.locator("#scan-file").setInputFiles([photo]);
  await mode(page, "migrate").click();
  await chips(page).nth(1).click();
  await expect(chips(page)).toHaveText(["Yesterday", "Other page"]);
  await doneButton(page).click();
  await reviewButton(page).click();
  await expect(review(page)).toBeVisible();
  await review(page).getByTestId("migrate-change").click();
  await page.locator("[data-field=place-collection]").click();
  await page.locator("[data-field=place-new-collection]").click();
  await page.locator("[data-field=place-collection-name]").fill("Seed vault");
  await page.locator("[data-field=place-use]").click();
  await approveScan(page);
  await expect(review(page)).toHaveCount(0);
  await expect(page.getByTestId("collection-title")).toHaveText("Seed vault");
});

test("typing the name of an existing collection (other case) reuses it, and the server makes no second one", async ({ page }) => {
  const existing = await openCollectionReview(page);
  await page.locator("[data-field=place-new-collection]").click();
  await page.locator("[data-field=place-collection-name]").fill("reading LIST");
  await page.locator("[data-field=place-use]").click();
  await expect(review(page).getByTestId("migrate-role").nth(2)).toHaveText("Other: Reading list");
  await approveScan(page);
  await expect(review(page)).toHaveCount(0);
  expect((await collectionsNow(page)).map((collection) => collection.id)).toEqual([existing]);
});

test("Change offers Daily, Monthly, Future and the collections, and a pick words the place under the page", async ({ page }) => {
  await seed(page, YESTERDAY, "Post abholen");
  app.ocr.script(PAGES);
  await addThreePhotos(page);
  await doneButton(page).click();
  await reviewButton(page).click();
  await expect(review(page)).toBeVisible();
  const role = review(page).getByTestId("migrate-role").nth(2);
  await expect(role).toHaveText(/^Other: \w+day 16\.11$/);

  await review(page).getByTestId("migrate-change").click();
  await page.locator("[data-field=place-monthly]").click();
  await page.locator("[data-field=place-use]").click();
  await expect(role).toHaveText("Other: Monthly November 2026");
  await review(page).getByTestId("migrate-change").click();
  await page.locator("[data-field=place-future]").click();
  await expect(role).toHaveText("Other: Future");
});

test("Apply moves the tasks to today, leaves a > trace on yesterday, marks x done, and the left-open task stays open", async ({ page }) => {
  await openReview(page);
  const before = (await listed(page)).entries.filter((entry) => entry.title === "Post abholen");
  await rowOf(page, "Zahnarzt anrufen").locator("[data-field=migrate-leave]").click();
  await rowOf(page, "Geschenk besorgen").locator("[data-field=migrate-leave]").click();
  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/migrate/apply")) writes.push(request.url());
  });
  await apply(page).click();
  const preview = review(page).getByTestId("migrate-preview");
  await expect(preview).toBeVisible();
  await expect(preview.locator(".scan-preview-identity")).toHaveText("Moved tasks keep the same entry and history.");
  await expect(preview.getByTestId("migrate-preview-list")).toContainText("To Today: Post abholen");
  expect(writes).toEqual([]);
  await review(page).locator('[data-step="approve"]').click();
  await expect(review(page)).toHaveCount(0);
  await expect(page.getByTestId("scan-summary")).toBeVisible();

  const after = await listed(page);
  const posts = after.entries.filter((entry) => entry.title === "Post abholen");
  expect(posts).toHaveLength(1);
  expect(posts[0].id).toBe(before[0].id);
  expect(posts[0].date).toBe(TODAY);
  expect(after.traces.some((trace) => trace.title === "Post abholen" && trace.date === YESTERDAY)).toBe(true);
  expect(after.entries.find((entry) => entry.title === "Brot kaufen")?.type).toBe("done");
  expect(after.entries.filter((entry) => entry.title === "Milch kaufen").map((entry) => entry.date)).toEqual([TODAY]);
  for (const title of ["Zahnarzt anrufen", "Geschenk besorgen"]) {
    const open = after.entries.find((entry) => entry.title === title && entry.date === YESTERDAY);
    expect(open?.type).toBe("task");
  }

  await page.getByTestId("scan-summary").getByRole("button", { name: "Done" }).click();
  await page.getByRole("navigation", { name: "Main" }).locator("[data-tab=open]").click();
  await expect(page.getByTestId("open-row").filter({ hasText: "Geschenk besorgen" })).toBeVisible();
  await expect(scanPill(page)).toBeHidden();
  await expect(camera(page)).toHaveCount(0);
});
