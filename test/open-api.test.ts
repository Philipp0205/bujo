import assert from "node:assert/strict";
import test from "node:test";
import { demoSource } from "../src/caldav/source.ts";
import { api, signUp, withApp } from "./helpers.ts";

type Signed = Awaited<ReturnType<typeof signUp>>;

async function add(base: string, signed: Signed, body: Record<string, unknown>): Promise<{ id: string }> {
  const made = await api(base, "POST", "/api/entries", { body: { type: "task", ...body }, headers: signed.headers });
  assert.equal(made.status, 201);
  return made.json.entry;
}

async function open(base: string, signed: Signed, today = "2026-11-20") {
  const result = await api(base, "GET", `/api/open?today=${today}`, { headers: signed.headers });
  assert.equal(result.status, 200);
  return result.json.entries as Array<{ id: string; title: string; onPaper: boolean; date: string }>;
}

test("GET /api/open needs a session, a valid day and GET", async () => {
  await withApp(demoSource(), async ({ base }) => {
    assert.equal((await api(base, "GET", "/api/open?today=2026-11-20")).status, 401);
    const signed = await signUp(base);
    assert.equal((await api(base, "GET", "/api/open", { headers: signed.headers })).status, 400);
    assert.equal((await api(base, "GET", "/api/open?today=soon", { headers: signed.headers })).status, 400);
    assert.equal((await api(base, "POST", "/api/open?today=2026-11-20", { headers: signed.headers, body: {} })).status, 405);
  });
});

test("open lists open tasks of any age up to today, oldest first, and nothing resolved or later", async () => {
  await withApp(demoSource(), async ({ base }) => {
    const signed = await signUp(base);
    await add(base, signed, { date: "2026-09-01", title: "very old" });
    await add(base, signed, { date: "2026-11-19", title: "yesterday" });
    await add(base, signed, { date: "2026-11-20", title: "today" });
    await add(base, signed, { date: "2026-11-21", title: "tomorrow" });
    await add(base, signed, { date: "2026-11-19", title: "finished", type: "done" });
    await add(base, signed, { date: "2026-11-19", title: "a note", type: "note" });
    assert.deepEqual((await open(base, signed)).map((entry) => entry.title), ["very old", "yesterday", "today"]);
  });
});

test("open includes inbox items (not on paper) and tells them apart by onPaper", async () => {
  await withApp(demoSource(), async ({ base }) => {
    const signed = await signUp(base);
    const kept = await add(base, signed, { date: "2026-11-20", title: "typed on the phone" });
    const entries = await open(base, signed);
    assert.deepEqual(entries.map((entry) => entry.title), ["typed on the phone"]);
    assert.equal(entries[0].onPaper, false);
    await api(base, "POST", `/api/entries/${kept.id}/written`, { headers: signed.headers });
    const after = await open(base, signed);
    assert.equal(after[0].onPaper, true, "a written task is still open, now on paper");
  });
});

test("open leaves out free notes and collection entries", async () => {
  await withApp(demoSource(), async ({ base }) => {
    const signed = await signUp(base);
    await add(base, signed, { date: "2026-11-20", title: "free note", type: "note", body: "text" });
    const made = await api(base, "POST", "/api/collections", { body: { name: "Books" }, headers: signed.headers });
    await add(base, signed, { date: "2026-11-20", title: "Dune", collectionId: made.json.collection.id });
    assert.deepEqual(await open(base, signed), []);
  });
});
