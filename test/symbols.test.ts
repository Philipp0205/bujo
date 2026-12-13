import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { loadSymbols } from "./symbols-load.ts";

const page = loadSymbols();
const symbols = page.BujoLog.symbols;
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));

test("symbols: the orders reproduce the writing and the scan review lists", () => {
  assert.deepEqual(plain(symbols.writable()), ["task", "agent", "note", "event", "done", "migrated", "scheduled"]);
  assert.deepEqual(plain(symbols.scanKinds()), ["task", "agent", "note", "event", "done", "migrated", "scheduled", "dropped"]);
  assert.deepEqual(plain(symbols.all().map((item) => item.kind)), plain(symbols.scanKinds()));
});

test("symbols: byKind gives the sprite and clipboard text, and null for an unknown kind", () => {
  assert.equal(symbols.byKind("migrated")?.sprite, "g-moved");
  assert.equal(symbols.byKind("scheduled")?.sprite, "g-sched");
  assert.equal(symbols.byKind("task")?.text, "\u2022");
  assert.equal(symbols.byKind("agent")?.text, undefined);
  assert.equal(symbols.byKind("nope"), null);
});

test("there are eight bullets, always", () => {
  assert.equal(symbols.all().length, 8);
});

test("bullet strokes equal the strokes drawn before the symbols moved into one list", () => {
  const before = JSON.parse(readFileSync(new URL("./fixtures/bullet-strokes.json", import.meta.url), "utf8")) as Record<string, Record<string, unknown>>;
  const model = page.BujoLog.ink.bulletModel;
  for (const kind of Object.keys(before)) {
    for (const seed of Object.keys(before[kind])) assert.deepEqual(plain(model.strokes(kind, seed)), before[kind][seed], `${kind} ${seed}`);
  }
  assert.equal(Object.keys(before).length, 8);
});
