import assert from "node:assert/strict";
import test from "node:test";
import { demoSource } from "../src/caldav/source.ts";
import { openDb } from "../src/db.ts";
import { fixedReader, resolveSlots } from "../src/log/scan/plan.ts";
import { createEntryStore } from "../src/log/store.ts";
import { createSyncService } from "../src/sync/service.ts";
import { matchKey } from "../src/scan/match.ts";
import { loadCalDavConfig } from "../src/caldav/config.ts";
import type { Line } from "../src/log/scan/types.ts";
import type { ScanEntry } from "../src/log/types.ts";
import { LIST_PATHS, startFakeCalDav, SYNC_SETTINGS, syncEnv } from "./fake-caldav.ts";
import { api, signUp, withApp } from "./helpers.ts";

const TODAY = "2026-11-20";
const NOW = Date.parse("2026-11-20T10:00:00Z");

type Signed = Awaited<ReturnType<typeof signUp>>;

async function add(base: string, signed: Signed, title: string, date: string): Promise<string> {
  const made = await api(base, "POST", "/api/entries", { body: { type: "task", date, title }, headers: signed.headers });
  assert.equal(made.status, 201);
  return made.json.entry.id;
}

async function openTitles(base: string, signed: Signed): Promise<string[]> {
  const result = await api(base, "GET", `/api/open?today=${TODAY}`, { headers: signed.headers });
  return (result.json.entries as Array<{ title: string }>).map((entry) => entry.title);
}

test("closing by hand is a PATCH to dropped: the row leaves Open, and undo puts it back in the same place", async () => {
  await withApp(demoSource(), async ({ base }) => {
    const signed = await signUp(base);
    await add(base, signed, "first", "2026-11-10");
    const middle = await add(base, signed, "middle", "2026-11-12");
    await add(base, signed, "last", "2026-11-19");
    const closed = await api(base, "PATCH", `/api/entries/${middle}`, { body: { type: "dropped" }, headers: signed.headers });
    assert.equal(closed.status, 200);
    assert.equal(closed.json.entry.type, "dropped");
    assert.deepEqual(await openTitles(base, signed), ["first", "last"]);
    const undone = await api(base, "PATCH", `/api/entries/${middle}`, { body: { type: "task" }, headers: signed.headers });
    assert.equal(undone.json.entry.type, "task");
    assert.deepEqual(await openTitles(base, signed), ["first", "middle", "last"]);
  });
});

test("closing and undoing a task written on paper leaves it on paper", async () => {
  await withApp(demoSource(), async ({ base }) => {
    const signed = await signUp(base);
    const id = await add(base, signed, "on the page", "2026-11-12");
    await api(base, "POST", `/api/entries/${id}/written`, { headers: signed.headers });
    await api(base, "PATCH", `/api/entries/${id}`, { body: { type: "dropped" }, headers: signed.headers });
    await api(base, "PATCH", `/api/entries/${id}`, { body: { type: "task" }, headers: signed.headers });
    const open = await api(base, "GET", `/api/open?today=${TODAY}`, { headers: signed.headers });
    assert.equal(open.json.entries[0].onPaper, true);
  });
});

test("sync: closing pushes STATUS:CANCELLED (never COMPLETED) and undo pushes NEEDS-ACTION again", async () => {
  const fake = await startFakeCalDav();
  const db = openDb(":memory:");
  db.prepare("INSERT INTO users (id, name, recovery_hash, created_at) VALUES ('u1', 'T', 'h', 1)").run();
  try {
    let n = 0;
    const service = createSyncService({ db, caldav: loadCalDavConfig(syncEnv(fake))!, sync: { ...SYNC_SETTINGS }, now: () => NOW, uuid: () => `uid-${++n}`, log: () => {} });
    const entries = createEntryStore(db);
    const box = LIST_PATHS["bujo-test"];
    const created = entries.create("u1", { date: "2026-11-12", type: "task", title: "stale", tags: [], time: null }, NOW);
    service.enqueue("u1", created);
    await service.idle();
    assert.ok(fake.read(box, "uid-1.ics")!.includes("STATUS:NEEDS-ACTION"));

    service.enqueue("u1", entries.update("u1", created.id, { type: "dropped" }, NOW + 1)!);
    await service.idle();
    const closed = fake.read(box, "uid-1.ics")!;
    assert.ok(closed.includes("STATUS:CANCELLED"));
    assert.equal(closed.includes("STATUS:COMPLETED"), false);

    service.enqueue("u1", entries.update("u1", created.id, { type: "task" }, NOW + 2)!);
    await service.idle();
    const reopened = fake.read(box, "uid-1.ics")!;
    assert.ok(reopened.includes("STATUS:NEEDS-ACTION"));
    assert.equal(reopened.includes("STATUS:CANCELLED"), false);
    assert.equal(entries.get("u1", created.id)!.sync, "synced");
  } finally {
    db.close();
    await fake.close();
  }
});

const entry = (id: string, title: string, date: string, over: Partial<ScanEntry> = {}): ScanEntry => ({
  id, date, horizon: "day", type: "task", title, tags: [], time: null, body: null, collectionId: null, important: false, agent: false, hasPhoto: false,
  indent: 0, sync: "local", syncError: null, position: 0, page: 1, createdAt: 0, updatedAt: 0, onPaper: true,
  scan: { key: matchKey(title), type: "task", title, tags: [], time: null, at: 0 }, ...over,
});
const line = (id: string, title: string): Line => ({ id, type: "task", title, tags: [], time: null });

test("scan: a closed item is not carried or suggested as open onto a later day", () => {
  const reader = fixedReader([entry("a", "Post abholen", "2026-11-12", { type: "dropped" })]);
  const slot = { horizon: "day" as const, date: TODAY };
  const planned = resolveSlots([{ line: line("l1", "Post abholen"), slot }], reader).get("l1")!;
  assert.equal(planned.status, "new");
  assert.equal(planned.movedFrom, undefined);
  assert.equal(planned.suggestion, undefined);
  assert.equal(planned.target ?? null, null);
});

test("scan: a page without the closed item leaves it alone, and a new open bullet for it follows the normal review", () => {
  const reader = fixedReader([entry("a", "Post abholen", TODAY, { type: "dropped" })]);
  const slot = { horizon: "day" as const, date: TODAY };
  const quiet = resolveSlots([{ line: line("l0", "Etwas anderes"), slot }], reader);
  assert.equal([...quiet.values()].some((item) => item.target?.id === "a"), false, "nothing touches the closed entry");
  const again = resolveSlots([{ line: line("l1", "Post abholen"), slot }], reader).get("l1")!;
  assert.equal(again.status, "edited", "an open bullet for it is a reviewed change, not a silent reopen");
  assert.equal(again.target?.id, "a");
});
