import assert from "node:assert/strict";
import test from "node:test";
import { demoSource } from "../src/caldav/source.ts";
import { createOcrClient } from "../src/scan/ocr-client.ts";
import { line, startFakeOcr, type FakeOcr } from "./fake-ocr.ts";
import { api, signUp, withApp, type Signed } from "./helpers.ts";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const YESTERDAY = "2026-11-24";
const TODAY = "2026-11-25";
const header = (date: string) => line("none", `${date.slice(8, 10)}.${date.slice(5, 7)}.${date.slice(0, 4)}`);

type Ctx = { base: string; ocr: FakeOcr; signed: Signed };
type Item = { id: string; type: string; title: string; tags: string[]; time: string | null; status: string; include: boolean; month?: string };
type Draft = { id: string; items: Item[] };
type Entry = { id: string; date: string; horizon: string; type: string; title: string; collectionId: string | null };

async function withScan(fn: (ctx: Ctx) => Promise<void>): Promise<void> {
  const ocr = await startFakeOcr([]);
  try {
    await withApp(demoSource(), async ({ base }) => {
      await fn({ base, ocr, signed: await signUp(base) });
    }, { ocr: createOcrClient(ocr.url, { timeoutMs: 1500 }) });
  } finally {
    await ocr.close();
  }
}

async function scan(ctx: Ctx, lines: ReturnType<typeof line>[]): Promise<Draft> {
  ctx.ocr.setLines(lines);
  const response = await fetch(`${ctx.base}/api/log/scan`, { method: "POST", headers: { "content-type": "image/png", ...ctx.signed.headers }, body: new Uint8Array(PNG) });
  return (await response.json()).draft as Draft;
}

const seed = async (ctx: Ctx, date: string, title: string): Promise<string> =>
  (await api(ctx.base, "POST", "/api/entries", { body: { date, type: "task", title }, headers: ctx.signed.headers })).json.entry.id;

/** A page of the request the way the review sends it: every line, the kept ones included. */
const pageOf = (draft: Draft, place: Record<string, unknown>, include: (item: Item) => boolean = (item) => item.include) => ({
  draftId: draft.id,
  ...place,
  items: draft.items.map((i) => ({ id: i.id, type: i.type, title: i.title, tags: i.tags, time: i.time, include: include(i), ...(i.month ? { month: i.month } : {}) })),
});
/** The line id of the OCR line with this text (the date header takes an id too). */
const idOf = (draft: Draft, title: string): string => draft.items.find((item) => item.title === title)!.id;
const post = (ctx: Ctx, step: "check" | "apply", body: unknown) => api(ctx.base, "POST", `/api/log/scan/migrate/${step}`, { body, headers: ctx.signed.headers });
/** An entry by id, from the log lists (every horizon) or, with `collection`, from that collection's page. */
const get = async (ctx: Ctx, id: string, collection?: string): Promise<Entry> => {
  const path = collection ? `/api/entries?collection=${collection}` : "/api/entries?from=2026-11-01&to=2026-12-31";
  return (await api(ctx.base, "GET", path, { headers: ctx.signed.headers })).json.entries.find((entry: Entry) => entry.id === id);
};
const listed = async (ctx: Ctx, from = "2026-11-01", to = "2026-12-31") => (await api(ctx.base, "GET", `/api/entries?from=${from}&to=${to}&traces=1`, { headers: ctx.signed.headers })).json;

/** Yesterday's page with one > line, and today's page with the same task and a new line. */
async function basic(ctx: Ctx) {
  const id = await seed(ctx, YESTERDAY, "Post abholen");
  const source = await scan(ctx, [header(YESTERDAY), line(">", "Post abholen")]);
  const today = await scan(ctx, [header(TODAY), line("•", "Post abholen"), line("•", "Milch kaufen")]);
  return { id, source, today, sourcePage: pageOf(source, { date: YESTERDAY }), todayPage: pageOf(today, { date: TODAY }) };
}

test("check pairs the > line with today's line and answers the page checks, writing nothing", async () => {
  await withScan(async (ctx) => {
    const { id, sourcePage, todayPage } = await basic(ctx);
    const res = await post(ctx, "check", { source: sourcePage, destinations: [todayPage] });
    assert.equal(res.status, 200);
    const [row] = res.json.migrations;
    assert.equal(row.status, "matched");
    assert.equal(row.entry.id, id);
    assert.equal(row.destination.draftId, todayPage.draftId);
    assert.equal(res.json.pages.length, 2);
    assert.ok(Array.isArray(res.json.pages[0].items));
    assert.equal((await get(ctx, id)).date, YESTERDAY);
  });
});

