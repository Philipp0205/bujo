import assert from "node:assert/strict";
import test from "node:test";
import { symbolTypes } from "../src/log/scan/parse.ts";
import { PAGE_KINDS } from "../src/log/scan/types.ts";
import { ENTRY_TYPES } from "../src/log/types.ts";
import { firstParty } from "../src/plugins/first-party/index.ts";
import { buildRegistry, type ServerPlugin } from "../src/plugins/registry.ts";
import { serverRegistry } from "../src/plugins/server.ts";
import { syncKind } from "../src/sync/mapping.ts";

const plugin = (id: string, contributes: ServerPlugin["contributes"] = {}): ServerPlugin => ({ id, name: id, core: true, contributes });
const parser = { kind: "daily" as const, parse: () => ({ kind: "daily" as const, pageDate: null, month: null, lines: [] }) };

test("the registered scan parser kinds equal PAGE_KINDS", () => {
  assert.deepEqual([...serverRegistry().parserKinds()].sort(), [...PAGE_KINDS].sort());
});

test("the first-party list has unique core ids", () => {
  assert.deepEqual(firstParty.map((p) => p.id), ["bujo.daily-log", "bujo.bullets", "bujo.horizon", "bujo.calendar"]);
  assert.ok(firstParty.every((p) => p.core));
});

test("SYMBOL_TYPES built from the registry equals the old table", () => {
  assert.deepEqual(symbolTypes(), { "•": "task", "^": "task", "–": "note", "○": "event", x: "done", ">": "migrated", "<": "scheduled", "~": "dropped", none: "note" });
});

test("syncKind of every entry type equals the old mapping", () => {
  const want = { task: "todo", done: "todo", migrated: "todo", scheduled: "todo", dropped: "todo", event: "event", note: null };
  for (const type of ENTRY_TYPES) assert.equal(syncKind(type), want[type], type);
});

test("duplicate ids, kinds, symbols and sync kinds throw", () => {
  assert.throws(() => buildRegistry([plugin("a"), plugin("a")]), /duplicate server plugin id/);
  assert.throws(() => buildRegistry([plugin("a", { scanParsers: [parser] }), plugin("b", { scanParsers: [parser] })]), /duplicate scan parser daily/);
  assert.throws(() => buildRegistry([plugin("a", { symbols: [{ symbol: "x", type: "done" }] }), plugin("b", { symbols: [{ symbol: "x", type: "task" }] })]), /duplicate symbol x/);
  assert.throws(() => buildRegistry([plugin("a", { syncKinds: [{ type: "task", kind: "todo" }] }), plugin("b", { syncKinds: [{ type: "task", kind: "todo" }] })]), /duplicate sync kind task/);
});

test("bad shapes throw", () => {
  assert.throws(() => buildRegistry([plugin("")]), /needs an id/);
  assert.throws(() => buildRegistry([{ ...plugin("a"), core: false as unknown as true }]), /must be core/);
  assert.throws(() => buildRegistry([plugin("a", { scanParsers: [{ kind: "nope" as "daily", parse: parser.parse }] })]), /scan parser of the wrong shape/);
  assert.throws(() => buildRegistry([plugin("a", { symbols: [{ symbol: "?" as "x", type: "done" }] })]), /symbol of the wrong shape/);
  assert.throws(() => buildRegistry([plugin("a", { syncKinds: [{ type: "task", kind: "nope" as "todo" }] })]), /sync kind of the wrong shape/);
});
