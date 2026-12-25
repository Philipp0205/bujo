import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { createOcrClient } from "../src/scan/ocr-client.ts";
import { line, startFakeOcr, type FakeOcr } from "./fake-ocr.ts";
import { api, signUp, withApp, type Signed, type TestApp } from "./helpers.ts";

type Check = { id: string; status: string; target: { id: string; title: string } | null; before: null; after: null; contested: boolean; movedFrom?: { id: string; date: string }; suggestion?: { entryId: string; score: number }; candidates?: Array<{ entryId: string; score: number }>; ambiguous?: true };
type Item = Record<string, any>;
type Model = { setClock(now: () => Date): void; fromDraft(draft: unknown): { items: Item[] }; mergeChecks(state: unknown, answer: unknown, sent?: unknown): boolean; checkBody(state: unknown): { items: Array<Record<string, unknown>> }; ordered(state: unknown): Array<{ item: Item; group: string }> };
type Suggest = { confirm(item: Item, id: string): void; edited(item: Item): void };

/** The real scan model and suggest module in a page-like sandbox. */
function load(): { model: Model; suggest: Suggest } {
  const window: { BujoLog: { scan?: { model: Model; suggest: Suggest } } } = { BujoLog: {} };
  const context = vm.createContext({ window, String, Math, Number, Array, Object, RegExp, Date, Blob: class {} });
  for (const file of ["dates.js", "scan/model.js", "scan/titles.js", "scan/suggest.js"]) vm.runInContext(readFileSync(new URL(`../public/js/log/${file}`, import.meta.url), "utf8"), context);
  return window.BujoLog.scan!;
}

const { model, suggest } = load();
model.setClock(() => new Date(2026, 10, 25, 9, 0, 0));
const DRAFT_LINE = { id: "l1", type: "task", title: "Zahnarzt Termin vereinbaren", tags: [], status: "new", target: null, before: null, after: null, contested: false, include: true, confidence: 0.9 };

/** A review state with one new line. */
function state(): { kind: string; date: string; page: number; pages: number[]; items: Item[] } {
  return model.fromDraft({ id: "d", kind: "daily", detected: { kind: "daily" }, date: "2026-11-25", fallbackDate: "2026-11-25", items: [DRAFT_LINE] }) as never;
}

const check = (over: Partial<Check>): Check => ({ id: "l1", status: "new", target: null, before: null, after: null, contested: false, ...over });

test("review keeps calendar and future lines in paper order even across repeated groups", () => {
  const calendar = { kind: "calendar", items: [{ id: "a", dayText: "20" }, { id: "b", dayText: "2" }, { id: "c", dayText: "20" }] };
  const future = { kind: "future", items: [{ id: "a", month: "2027-03" }, { id: "b", month: "2027-01" }, { id: "c", month: "2027-03" }] };
  assert.deepEqual(Array.from(model.ordered(calendar), (row) => [row.item.id, row.group]), [["a", "20"], ["b", "02"], ["c", "20"]]);
  assert.deepEqual(Array.from(model.ordered(future), (row) => [row.item.id, row.group]), [["a", "2027-03"], ["b", "2027-01"], ["c", "2027-03"]]);
});

test("a confirmed match stays when the edited text still names that task", () => {
  const review = state();
  const item = review.items[0];
  suggest.confirm(item, "a");
  item.title = "Zahnarzt Termin vereinbaren!";
  assert.equal("bindTo" in model.checkBody(review).items[0], false, "the rematch asks without the old binding");
  const again = model.mergeChecks(review, { items: [check({ suggestion: { entryId: "a", score: 0.65 }, candidates: [{ entryId: "a", score: 0.65 }] })] });
  assert.equal(again, true, "the kept binding is checked again to bind");
  assert.equal(item.bindTo, "a");
  assert.equal(model.checkBody(review).items[0].bindTo, "a");
});