test("apply to today moves the entry: same id, new date, a > trace on yesterday, no second entry", async () => {
  await withScan(async (ctx) => {
    const { id, sourcePage, todayPage } = await basic(ctx);
    const res = await post(ctx, "apply", { source: sourcePage, destinations: [todayPage] });
    assert.equal(res.status, 200);
    const moved = await get(ctx, id);
    assert.equal(moved.date, TODAY);
    const all = await listed(ctx);
    assert.equal(all.entries.filter((e: Entry) => e.title === "Post abholen").length, 1);
    assert.deepEqual(all.traces.filter((t: { date: string }) => t.date === YESTERDAY).map((t: { entryId: string; kind: string }) => [t.entryId, t.kind]), [[id, "migrated"]]);
    assert.ok(all.entries.some((e: Entry) => e.title === "Milch kaufen" && e.date === TODAY), "the new line on today is created");
    assert.ok(res.json.pages.every((p: { results: unknown[] }) => Array.isArray(p.results)));
  });
});

test("a collection page moves the task onto the collection and creates nothing else, on any day or on the collection", async () => {
  await withScan(async (ctx) => {
    const id = await seed(ctx, YESTERDAY, "Dune lesen");
    const collection = (await api(ctx.base, "POST", "/api/collections", { body: { name: "Reading list" }, headers: ctx.signed.headers })).json.collection.id as string;
    const source = await scan(ctx, [header(YESTERDAY), line(">", "Dune lesen")]);
    const books = await scan(ctx, [header(TODAY), line("•", "Dune lesen"), line("•", "Krieg und Frieden"), line("x", "Fertig")]);
    const res = await post(ctx, "apply", { source: pageOf(source, { date: YESTERDAY }), destinations: [pageOf(books, { collectionId: collection })] });
    assert.equal(res.status, 200, JSON.stringify(res.json));
    const onCollection = (await api(ctx.base, "GET", `/api/entries?collection=${collection}`, { headers: ctx.signed.headers })).json.entries as Entry[];
    assert.deepEqual(onCollection.map((entry) => entry.id), [id]);
    assert.deepEqual((await listed(ctx)).entries, []);
  });
});

test("apply to a collection page files the entry on the collection and leaves a trace", async () => {
  await withScan(async (ctx) => {
    const id = await seed(ctx, YESTERDAY, "Dune lesen");
    const collection = (await api(ctx.base, "POST", "/api/collections", { body: { name: "Books" }, headers: ctx.signed.headers })).json.collection.id as string;
    const source = await scan(ctx, [header(YESTERDAY), line(">", "Dune lesen")]);
    const books = await scan(ctx, [line("none", "Books"), line("•", "Dune lesen")]);
    const res = await post(ctx, "apply", { source: pageOf(source, { date: YESTERDAY }), destinations: [pageOf(books, { collectionId: collection })] });
    assert.equal(res.status, 200);
    assert.equal((await get(ctx, id, collection)).collectionId, collection);
    assert.equal((await listed(ctx)).traces.length, 1);
  });
});

test("apply to a monthly tasks page moves the entry to the month-task lane", async () => {
  await withScan(async (ctx) => {
    const id = await seed(ctx, YESTERDAY, "Steuererklaerung machen");
    const source = await scan(ctx, [header(YESTERDAY), line(">", "Steuererklaerung machen")]);
    const month = await scan(ctx, [line("•", "Steuererklaerung machen")]);
    const res = await post(ctx, "apply", { source: pageOf(source, { date: YESTERDAY }), destinations: [pageOf(month, { kind: "month-task", month: "2026-11" })] });
    assert.equal(res.status, 200);
    const moved = await get(ctx, id);
    assert.deepEqual([moved.horizon, moved.date], ["month-task", "2026-11-30"]);
    assert.equal((await listed(ctx)).traces.length, 1);
  });
});

test("apply to a future log page moves the entry to its month", async () => {
  await withScan(async (ctx) => {
    const id = await seed(ctx, YESTERDAY, "Urlaub planen");
    const source = await scan(ctx, [header(YESTERDAY), line(">", "Urlaub planen")]);
    const future = await scan(ctx, [line("•", "Urlaub planen")]);
    const page = { ...pageOf(future, { kind: "future" }), items: pageOf(future, {}).items.map((item) => ({ ...item, month: "2026-12" })) };
    const res = await post(ctx, "apply", { source: pageOf(source, { date: YESTERDAY }), destinations: [page] });
    assert.equal(res.status, 200);
    const moved = await get(ctx, id);
    assert.deepEqual([moved.horizon, moved.date], ["future", "2026-12-31"]);
    assert.equal((await listed(ctx)).traces.length, 1);
  });
});

