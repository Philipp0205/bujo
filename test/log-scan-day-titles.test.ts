import assert from "node:assert/strict";
import test from "node:test";
import { createOcrClient, type OcrLine } from "../src/scan/ocr-client.ts";
import { buildLogDraft, startReview } from "../src/log/scan/draft.ts";
import { parsePage } from "../src/log/scan/parse.ts";
import { fixedReader } from "../src/log/scan/plan.ts";
import { line, startFakeOcr, type FakeOcr } from "./fake-ocr.ts";
import { api, signUp, withApp, type Signed } from "./helpers.ts";

const TODAY = "2026-12-21";
/** The app's clock, pinned to TODAY at noon UTC so the suite does not change with the calendar. */
const NOW = Date.UTC(2026, 11, 21, 12);
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

/** Two day titles with entries under each, like a paper page that holds Monday and Tuesday. */
const TWO_DAYS: OcrLine[] = [
  line("none", "Mon 21.12"),
  line("•", "Milch kaufen"),
  line("x", "Zahnarzt anrufen"),
  line("none", "Tue 22.12"),
  line("•", "Paket abholen"),
];

test("parse: two day titles split the lines, the titles are not entries and pageDate is the first", () => {
  const page = parsePage(TWO_DAYS, TODAY);
  assert.equal(page.pageDate, "2026-12-21");
  assert.deepEqual(page.titles, [{ date: "2026-12-21", id: "l1" }, { date: "2026-12-22", id: "l4" }]);
  assert.deepEqual(page.lines.map((item) => [item.id, item.title, item.date, item.titleId]), [
    ["l2", "Milch kaufen", "2026-12-21", null],
    ["l3", "Zahnarzt anrufen", "2026-12-21", null],
    ["l5", "Paket abholen", "2026-12-22", "l4"],
  ]);
});

test("parse: three day titles, German weekdays and OCR digit noise", () => {
  const page = parsePage([line("none", "Montag 21.12.2026"), line("•", "A"), line("none", "Di 2l.12"), line("•", "C"), line("none", "Mittwoch 23.12."), line("•", "B")], TODAY);
  assert.deepEqual(page.titles.map((title) => title.date), ["2026-12-21", "2026-12-21", "2026-12-23"], "2l.12 reads as 21.12");
  assert.deepEqual(page.lines.map((item) => item.date), ["2026-12-21", "2026-12-21", "2026-12-23"]);
});

test("parse: lines above the first title belong to the first day, and a later title takes its year nearest to it", () => {
  const page = parsePage([line("•", "Oben"), line("none", "31.12.2026"), line("•", "Silvester"), line("none", "Fri 1.1"), line("•", "Neujahr")], "2026-12-31");
  assert.deepEqual(page.lines.map((item) => [item.title, item.date]), [["Oben", "2026-12-31"], ["Silvester", "2026-12-31"], ["Neujahr", "2027-01-01"]]);
});

test("parse: a title that repeats the same date is still a title, not an entry", () => {
  const page = parsePage([line("none", "21.12"), line("•", "A"), line("none", "21.12"), line("•", "B")], TODAY);
  assert.equal(page.titles.length, 2);
  assert.deepEqual(page.lines.map((item) => [item.title, item.date, item.titleId]), [["A", "2026-12-21", null], ["B", "2026-12-21", "l3"]]);
});

test("parse: a date inside a bulleted line is no day title", () => {
  const page = parsePage([line("none", "21.12"), line("•", "22.12"), line("–", "Tue 23.12"), line("•", "Zahnarzt 22.12")], TODAY);
  assert.equal(page.titles.length, 1);
  assert.equal(page.lines.length, 3);
});

test("parse: a page with one title at the top reads as before, and a page with none has no titles", () => {
  const one = parsePage([line("none", "Mon 21.12"), line("•", "A"), line("•", "B")], TODAY);
  assert.equal(one.pageDate, "2026-12-21");
  assert.deepEqual(one.titles, [{ date: "2026-12-21", id: "l1" }]);
  assert.deepEqual(one.lines.map((item) => [item.id, item.titleId]), [["l2", null], ["l3", null]]);
  const none = parsePage([line("•", "A")], TODAY);
  assert.equal(none.pageDate, null);
  assert.deepEqual(none.titles, []);
  assert.equal(none.lines[0].date, undefined);
});

test("parse: an indented line right under a later day title does not nest", () => {
  const page = parsePage([line("none", "21.12"), line("•", "A"), line("none", "22.12"), { ...line("•", "B"), indent: 1 }], TODAY);
  assert.equal(page.lines[1].indent, 0);
});

test("review: the lines carry their day, the later titles are listed, a picked day replaces the first title only", () => {
  const ocr = { lines: TWO_DAYS, width: 10, height: 10, ms: 1 };
  const draft = buildLogDraft({ ocr, fallbackDate: TODAY, now: 1, ttlMs: 500 });
  const review = startReview(draft, fixedReader([]));
  assert.equal(review.date, "2026-12-21");
  assert.deepEqual(review.titles, [{ date: "2026-12-22", id: "l4" }]);
  assert.deepEqual(review.items.map((item) => item.date), ["2026-12-21", "2026-12-21", "2026-12-22"]);
  const picked = startReview(buildLogDraft({ ocr, fallbackDate: "2026-12-10", picked: true, now: 1, ttlMs: 500 }), fixedReader([]));
  assert.deepEqual(picked.items.map((item) => item.date), ["2026-12-10", "2026-12-10", "2026-12-22"]);
});

