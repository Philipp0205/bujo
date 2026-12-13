import assert from "node:assert/strict";
import test from "node:test";
import { parsePage, symbolTypes } from "../src/log/scan/parse.ts";
import { PAGE_KINDS } from "../src/log/scan/types.ts";
import { ENTRY_TYPES } from "../src/log/types.ts";
import { syncKind } from "../src/sync/mapping.ts";

test("every page kind has its own parser", () => {
  for (const kind of PAGE_KINDS) assert.equal(parsePage([], "2026-01-05", kind, "2026-01").kind, kind);
});

test("the symbol table maps every OCR bullet to its entry type", () => {
  assert.deepEqual(symbolTypes(), { "•": "task", "^": "task", "–": "note", "○": "event", x: "done", ">": "migrated", "<": "scheduled", "~": "dropped", none: "note" });
});

test("syncKind of every entry type", () => {
  const want = { task: "todo", done: "todo", migrated: "todo", scheduled: "todo", dropped: "todo", event: "event", note: null };
  for (const type of ENTRY_TYPES) assert.equal(syncKind(type), want[type], type);
});
