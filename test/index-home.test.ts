import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import type { Db } from "../src/db.ts";
import { api, signUp, withApp } from "./helpers.ts";

// A tiny made-up JPEG: the server checks the type, the size and the first bytes only. Never a real page photo.
const JPEG = Buffer.from(
  "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=",
  "base64",
);
const TODAY = "2026-12-23";

type Signed = Awaited<ReturnType<typeof signUp>>;

const home = (base: string, signed: Signed, today: string = TODAY) => api(base, "GET", `/api/index/home?today=${today}`, { headers: signed.headers });

/** Stores a notebook page number for the user's active notebook, as a confirmed scan would. */
async function number(base: string, signed: Signed, db: Db, kind: string, ref: string, page: number, value: number): Promise<void> {
  const notebook = (await api(base, "GET", "/api/notebooks", { headers: signed.headers })).json.notebooks[0].id;
  const user = (db.prepare("SELECT id FROM users").get() as { id: string }).id;
  db.prepare("INSERT INTO paper_pages (user_id, kind, ref, page, number, notebook_id) VALUES (?, ?, ?, ?, ?, ?)").run(user, kind, ref, page, value, notebook);
}

async function add(base: string, signed: Signed, body: Record<string, unknown>): Promise<void> {
  assert.equal((await api(base, "POST", "/api/entries", { body: { type: "task", ...body }, headers: signed.headers })).status, 201);
}

test("GET /api/index/home needs a session, a good day, and only answers GET", async () => {
  await withApp(async ({ base }) => {
    assert.equal((await api(base, "GET", `/api/index/home?today=${TODAY}`)).status, 401);
    const signed = await signUp(base);
    assert.equal((await home(base, signed, "soon")).status, 400);
    assert.equal((await api(base, "GET", "/api/index/home", { headers: signed.headers })).status, 400);
    assert.equal((await api(base, "POST", `/api/index/home?today=${TODAY}`, { headers: signed.headers, body: {} })).status, 405);
  });
});

test("the home lists the future log, months, days and collections with page numbers, open counts and the newest photo", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bujo-index-home-"));
  try {
    await withApp(async ({ base, db }) => {
      const signed = await signUp(base);
      await number(base, signed, db, "future", "2026-12", 1, 2);
      await number(base, signed, db, "future", "2027-06", 1, 3);
      await number(base, signed, db, "month", "2026-12", 1, 4);
      await number(base, signed, db, "month", "2026-12", 2, 5);
      await number(base, signed, db, "month", "2027-01", 1, 6);
      await number(base, signed, db, "day", "2026-12-21", 1, 18);
      await number(base, signed, db, "day", "2026-12-22", 1, 19);
      await number(base, signed, db, "day", TODAY, 1, 20);
      await add(base, signed, { date: "2026-12-21", title: "Open task" });
      await add(base, signed, { date: "2026-12-22", title: "Closed", type: "done" });
      await add(base, signed, { date: "2026-12-24", title: "Tomorrow" });
      await add(base, signed, { date: "2026-12-24", title: "Tomorrow too" });
      const books = (await api(base, "POST", "/api/collections", { body: { name: "Books to read", paperPage: 40 }, headers: signed.headers })).json.collection;
      await api(base, "POST", "/api/collections", { body: { name: "Gift ideas" }, headers: signed.headers });
      const photo = await fetch(`${base}/api/page-photos?kind=day&ref=2026-12-22&page=1`, { method: "POST", headers: { "content-type": "image/jpeg", ...signed.headers }, body: new Uint8Array(JPEG) });
      const photoId = (await photo.json()).id;

      const { status, json } = await home(base, signed);
      assert.equal(status, 200);
      assert.equal(json.notebook.name, "Notebook 1");
      assert.deepEqual(json.future, { kind: "future", ref: "future", numbers: [2, 3], photo: null });
      assert.deepEqual(json.months, [
        { kind: "month", ref: "2026-12", numbers: [4, 5], photo: null },
        { kind: "month", ref: "2027-01", numbers: [6], photo: null },
      ]);
      assert.deepEqual(json.days, [
        { kind: "day", ref: "2026-12-21", numbers: [18], open: 1, photo: null },
        { kind: "day", ref: "2026-12-22", numbers: [19], open: 0, photo: photoId },
        { kind: "day", ref: TODAY, numbers: [20], open: 0, photo: null },
        { kind: "day", ref: "2026-12-24", numbers: [], open: 2, photo: null },
      ]);
      assert.deepEqual(json.collections, [
        { kind: "collection", ref: books.id, label: "Books to read", numbers: [40], photo: null },
        { kind: "collection", ref: json.collections[1].ref, label: "Gift ideas", numbers: [], photo: null },
      ]);
    }, { photoDir: dir });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a fresh notebook lists the future log, this month and today, and leaves out another notebook's pages", async () => {
  await withApp(async ({ base, db }) => {
    const signed = await signUp(base);
    const empty = (await home(base, signed)).json;
    assert.deepEqual(empty.future, { kind: "future", ref: "future", numbers: [], photo: null });
    assert.deepEqual(empty.months, [{ kind: "month", ref: "2026-12", numbers: [], photo: null }]);
    assert.deepEqual(empty.days, [{ kind: "day", ref: TODAY, numbers: [], open: 0, photo: null }]);
    assert.deepEqual(empty.collections, []);

    await number(base, signed, db, "day", "2026-12-01", 7, 7);
    assert.deepEqual((await home(base, signed)).json.days.map((day: { ref: string }) => day.ref), ["2026-12-01", TODAY]);
    const started = await api(base, "POST", "/api/notebooks", { body: { name: "Second", pageCount: 100 }, headers: signed.headers });
    assert.equal(started.status, 201);
    const next = (await home(base, signed)).json;
    assert.equal(next.notebook.name, "Second");
    assert.deepEqual(next.days.map((day: { ref: string }) => day.ref), [TODAY]);
  });
});