test("an x on yesterday marks done, Leave open keeps the task open, and an unmatched > never closes", async () => {
  await withScan(async (ctx) => {
    const kept = await seed(ctx, YESTERDAY, "Zahnarzt anrufen");
    const finished = await seed(ctx, YESTERDAY, "Brot kaufen");
    const source = await scan(ctx, [header(YESTERDAY), line(">", "Zahnarzt anrufen"), line("x", "Brot kaufen")]);
    const today = await scan(ctx, [header(TODAY), line("•", "Zahnarzt anrufen")]);
    const body = { source: pageOf(source, { date: YESTERDAY }), destinations: [pageOf(today, { date: TODAY })], pairs: { [idOf(source, "Zahnarzt anrufen")]: "keep" } };
    const res = await post(ctx, "apply", body);
    assert.equal(res.status, 200, JSON.stringify(res.json));
    assert.equal((await get(ctx, finished)).type, "done");
    const open = await get(ctx, kept);
    assert.deepEqual([open.type, open.date], ["task", YESTERDAY]);
    assert.ok((await listed(ctx)).entries.some((e: Entry) => e.title === "Zahnarzt anrufen" && e.date === TODAY && e.type === "task" && e.id !== kept), "its line on today is a new entry");
  });
});

test("the order of the destination pages does not change the result", async () => {
  const run = async (reverse: boolean): Promise<string[]> => {
    let result: string[] = [];
    await withScan(async (ctx) => {
      await seed(ctx, YESTERDAY, "Post abholen");
      await seed(ctx, YESTERDAY, "Steuererklaerung machen");
      const source = await scan(ctx, [header(YESTERDAY), line(">", "Post abholen"), line(">", "Steuererklaerung machen")]);
      const today = await scan(ctx, [header(TODAY), line("•", "Post abholen"), line("•", "Milch kaufen")]);
      const month = await scan(ctx, [line("•", "Steuererklaerung machen")]);
      const pages = [pageOf(today, { date: TODAY }), pageOf(month, { kind: "month-task", month: "2026-11" })];
      const res = await post(ctx, "apply", { source: pageOf(source, { date: YESTERDAY }), destinations: reverse ? pages.reverse() : pages });
      assert.equal(res.status, 200);
      const all = await listed(ctx);
      result = all.entries.map((e: Entry) => `${e.horizon} ${e.date} ${e.type} ${e.title}`).sort();
    });
    return result;
  };
  assert.deepEqual(await run(false), await run(true));
});

test("a second apply of the same drafts is a 409", async () => {
  await withScan(async (ctx) => {
    const { sourcePage, todayPage } = await basic(ctx);
    assert.equal((await post(ctx, "apply", { source: sourcePage, destinations: [todayPage] })).status, 200);
    assert.equal((await post(ctx, "apply", { source: sourcePage, destinations: [todayPage] })).status, 409);
  });
});

test("validation: shape errors are 400 and name the field, an unknown draft is 404", async () => {
  await withScan(async (ctx) => {
    const { source, today, sourcePage, todayPage } = await basic(ctx);
    const other = pageOf(await scan(ctx, [header(YESTERDAY), line(">", "Anderes")]), { date: YESTERDAY });
    const status = async (body: unknown) => (await post(ctx, "check", body)).status;
    assert.equal(await status({ destinations: [todayPage] }), 400, "no source");
    assert.equal(await status({ source: [sourcePage, other], destinations: [todayPage] }), 400, "two sources");
    assert.equal(await status({ source: sourcePage, destinations: [] }), 400, "no destination");
    assert.equal(await status({ source: sourcePage }), 400, "destinations missing");
    assert.equal(await status({ source: sourcePage, destinations: [todayPage], pairs: { l1: { draftId: today.id, lineId: "l99" } } }), 400, "unknown pair line");
    assert.equal(await status({ source: sourcePage, destinations: [todayPage], pairs: { l9: "keep" } }), 400, "unknown source line");
    assert.equal(await status({ source: sourcePage, destinations: [{ ...todayPage, draftId: source.id }] }), 400, "a draft twice");
    assert.equal(await status({ source: sourcePage, destinations: Array.from({ length: 10 }, () => todayPage) }), 400, "too many pages");
    const missing = await post(ctx, "check", { source: sourcePage, destinations: [{ ...todayPage, draftId: "nope" }] });
    assert.equal(missing.status, 404);
    const bad = await post(ctx, "check", { source: { ...sourcePage, items: "x" }, destinations: [todayPage] });
    assert.match(bad.json.error, /items/);
  });
});