test("a confirmed match is dropped when the text is clearly a different task, and the new suggestion shows", () => {
  const review = state();
  const item = review.items[0];
  suggest.confirm(item, "a");
  item.title = "Brot kaufen";
  const again = model.mergeChecks(review, { items: [check({ suggestion: { entryId: "b", score: 0.65 }, candidates: [{ entryId: "b", score: 0.65 }] })] });
  assert.equal(again, false);
  assert.equal(item.bindTo, null);
  assert.equal(item.suggestion.entryId, "b");
});

test("a confirmed match is dropped when nothing matches any more", () => {
  const review = state();
  const item = review.items[0];
  suggest.confirm(item, "a");
  item.title = "Etwas ganz anderes";
  model.mergeChecks(review, { items: [check({})] });
  assert.equal(item.bindTo, null);
  assert.equal(item.suggestion, null);
});

test("a strong carry of the bound task keeps the binding, a strong carry of another task drops it", () => {
  const review = state();
  const item = review.items[0];
  suggest.confirm(item, "a");
  item.title = "Zahnarzt Termin vereinbaren 2";
  model.mergeChecks(review, { items: [check({ movedFrom: { id: "a", date: "2026-11-20" } })] });
  assert.equal(item.bindTo, "a");
  item.title = "Brot kaufen";
  model.mergeChecks(review, { items: [check({ movedFrom: { id: "b", date: "2026-11-21" } })] });
  assert.equal(item.bindTo, null);
  assert.equal(item.movedFrom.id, "b");
});

test("an answer for an older title is ignored", () => {
  const review = state();
  const item = review.items[0];
  item.title = "newer";
  model.mergeChecks(review, { items: [check({ suggestion: { entryId: "a", score: 0.65 }, candidates: [{ entryId: "a", score: 0.65 }] })] }, { l1: "older" });
  assert.equal(item.suggestion, null);
});

test("editing the title lets a dismissed suggestion come back", () => {
  const item = state().items[0];
  item.declined = true;
  suggest.edited(item);
  assert.equal(item.declined, false);
});

type Ctx = { app: TestApp; ocr: FakeOcr; signed: Signed };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const TODAY = "2026-11-25";

async function withLogScan(fn: (ctx: Ctx) => Promise<void>): Promise<void> {
  const ocr = await startFakeOcr([]);
  try {
    await withApp(async (app) => fn({ app, ocr, signed: await signUp(app.base) }), { ocr: createOcrClient(ocr.url, { timeoutMs: 1500 }) });
  } finally {
    await ocr.close();
  }
}

test("api: a check of an edited title suggests the task the new text names, and a carry of another", async () => {
  await withLogScan(async (ctx) => {
    const seed = async (date: string, title: string) => (await api(ctx.app.base, "POST", "/api/entries", { body: { date, type: "task", title }, headers: ctx.signed.headers })).json.entry.id as string;
    const zahn = await seed("2026-11-20", "Zahnarzt anrufen");
    const post = await seed("2026-11-22", "Post abholen");
    ctx.ocr.setLines([line("none", "25.11.2026"), line("•", "Kruemel xyz")]);
    const scanned = await fetch(`${ctx.app.base}/api/log/scan`, { method: "POST", headers: { "content-type": "image/png", ...ctx.signed.headers }, body: new Uint8Array(PNG) });
    const draft = (await scanned.json()).draft as { id: string; items: Array<{ id: string; suggestion?: unknown }> };
    assert.equal(draft.items[0].suggestion, undefined);
    const ask = async (title: string) => (await api(ctx.app.base, "POST", `/api/log/scan/${draft.id}/check`, { body: { date: TODAY, items: [{ id: "l1", type: "task", title }] }, headers: ctx.signed.headers })).json.items[0];
    assert.equal((await ask("Zahnarzt Termin vereinbaren")).suggestion.entryId, zahn);
    assert.equal((await ask("Post abholen")).movedFrom.id, post);
    assert.equal((await ask("")).movedFrom, undefined);
  });
});
