import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import type { Db } from "../src/db.ts";
import { loadExport } from "./export-reader.ts";
import { api, signUp, withApp, type Signed } from "./helpers.ts";

// Tiny made-up JPEG bytes. Never a real page photo.
const PAGE_JPEG = Buffer.from("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=", "base64");
const NOTE_JPEG = Buffer.concat([PAGE_JPEG, Buffer.from("note")]);
const OTHER_JPEG = Buffer.concat([PAGE_JPEG, Buffer.from("other")]);

function tempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "bujo-export-"));
}

function userIdOf(db: Db): string {
  return (db.prepare("SELECT id FROM users").get() as { id: string }).id;
}

/** Synthetic data for one user: a notebook, entries of every kind, a trace, a collection, paper pages, photos and index lines. */
function seed(db: Db, dir: string, userId: string, tag: string): void {
  const run = (sql: string, ...values: Array<string | number | null | Buffer>) => db.prepare(sql).run(...values);
  run("INSERT INTO notebooks (id, user_id, name, page_count, started_on, ended_on, created_at) VALUES (?, ?, ?, 96, '2026-01-01', NULL, 5)", `nb-${tag}`, userId, `Book ${tag}`);
  run("INSERT INTO collections (id, user_id, name, created_at, paper_page, notebook_id) VALUES (?, ?, ?, 6, 40, ?)", `col-${tag}`, userId, `Reading ${tag}`, `nb-${tag}`);
  run("INSERT INTO collection_pages (collection_id, page, number) VALUES (?, 2, 41)", `col-${tag}`);
  run(
    "INSERT INTO entries (id, user_id, date, time, type, title, position, created_at, updated_at, body, indent, important, agent, horizon, paper_page, collection_id, notebook_id, note_kind, section, sync, remote_href, remote_uid, remote_etag, sync_error, scan_key, origin) " +
      "VALUES (?, ?, '2026-11-20', '09:30', 'task', ?, 1, 7, 8, 'body text', 1, 1, 0, 'day', 3, ?, ?, NULL, NULL, 'error', 'HREF-SECRET', 'UID-SECRET', 'ETAG-SECRET', 'ERR-SECRET', 'SCANKEY-SECRET', 'scan')",
    `e1-${tag}`, userId, `Call ${tag}`, `col-${tag}`, `nb-${tag}`,
  );
  run("INSERT INTO entries (id, user_id, date, type, title, position, created_at, updated_at, body, notebook_id, note_kind) VALUES (?, ?, '2026-11-21', 'note', ?, 2, 9, 9, 'free note body', ?, 'list')", `e2-${tag}`, userId, `Note ${tag}`, `nb-${tag}`);
  run("INSERT INTO entry_tags (entry_id, position, tag) VALUES (?, 0, 'work')", `e1-${tag}`);
  run("INSERT INTO entry_photos (entry_id, content_type, image, created_at) VALUES (?, 'image/jpeg', ?, 10)", `e2-${tag}`, tag === "a" ? NOTE_JPEG : OTHER_JPEG);
  run("INSERT INTO entry_traces (id, user_id, entry_id, date, horizon, kind, title, created_at) VALUES (?, ?, ?, '2026-11-19', 'day', 'migrated', 'Call back', 11)", `t1-${tag}`, userId, `e1-${tag}`);
  run("INSERT INTO paper_pages (user_id, kind, ref, page, number, notebook_id) VALUES (?, 'day', '2026-11-20', 1, 3, ?)", userId, `nb-${tag}`);
  run("INSERT INTO page_photos (id, user_id, notebook_id, number, kind, ref, page, collection_id, bytes, created_at) VALUES (?, ?, ?, 3, 'day', '2026-11-20', 1, NULL, ?, 12)", `ph-${tag}`, userId, `nb-${tag}`, PAGE_JPEG.length);
  fs.writeFileSync(path.join(dir, `ph-${tag}.jpg`), tag === "a" ? PAGE_JPEG : OTHER_JPEG);
  run("INSERT INTO index_entries (id, user_id, notebook_id, topic, pages, position, source) VALUES (?, ?, ?, 'Taxes', '3, 40', 1, 'typed')", `ix-${tag}`, userId, `nb-${tag}`);
}

/** A second account with its own data, to show that the export holds nothing of it. */
function addOtherUser(db: Db, dir: string): void {
  db.exec("DROP TRIGGER users_single_user");
  db.prepare("INSERT INTO users (id, name, email, recovery_hash, created_at) VALUES ('user-2', 'Other', 'other@example.com', 'OTHER-RECOVERY-HASH', 1)").run();
  seed(db, dir, "user-2", "b");
}

async function download(base: string, signed: Signed, query = ""): Promise<{ response: Response; bytes: Uint8Array }> {
  const response = await fetch(`${base}/api/export${query}`, { headers: signed.headers });
  return { response, bytes: new Uint8Array(await response.arrayBuffer()) };
}