type Ctx = { base: string; ocr: FakeOcr; signed: Signed };

/** The app with the fake OCR. Nothing here reaches a real list. */
async function withScan(fn: (ctx: Ctx) => Promise<void>): Promise<void> {
  const ocr = await startFakeOcr(TWO_DAYS);
  try {
    await withApp(async ({ base }) => fn({ base, ocr, signed: await signUp(base) }), { ocr: createOcrClient(ocr.url, { timeoutMs: 1500 }), now: () => NOW });
  } finally {
    await ocr.close();
  }
}

async function scan(ctx: Ctx) {
  const response = await fetch(`${ctx.base}/api/log/scan`, { method: "POST", headers: { "content-type": "image/png", ...ctx.signed.headers }, body: new Uint8Array(PNG) });
  return (await response.json()).draft;
}

/** The review's lines as the client sends them: each with the day it belongs to. */
const sent = (review: any) => review.items.map((i: any) => ({ id: i.id, type: i.type, title: i.title, tags: i.tags, time: i.time, date: i.date }));

const entriesOf = async (ctx: Ctx, from: string, to: string) => (await api(ctx.base, "GET", `/api/entries?from=${from}&to=${to}`, { headers: ctx.signed.headers })).json.entries;

test("check: every line is checked against its own day", async () => {
  await withScan(async (ctx) => {
    await api(ctx.base, "POST", "/api/entries", { body: { date: "2026-12-22", type: "task", title: "Paket abholen" }, headers: ctx.signed.headers });
    const review = await scan(ctx);
    const answer = await api(ctx.base, "POST", `/api/log/scan/${review.id}/check`, { body: { date: review.date, page: review.page, items: sent(review) }, headers: ctx.signed.headers });
    assert.equal(answer.status, 200);
    assert.deepEqual(answer.json.items.map((item: any) => item.status), ["new", "new", "unchanged"], "Paket is on Tuesday, so it matches there and nowhere else");
    const wrongDay = sent(review).map((item: any) => ({ ...item, date: "2026-12-21" }));
    const again = await api(ctx.base, "POST", `/api/log/scan/${review.id}/check`, { body: { date: review.date, page: review.page, items: wrongDay }, headers: ctx.signed.headers });
    assert.equal(again.json.items[2].status, "new", "on Monday the same line is new");
  });
});

test("apply: each line is written to its own day and the page number is stored for every day", async () => {
  await withScan(async (ctx) => {
    ctx.ocr.setPageNumber(20);
    const review = await scan(ctx);
    const body = { date: review.date, page: review.page, paperNumber: review.paperNumber, dates: review.titles.map((title: any) => title.date), items: sent(review) };
    const done = await api(ctx.base, "POST", `/api/log/scan/${review.id}/apply`, { body, headers: ctx.signed.headers });
    assert.equal(done.status, 200);
    assert.deepEqual((await entriesOf(ctx, "2026-12-21", "2026-12-21")).map((e: any) => e.title), ["Milch kaufen", "Zahnarzt anrufen"]);
    assert.deepEqual((await entriesOf(ctx, "2026-12-22", "2026-12-22")).map((e: any) => [e.title, e.page]), [["Paket abholen", 1]]);
    const pages = (await api(ctx.base, "GET", "/api/index", { headers: ctx.signed.headers })).json.pages;
    assert.deepEqual(pages.filter((p: any) => p.kind === "day").map((p: any) => [p.ref, p.number]), [["2026-12-21", 20], ["2026-12-22", 20]]);
  });
});

test("apply: a day title with no entries under it still gets the page number", async () => {
  await withScan(async (ctx) => {
    ctx.ocr.setPageNumber(21);
    const review = await scan(ctx);
    const body = { date: review.date, page: 1, paperNumber: 21, dates: ["2026-12-23"], items: sent(review).slice(0, 1) };
    assert.equal((await api(ctx.base, "POST", `/api/log/scan/${review.id}/apply`, { body, headers: ctx.signed.headers })).status, 200);
    const pages = (await api(ctx.base, "GET", "/api/index", { headers: ctx.signed.headers })).json.pages;
    assert.deepEqual(pages.filter((p: any) => p.kind === "day").map((p: any) => p.ref), ["2026-12-21", "2026-12-23"]);
  });
});

test("apply: a bad line date or a bad dates list is a 400", async () => {
  await withScan(async (ctx) => {
    const review = await scan(ctx);
    const bad = sent(review).map((item: any, at: number) => (at === 0 ? { ...item, date: "2026-13-40" } : item));
    assert.equal((await api(ctx.base, "POST", `/api/log/scan/${review.id}/apply`, { body: { date: review.date, items: bad }, headers: ctx.signed.headers })).status, 400);
    assert.equal((await api(ctx.base, "POST", `/api/log/scan/${review.id}/apply`, { body: { date: review.date, dates: ["nope"], items: sent(review) }, headers: ctx.signed.headers })).status, 400);
  });
});
