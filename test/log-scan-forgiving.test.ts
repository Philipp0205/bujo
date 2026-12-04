import assert from "node:assert/strict";
import test from "node:test";
import { demoSource } from "../src/caldav/source.ts";
import { createEntryStore } from "../src/log/store.ts";
import { matchKey } from "../src/scan/match.ts";
import { createOcrClient } from "../src/scan/ocr-client.ts";
import { fixedReader, resolveSlots } from "../src/log/scan/plan.ts";
import type { Line } from "../src/log/scan/types.ts";
import type { EntryType, ScanEntry } from "../src/log/types.ts";
import { line, startFakeOcr, type FakeOcr } from "./fake-ocr.ts";
import { api, signUp, withApp, type Signed, type TestApp } from "./helpers.ts";

const TODAY = "2026-11-25";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

/** An open task of a day, as the matcher reads it. */
function entry(id: string, title: string, date: string, over: Partial<ScanEntry> = {}): ScanEntry {
  const type: EntryType = "task";
  return { id, date, horizon: "day", type, title, tags: [], time: null, body: null, collectionId: null, important: false, agent: false, hasPhoto: false, indent: 0, sync: "local", syncError: null, position: 0, page: 1, createdAt: 0, updatedAt: 0, onPaper: true, scan: { key: matchKey(title), type, title, tags: [], time: null, at: 0 }, ...over };
}

const task = (id: string, title: string, over: Partial<Line> = {}): Line => ({ id, type: "task", title, tags: [], time: null, ...over });

/** The resolutions of lines placed on today, against open tasks of earlier days. */
function plan(entries: ScanEntry[], lines: Line[]) {
  const slot = { horizon: "day" as const, date: TODAY };
  return resolveSlots(lines.map((l) => ({ line: l, slot })), fixedReader(entries));
}

test("reworded lines get a suggestion and stay new: nothing binds without confirmation", () => {
  for (const [old, written] of [
    ["Zahnarzt anrufen", "Zahnarzt Termin vereinbaren"],
    ["Paket abgeben", "Paket zur Post bringen"],
    ["Steuer machen", "Steuererklärung abgeben"],
    ["Bericht fertigstellen", "Bericht für Chef schreiben"],
  ]) {
    const out = plan([entry("a", old, "2026-11-20")], [task("l1", written)]).get("l1")!;
    assert.equal(out.status, "new", written);
    assert.equal(out.target, null, written);
    assert.equal(out.movedFrom, undefined, written);
    assert.equal(out.suggestion?.entryId, "a", written);
    assert.equal(out.suggestion?.title, old);
    assert.equal(out.ambiguous, undefined);
  }
});

test("no suggestion for a lone generic verb, a lone stopword or a different task", () => {
  for (const [old, written] of [
    ["Einkaufen", "Milch und Brot kaufen"],
    ["Mama anrufen", "Zahnarzt anrufen"],
    ["Brief für Oma", "Auto für TÜV"],
    ["Task 1", "Task 2"],
  ]) {
    const out = plan([entry("a", old, "2026-11-20")], [task("l1", written)]).get("l1")!;
    assert.equal(out.suggestion, undefined, `${old} / ${written}`);
    assert.equal(out.candidates, undefined, `${old} / ${written}`);
  }
});

test("two candidates about as close: ambiguous, no preselected suggestion, both offered", () => {
  const open = [entry("a", "Zahnarzt Termin", "2026-11-20"), entry("b", "Zahnarzt Rechnung", "2026-11-21"), entry("c", "Brot", "2026-11-22")];
  const out = plan(open, [task("l1", "Zahnarzt vereinbaren")]).get("l1")!;
  assert.equal(out.ambiguous, true);
  assert.equal(out.suggestion, undefined);
  assert.deepEqual(out.candidates!.slice(0, 2).map((c) => c.entryId).sort(), ["a", "b"]);
  assert.ok(out.candidates!.length <= 4);
});

test("candidates are open tasks, best first, at most four, padded with the newest open tasks", () => {
  const open = ["a", "b", "c", "d", "e", "f"].map((id, at) => entry(id, id === "a" ? "Zahnarzt anrufen" : `Sache ${id}`, `2026-11-${String(10 + at).padStart(2, "0")}`));
  const out = plan(open, [task("l1", "Zahnarzt Termin vereinbaren")]).get("l1")!;
  assert.equal(out.candidates!.length, 4);
  assert.equal(out.candidates![0].entryId, "a");
  assert.deepEqual(out.candidates!.slice(1).map((c) => c.entryId), ["f", "e", "d"]);
});

test("a task older than the 14 day window is suggested for any score, never carried silently", () => {
  const old = entry("a", "Post abholen", "2026-10-01");
  const same = plan([old], [task("l1", "Post abholen")]).get("l1")!;
  assert.equal(same.movedFrom, undefined);
  assert.equal(same.suggestion?.entryId, "a");
  const reworded = plan([entry("b", "Zahnarzt anrufen", "2026-10-01")], [task("l1", "Zahnarzt Termin vereinbaren")]).get("l1")!;
  assert.equal(reworded.suggestion?.entryId, "b");
});

