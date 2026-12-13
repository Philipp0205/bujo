import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { openDb, type Db } from "../src/db.ts";

const counts = (db: Db) => ["users", "sessions", "entries"].map((t) => Number((db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n));
const leftovers = (db: Db) =>
  (db.prepare("SELECT name FROM sqlite_master WHERE name LIKE '%agent_tokens%'").all() as Array<{ name: string }>).map((row) => row.name);

test("opening a database drops agent_tokens and its index, keeps every other row, and is safe twice", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bujo-drop-"));
  const file = path.join(dir, "old.db");
  try {
    const first = openDb(file);
    first.prepare("INSERT INTO users (id, name, recovery_hash, created_at) VALUES ('u1', 'P', 'h', 1)").run();
    first.prepare("INSERT INTO sessions (id, user_id, token_hash, created_at) VALUES ('s1', 'u1', 't', 1)").run();
    first.prepare("INSERT INTO entries (id, user_id, date, type, title, position, created_at, updated_at) VALUES ('e1', 'u1', '2026-12-13', 'task', 'x', 0, 1, 1)").run();
    first.close();
    // A database from before the cut: the table, its index and a token row.
    const old = new DatabaseSync(file);
    old.exec("CREATE TABLE agent_tokens (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, token_prefix TEXT NOT NULL, scope TEXT NOT NULL, created_at INTEGER NOT NULL, last_used_at INTEGER, revoked_at INTEGER)");
    old.exec("CREATE INDEX idx_agent_tokens_user ON agent_tokens(user_id)");
    old.exec("INSERT INTO agent_tokens VALUES ('t1', 'u1', 'n', 'h', 'p', 'read', 1, NULL, NULL)");
    old.close();
    for (let open = 0; open < 2; open++) {
      const db = openDb(file);
      assert.deepEqual(leftovers(db), []);
      assert.deepEqual(counts(db), [1, 1, 1]);
      db.close();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a fresh database has no agent_tokens table", () => {
  const db = openDb(":memory:");
  assert.deepEqual(leftovers(db), []);
  db.close();
});