test("a request without a session is refused and no other method is allowed", async () => {
  await withApp(async ({ base }) => {
    const signed = await signUp(base);
    assert.equal((await fetch(`${base}/api/export`)).status, 401);
    assert.equal((await fetch(`${base}/api/export`, { method: "POST", headers: signed.headers })).status, 405);
    assert.equal((await fetch(`${base}/api/export`, { method: "DELETE", headers: signed.headers })).status, 405);
  });
});

test("a signed-in request gets the zip with the right headers and a Berlin dated file name", async () => {
  await withApp(
    async ({ base }) => {
      const signed = await signUp(base);
      const { response, bytes } = await download(base, signed);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("content-type"), "application/zip");
      // 23:30 UTC on 31 Dec 2026 is already 1 Jan 2027 in Berlin.
      assert.equal(response.headers.get("content-disposition"), 'attachment; filename="bujo-export-2027-01-01.zip"');
      assert.equal(bytes[0], 0x50);
      assert.equal(bytes[1], 0x4b);
    },
    { now: () => Date.UTC(2026, 11, 31, 23, 30) },
  );
});

test("the export holds the documented lists with the account's rows and photos named as documented", async () => {
  const dir = tempDir();
  try {
    await withApp(async ({ base, db }) => {
      const signed = await signUp(base);
      seed(db, dir, userIdOf(db), "a");
      const { data, archive } = await loadExport((await download(base, signed)).bytes);
      assert.equal(data.format, "bujo-export");
      assert.equal(data.version, 1);
      assert.match(data.exportedAt, /^\d{4}-\d\d-\d\dT/);
      const notebooks = data.notebooks.filter((row) => row.id === "nb-a");
      assert.deepEqual(notebooks, [{ id: "nb-a", name: "Book a", pageCount: 96, startedOn: "2026-01-01", endedOn: null, createdAt: 5 }]);
      const e1 = data.entries.find((row) => row.id === "e1-a")!;
      assert.deepEqual(e1, {
        id: "e1-a", date: "2026-11-20", time: "09:30", type: "task", title: "Call a", tag: null, position: 1, body: "body text", indent: 1, important: 1, agent: 0,
        horizon: "day", paperPage: 3, collectionId: "col-a", notebookId: "nb-a", noteKind: null, section: null, createdAt: 7, updatedAt: 8,
      });
      assert.equal(data.entries.find((row) => row.id === "e2-a")!.noteKind, "list");
      assert.deepEqual(data.entryTags, [{ entryId: "e1-a", position: 0, tag: "work" }]);
      assert.deepEqual(data.entryTraces, [{ id: "t1-a", entryId: "e1-a", date: "2026-11-19", horizon: "day", kind: "migrated", title: "Call back" }]);
      assert.deepEqual(data.collections, [{ id: "col-a", name: "Reading a", paperPage: 40, notebookId: "nb-a" }]);
      assert.deepEqual(data.collectionPages, [{ collectionId: "col-a", page: 2, number: 41 }]);
      assert.deepEqual(data.paperPages, [{ kind: "day", ref: "2026-11-20", page: 1, number: 3, notebookId: "nb-a" }]);
      assert.deepEqual(data.pagePhotos, [{ id: "ph-a", notebookId: "nb-a", number: 3, kind: "day", ref: "2026-11-20", page: 1, collectionId: null, bytes: PAGE_JPEG.length, createdAt: 12 }]);
      assert.deepEqual(data.indexEntries, [{ id: "ix-a", notebookId: "nb-a", topic: "Taxes", pages: "3, 40", position: 1, source: "typed" }]);
      assert.deepEqual(data.capture, []);
      assert.deepEqual(data.migrationPlans, []);
      assert.deepEqual(archive.names.sort(), ["bujo-export.json", "photos/note-e2-a.jpg", "photos/ph-a.jpg"]);
      assert.deepEqual(Buffer.from(await archive.read("photos/ph-a.jpg")), PAGE_JPEG);
      assert.deepEqual(Buffer.from(await archive.read("photos/note-e2-a.jpg")), NOTE_JPEG);
    }, { photoDir: dir });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("another account's data is not included", async () => {
  const dir = tempDir();
  try {
    await withApp(async ({ base, db }) => {
      const signed = await signUp(base);
      seed(db, dir, userIdOf(db), "a");
      addOtherUser(db, dir);
      const { data, archive } = await loadExport((await download(base, signed)).bytes);
      const text = JSON.stringify(data);
      assert.ok(!/-b"|Book b|Reading b|Note b|other@example/.test(text), text);
      assert.deepEqual(archive.names.sort(), ["bujo-export.json", "photos/note-e2-a.jpg", "photos/ph-a.jpg"]);
      assert.equal(data.entries.length, 2);
    }, { photoDir: dir });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("accounts, sessions, login links, secrets and sync fields are not in the json or the zip", async () => {
  const dir = tempDir();
  try {
    await withApp(async ({ base, db }) => {
      const signed = await signUp(base);
      seed(db, dir, userIdOf(db), "a");
      db.prepare("INSERT INTO auth_links (token_hash, user_id, kind, email, expires_at) VALUES ('LINK-HASH-SECRET', ?, 'verify', 'philipp@example.com', 9999999999999)").run(userIdOf(db));
      const { bytes } = await download(base, signed);
      const { data, archive } = await loadExport(bytes);
      const text = new TextDecoder().decode(await archive.read("bujo-export.json"));
      const secrets = [
        signed.recoveryCode, signed.cookie.split("=")[1]!, "philipp@example.com", "Philipp", userIdOf(db), "LINK-HASH-SECRET",
        "HREF-SECRET", "UID-SECRET", "ETAG-SECRET", "ERR-SECRET", "SCANKEY-SECRET",
        (db.prepare("SELECT recovery_hash AS h FROM users").get() as { h: string }).h,
        (db.prepare("SELECT token_hash AS h FROM sessions").get() as { h: string }).h,
      ];
      for (const secret of secrets) {
        assert.ok(!text.includes(secret), `the json holds ${secret}`);
        assert.ok(!Buffer.from(bytes).includes(secret), `the zip holds ${secret}`);
      }
      const lists = Object.keys(data).filter((key) => Array.isArray(data[key]));
      assert.deepEqual(lists.sort(), ["capture", "collectionPages", "collections", "entries", "entryTags", "entryTraces", "indexEntries", "migrationPlans", "notebooks", "pagePhotos", "paperPages"]);
      for (const key of ["users", "sessions", "authLinks", "accounts", "migrations"]) assert.equal(key in data, false);
      assert.ok(!/"(userId|user_id|email|recoveryHash|tokenHash|sync|remoteHref|remoteUid|remoteEtag|syncError|scanKey|origin)"/.test(text));
    }, { photoDir: dir });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a photo whose file is gone is left out and the export still works", async () => {
  const dir = tempDir();
  try {
    await withApp(async ({ base, db }) => {
      const signed = await signUp(base);
      seed(db, dir, userIdOf(db), "a");
      fs.rmSync(path.join(dir, "ph-a.jpg"));
      const { data, archive } = await loadExport((await download(base, signed)).bytes);
      assert.equal(data.pagePhotos.length, 1);
      assert.equal(archive.has("photos/ph-a.jpg"), false);
    }, { photoDir: dir });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("an empty account exports empty lists and a valid zip, also without a photo folder", async () => {
  await withApp(async ({ base }) => {
    const signed = await signUp(base);
    const { data, archive } = await loadExport((await download(base, signed)).bytes);
    assert.deepEqual(archive.names, ["bujo-export.json"]);
    assert.deepEqual(data.entries, []);
  });
});

/** The plans the phone sends: rows of the documented migrationPlans list. */
const plansQuery = (plans: unknown): string => `?plans=${encodeURIComponent(JSON.stringify(plans))}`;

test("migration plans sent by the phone are in migrationPlans, only for the account's own entries", async () => {
  const dir = tempDir();
  try {
    await withApp(async ({ base, db }) => {
      const signed = await signUp(base);
      seed(db, dir, userIdOf(db), "a");
      addOtherUser(db, dir);
      const plans = [
        { entryId: "e1-a", kind: "day", date: "2026-11-21" },
        { entryId: "e2-a", kind: "month", month: "2026-12", log: "monthly" },
        { entryId: "e1-a", kind: "collection", collectionId: "col-a" },
        { entryId: "e1-b", kind: "day", date: "2026-11-21" },
        { entryId: "e1-a", kind: "day", date: "not a date", secret: "SHOULD-NOT-PASS" },
      ];
      const { response, bytes } = await download(base, signed, plansQuery(plans));
      assert.equal(response.status, 200);
      const { data } = await loadExport(bytes);
      assert.deepEqual(data.migrationPlans, [
        { entryId: "e1-a", kind: "day", date: "2026-11-21" },
        { entryId: "e2-a", kind: "month", month: "2026-12", log: "monthly" },
        { entryId: "e1-a", kind: "collection", collectionId: "col-a" },
      ]);
    }, { photoDir: dir });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a plans value that is not a list is a 400", async () => {
  await withApp(async ({ base }) => {
    const signed = await signUp(base);
    assert.equal((await api(base, "GET", "/api/export?plans=%7Bnope", { headers: signed.headers })).status, 400);
    assert.equal((await api(base, "GET", `/api/export${plansQuery({ a: 1 })}`, { headers: signed.headers })).status, 400);
  });
});
