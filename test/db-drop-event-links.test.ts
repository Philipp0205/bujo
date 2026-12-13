import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { openDb, type Db } from "../src/db.ts";

const COLUMNS = "id, user_id, date, type, title, position, sync, sync_error, remote_href, remote_uid, remote_etag, created_at, updated_at";
const VTODO = "https://cloud.example/remote.php/dav/calendars/u/bujo-test/a.ics";
const VEVENT_HREF = "https://cloud.example/remote.php/dav/calendars/u/bujo-test-cal/e.ics";

const everything = (db: Db) => ({
  entries: db.prepare(`SELECT ${COLUMNS} FROM entries ORDER BY id`).all(),
  users: db.prepare("SELECT * FROM users ORDER BY id").all(),
  collections: db.prepare("SELECT * FROM collections ORDER BY id").all(),
  traces: db.prepare("SELECT * FROM entry_traces ORDER BY id").all(),
});
const stable = (db: Db) => db.prepare("SELECT id, user_id, date, type, title, position, created_at, updated_at FROM entries ORDER BY id").all();
const row = (db: Db, id: string) => ({ ...(db.prepare(`SELECT sync, sync_error, remote_href, remote_uid, remote_etag FROM entries WHERE id = ?`).get(id) as object) });

/** Inserts an entry with a sync state and an optional remote link. */
function insert(db: Db, id: string, type: string, sync: string, error: string | null, href: string | null): void {
  db.prepare(`INSERT INTO entries (${COLUMNS}) VALUES (?, 'u1', '2026-12-13', ?, ?, 0, ?, ?, ?, ?, ?, 1, 1)`).run(
    id, type, `title ${id}`, sync, error, href, href ? `uid-${id}` : null, href ? `"etag-${id}"` : null,
  );
}

test("opening a database clears event links and sync state, leaves task links alone, and is safe twice", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bujo-events-"));
  const file = path.join(dir, "old.db");
  try {
    const first = openDb(file);
    first.prepare("INSERT INTO users (id, name, recovery_hash, created_at) VALUES ('u1', 'P', 'h', 1)").run();
    first.close();
    const raw = openDb(file);
    insert(raw, "a-task", "task", "synced", null, VTODO);
    insert(raw, "b-event", "event", "synced", null, VEVENT_HREF);
    insert(raw, "c-was-event", "task", "synced", null, VEVENT_HREF);
    insert(raw, "d-pending", "event", "pending", null, null);
    insert(raw, "e-failed", "event", "error", "Nextcloud did not answer.", null);
    insert(raw, "f-note", "note", "local", null, null);
    insert(raw, "g-task-error", "task", "error", "Nextcloud did not answer.", VTODO);
    raw.prepare("INSERT INTO collections (id, user_id, name, created_at) VALUES ('c1', 'u1', 'Buecher', 1)").run();
    raw.prepare("INSERT INTO entry_traces (id, user_id, entry_id, date, horizon, kind, title, created_at) VALUES ('t1', 'u1', 'a-task', '2026-12-12', 'day', 'migrated', 'alt', 1)").run();
    const stableBefore = stable(raw);
    raw.close();

    const db = openDb(file);
    const after = everything(db);
    assert.deepEqual(stable(db), stableBefore, "only the sync columns of event links change");
    for (const id of ["b-event", "c-was-event"]) {
      assert.deepEqual(row(db, id), { sync: "local", sync_error: null, remote_href: null, remote_uid: null, remote_etag: null }, id);
    }
    for (const id of ["d-pending", "e-failed"]) assert.deepEqual(row(db, id), { sync: "local", sync_error: null, remote_href: null, remote_uid: null, remote_etag: null }, id);
    assert.deepEqual(row(db, "a-task"), { sync: "synced", sync_error: null, remote_href: VTODO, remote_uid: "uid-a-task", remote_etag: '"etag-a-task"' });
    assert.deepEqual(row(db, "g-task-error"), { sync: "error", sync_error: "Nextcloud did not answer.", remote_href: VTODO, remote_uid: "uid-g-task-error", remote_etag: '"etag-g-task-error"' });
    assert.deepEqual(row(db, "f-note"), { sync: "local", sync_error: null, remote_href: null, remote_uid: null, remote_etag: null });
    assert.equal(after.entries.length, 7);
    assert.equal(after.collections.length, 1);
    assert.equal(after.traces.length, 1);
    assert.equal(after.users.length, 1);
    db.close();

    const again = openDb(file);
    assert.deepEqual(everything(again), after, "a second open changes nothing");
    again.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("rows other than the event links survive a migration byte for byte", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bujo-events-"));
  const file = path.join(dir, "old.db");
  try {
    const raw = openDb(file);
    raw.prepare("INSERT INTO users (id, name, recovery_hash, created_at) VALUES ('u1', 'P', 'h', 1)").run();
    insert(raw, "a-task", "task", "synced", null, VTODO);
    insert(raw, "f-note", "note", "local", null, null);
    const before = raw.prepare("SELECT * FROM entries ORDER BY id").all();
    raw.close();
    const db = openDb(file);
    assert.deepEqual(db.prepare("SELECT * FROM entries ORDER BY id").all(), before);
    db.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