test("a strong match inside the window still binds on its own and gets no suggestion", () => {
  const out = plan([entry("a", "Post abholen", "2026-11-20")], [task("l1", "Post abholen")]).get("l1")!;
  assert.deepEqual(out.movedFrom, { id: "a", date: "2026-11-20" });
  assert.equal(out.suggestion, undefined);
});

test("a confirmed line moves that task, each task once; a task that is done, missing or taken binds nothing", () => {
  const open = [entry("a", "Zahnarzt anrufen", "2026-11-20"), entry("d", "Zahnarzt anrufen", "2026-11-20", { type: "done" })];
  const out = plan(open, [task("l1", "Zahnarzt Termin vereinbaren", { bindTo: "a" }), task("l2", "Zahnarzt Termin vereinbaren", { bindTo: "a" }), task("l3", "Zahnarzt Termin vereinbaren", { bindTo: "d" }), task("l4", "Zahnarzt Termin vereinbaren", { bindTo: "zzz" })]);
  assert.deepEqual(out.get("l1")?.movedFrom, { id: "a", date: "2026-11-20" });
  for (const id of ["l2", "l3", "l4"]) assert.equal(out.get(id)?.movedFrom, undefined, id);
  assert.equal(out.get("l2")?.suggestion, undefined, "the task is taken, so it is not suggested to another line");
});

test("a reworded line on the entry's own day is suggested too, and confirmed it edits that entry instead of adding one", () => {
  const same = entry("a", "Zahnarzt anrufen", TODAY);
  const suggested = plan([same], [task("l1", "Zahnarzt Termin vereinbaren")]).get("l1")!;
  assert.equal(suggested.status, "new");
  assert.equal(suggested.suggestion?.entryId, "a");
  const confirmed = plan([same], [task("l1", "Zahnarzt Termin vereinbaren", { bindTo: "a" })]).get("l1")!;
  assert.equal(confirmed.status, "edited");
  assert.equal(confirmed.target?.id, "a");
  assert.equal(confirmed.after?.title, "Zahnarzt Termin vereinbaren");
});

test("a line the person un-matched is never suggested or bound", () => {
  const out = plan([entry("a", "Zahnarzt anrufen", "2026-11-20")], [task("l1", "Zahnarzt Termin vereinbaren", { unmatched: true, bindTo: "a" })]).get("l1")!;
  assert.equal(out.suggestion, undefined);
  assert.equal(out.movedFrom, undefined);
});

type Ctx = { app: TestApp; ocr: FakeOcr; signed: Signed };
type Item = { id: string; type: string; title: string; tags: string[]; time: string | null; status: string; include: boolean; suggestion?: { entryId: string }; candidates?: Array<{ entryId: string }>; ambiguous?: boolean; movedFrom?: { id: string } };
type Row = { id: string; date: string; type: string; title: string; isTrace?: boolean };

async function withLogScan(fn: (ctx: Ctx) => Promise<void>): Promise<void> {
  const ocr = await startFakeOcr([]);
  try {
    await withApp(demoSource(), async (app) => fn({ app, ocr, signed: await signUp(app.base) }), { ocr: createOcrClient(ocr.url, { timeoutMs: 1500 }) });
  } finally {
    await ocr.close();
  }
}

const header = (date: string) => line("none", `${date.slice(8, 10)}.${date.slice(5, 7)}.${date.slice(0, 4)}`);

async function scan(ctx: Ctx, lines: ReturnType<typeof line>[]) {
  ctx.ocr.setLines(lines);
  const response = await fetch(`${ctx.app.base}/api/log/scan`, { method: "POST", headers: { "content-type": "image/png", ...ctx.signed.headers }, body: new Uint8Array(PNG) });
  return (await response.json()).draft as { id: string; items: Item[] };
}

/** Applies every kept line; `bind` names the entry a line (by its place in the review) is confirmed as. */
function apply(ctx: Ctx, draft: { id: string; items: Item[] }, date: string, bind: Record<number, string> = {}) {
  const items = draft.items.map((i, at) => ({ id: i.id, type: i.type, title: i.title, tags: i.tags, time: i.time, include: i.include, ...(bind[at] ? { bindTo: bind[at] } : {}) }));
  return api(ctx.app.base, "POST", `/api/log/scan/${draft.id}/apply`, { body: { date, items }, headers: ctx.signed.headers });
}

const rows = async (ctx: Ctx) => (await api(ctx.app.base, "GET", "/api/entries?from=2026-09-01&to=2026-12-31", { headers: ctx.signed.headers })).json.entries as Row[];
const traces = async (ctx: Ctx) =>
  ((await api(ctx.app.base, "GET", "/api/entries?from=2026-09-01&to=2026-12-31&traces=1", { headers: ctx.signed.headers })).json.traces as Array<{ date: string; kind: string }>).map((t) => `${t.date} ${t.kind}`);
