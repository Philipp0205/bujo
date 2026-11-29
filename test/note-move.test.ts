import assert from "node:assert/strict";
import test from "node:test";
import { demoSource } from "../src/caldav/source.ts";
import { api, signUp, withApp } from "./helpers.ts";

/** Signs up and starts a second notebook, so the first is old and the second active. */
async function twoNotebooks(app: { base: string }) {
  const { headers } = await signUp(app.base);
  const call = (method: string, url: string, body?: unknown) => api(app.base, method, url, { body, headers });
  const first = (await call("GET", "/api/notebooks")).json.notebooks[0];
  const second = (await call("POST", "/api/notebooks", { name: "Second", pageCount: 50 })).json.notebook;
  return { call, first, second };
}

const note = (extra: object = {}) => ({ date: "2026-11-18", type: "note", title: "Trip", body: "Plan", ...extra });

test("a new note goes to the notebook asked for, else to the active one", async () => {
  await withApp(demoSource(), async (app) => {
    const { call, first, second } = await twoNotebooks(app);
    const chosen = await call("POST", "/api/entries", note({ notebookId: first.id }));
    assert.equal(chosen.status, 201);
    assert.equal(chosen.json.entry.notebookId, first.id);
    const plain = await call("POST", "/api/entries", note({ title: "Beds" }));
    assert.equal(plain.json.entry.notebookId, second.id, "the default stays the active notebook");
    assert.deepEqual((await call("GET", `/api/notebooks/${first.id}`)).json.notes.map((n: any) => n.title), ["Trip"]);
    assert.deepEqual((await call("GET", `/api/notebooks/${second.id}`)).json.notes.map((n: any) => n.title), ["Beds"]);
  });
});

test("an unknown notebook is a 404, a bad id a 400, and a log entry has no notebook (400)", async () => {
  await withApp(demoSource(), async (app) => {
    const { call, first } = await twoNotebooks(app);
    assert.equal((await call("POST", "/api/entries", note({ notebookId: "nope" }))).status, 404);
    assert.equal((await call("POST", "/api/entries", note({ notebookId: 5 }))).status, 400);
    assert.equal((await call("POST", "/api/entries", { date: "2026-11-18", type: "task", title: "plain", notebookId: first.id })).status, 400);
    const task = (await call("POST", "/api/entries", { date: "2026-11-18", type: "task", title: "plain" })).json.entry;
    assert.equal(task.notebookId, null, "a log line has no notebook");
    assert.equal((await call("PATCH", `/api/entries/${task.id}`, { notebookId: first.id })).status, 400);
    const made = (await call("POST", "/api/entries", note())).json.entry;
    assert.equal((await call("PATCH", `/api/entries/${made.id}`, { notebookId: "nope" })).status, 404);
    assert.equal((await call("GET", "/api/entries?kind=notes")).json.entries[0].notebookId, made.notebookId, "a refused move changes nothing");
  });
});

test("a note moves to another notebook: it leaves the old one, shows in the new one, and a later edit keeps it there", async () => {
  await withApp(demoSource(), async (app) => {
    const { call, first, second } = await twoNotebooks(app);
    const made = (await call("POST", "/api/entries", note())).json.entry;
    assert.equal(made.notebookId, second.id);
    const moved = await call("PATCH", `/api/entries/${made.id}`, { notebookId: first.id });
    assert.equal(moved.status, 200);
    assert.equal(moved.json.entry.notebookId, first.id);
    assert.deepEqual((await call("GET", `/api/notebooks/${first.id}`)).json.notes.map((n: any) => n.title), ["Trip"]);
    assert.deepEqual((await call("GET", `/api/notebooks/${second.id}`)).json.notes, []);
    const edited = await call("PATCH", `/api/entries/${made.id}`, { title: "Trip 2" });
    assert.equal(edited.json.entry.notebookId, first.id, "an edit does not file it in the active notebook again");
  });
});

test("a collection is made in a chosen notebook and moves with its page photos", async () => {
  await withApp(demoSource(), async (app) => {
    const { call, first, second } = await twoNotebooks(app);
    const books = (await call("POST", "/api/collections", { name: "Books", paperPage: 12, notebookId: first.id })).json.collection;
    assert.equal(books.notebookId, first.id);
    const garden = (await call("POST", "/api/collections", { name: "Garden" })).json.collection;
    assert.equal(garden.notebookId, second.id, "the default stays the active notebook");
    const userId = (app.db.prepare("SELECT id FROM users").get() as { id: string }).id;
    app.db
      .prepare("INSERT INTO page_photos (id, user_id, notebook_id, number, kind, ref, page, collection_id, bytes, created_at) VALUES ('p1', ?, ?, 12, 'collection', ?, 1, ?, 3, 1)")
      .run(userId, first.id, books.id, books.id);

    const moved = await call("PATCH", `/api/collections/${books.id}`, { notebookId: second.id });
    assert.equal(moved.status, 200);
    assert.equal(moved.json.collection.notebookId, second.id);
    assert.equal(moved.json.collection.paperPage, 12);
    assert.equal((app.db.prepare("SELECT notebook_id AS n FROM page_photos WHERE id = 'p1'").get() as { n: string }).n, second.id, "the photo follows");
    assert.deepEqual((await call("GET", `/api/notebooks/${first.id}`)).json.collections, []);
    assert.deepEqual((await call("GET", `/api/notebooks/${second.id}`)).json.collections.map((c: any) => c.name).sort(), ["Books", "Garden"]);

    assert.equal((await call("PATCH", `/api/collections/${books.id}`, { notebookId: "nope" })).status, 404);
    assert.equal((await call("PATCH", `/api/collections/${books.id}`, { notebookId: 7 })).status, 400);
    assert.equal((await call("PATCH", "/api/collections/nope", { notebookId: first.id })).status, 404);
    assert.equal((await call("POST", "/api/collections", { name: "Other", notebookId: "nope" })).status, 404);
  });
});

test("a collection page number past the end of the new notebook is cleared on the move", async () => {
  await withApp(demoSource(), async (app) => {
    const { call, first, second } = await twoNotebooks(app);
    const books = (await call("POST", "/api/collections", { name: "Books", paperPage: 90, notebookId: first.id })).json.collection;
    const moved = await call("PATCH", `/api/collections/${books.id}`, { notebookId: second.id });
    assert.equal(moved.json.collection.paperPage, null, "the second notebook has 50 pages");
  });
});