const seed = async (ctx: Ctx, date: string, title: string, type = "task") =>
  (await api(ctx.app.base, "POST", "/api/entries", { body: { date, type, title }, headers: ctx.signed.headers })).json.entry.id as string;

test("api: a reworded line is suggested, and applied without confirmation it adds a new entry and leaves the old one open", async () => {
  await withLogScan(async (ctx) => {
    const id = await seed(ctx, "2026-11-20", "Zahnarzt anrufen");
    const draft = await scan(ctx, [header(TODAY), line("•", "Zahnarzt Termin vereinbaren")]);
    assert.equal(draft.items[0].status, "new");
    assert.equal(draft.items[0].suggestion?.entryId, id);
    assert.equal((await apply(ctx, draft, TODAY)).status, 200);
    const all = await rows(ctx);
    assert.deepEqual(all.map((r) => `${r.date} ${r.type} ${r.title}`).sort(), ["2026-11-20 task Zahnarzt anrufen", "2026-11-25 task Zahnarzt Termin vereinbaren"]);
  });
});

test("api: confirmed, the reworded line moves the original entry (same id) and leaves a migrated trace on the old page", async () => {
  await withLogScan(async (ctx) => {
    const id = await seed(ctx, "2026-11-20", "Zahnarzt anrufen");
    const draft = await scan(ctx, [header(TODAY), line("•", "Zahnarzt Termin vereinbaren")]);
    const checked = await api(ctx.app.base, "POST", `/api/log/scan/${draft.id}/check`, { body: { date: TODAY, items: [{ id: draft.items[0].id, type: "task", title: "Zahnarzt Termin vereinbaren", bindTo: id }] }, headers: ctx.signed.headers });
    assert.equal(checked.json.items[0].movedFrom.id, id);
    assert.equal((await apply(ctx, draft, TODAY, { 0: id })).status, 200);
    const all = await rows(ctx);
    assert.deepEqual(all.map((r) => `${r.id === id} ${r.date} ${r.type}`), ["true 2026-11-25 task"]);
    assert.deepEqual(await traces(ctx), ["2026-11-20 migrated"]);
  });
});

test("api: an open task older than the 14 day window is suggested, and confirming moves it without a duplicate", async () => {
  await withLogScan(async (ctx) => {
    const id = await seed(ctx, "2026-10-02", "Steuer machen");
    const draft = await scan(ctx, [header(TODAY), line("•", "Steuererklärung abgeben")]);
    assert.equal(draft.items[0].suggestion?.entryId, id);
    assert.equal((await apply(ctx, draft, TODAY, { 0: id })).status, 200);
    const all = await rows(ctx);
    assert.deepEqual(all.map((r) => `${r.id === id} ${r.date} ${r.title}`), ["true 2026-11-25 Steuer machen"]);
    assert.deepEqual(await traces(ctx), ["2026-10-02 migrated"]);
  });
});

test("api: the server refuses a confirmed binding to a missing, closed or already taken task, and writes nothing", async () => {
  await withLogScan(async (ctx) => {
    const open = await seed(ctx, "2026-11-20", "Zahnarzt anrufen");
    const closed = await seed(ctx, "2026-11-20", "Zahnarzt anrufen", "done");
    const draft = await scan(ctx, [header(TODAY), line("•", "Zahnarzt Termin vereinbaren"), line("•", "Zahnarzt Termin vereinbaren")]);
    for (const bind of [{ 0: "nope" }, { 0: closed }, { 0: open, 1: open }] as Array<Record<number, string>>) {
      const response = await apply(ctx, draft, TODAY, bind);
      assert.equal(response.status, 400, JSON.stringify(bind));
      assert.match(response.json.error, /items\[\d\]/);
    }
    assert.equal((await rows(ctx)).length, 2, "nothing was written");
  });
});

test("api: an entry of another account cannot be bound", async () => {
  await withLogScan(async (ctx) => {
    ctx.app.db.exec("PRAGMA foreign_keys = OFF"); // the app has one account, so a stranger's row can only be made by hand
    const foreign = createEntryStore(ctx.app.db).create("someone-else", { date: "2026-11-20", horizon: "day", type: "task", title: "Zahnarzt anrufen", tags: [], time: null, important: false, agent: false, section: null } as never, 1).id;
    const draft = await scan(ctx, [header(TODAY), line("•", "Zahnarzt Termin vereinbaren")]);
    assert.equal(draft.items[0].suggestion, undefined);
    assert.equal((await apply(ctx, draft, TODAY, { 0: foreign })).status, 400);
  });
});

test("api: an ambiguous line answers no suggestion and two candidates", async () => {
  await withLogScan(async (ctx) => {
    await seed(ctx, "2026-11-20", "Zahnarzt Termin");
    await seed(ctx, "2026-11-21", "Zahnarzt Rechnung");
    const draft = await scan(ctx, [header(TODAY), line("•", "Zahnarzt vereinbaren")]);
    assert.equal(draft.items[0].ambiguous, true);
    assert.equal(draft.items[0].suggestion, undefined);
    assert.equal(draft.items[0].candidates?.length, 2);
  });
});
