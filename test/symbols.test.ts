import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { loadSymbols } from "./symbols-load.ts";

const page = loadSymbols();
const symbols = page.BujoLog.symbols;
const problems = (m: unknown) => plain(page.BujoPlugins.manifest.problems(m));
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const draw = () => [];

/** A manifest with one symbols item, the rest of it good. */
const manifest = (item: Record<string, unknown>) => ({
  id: "x.syms", name: "Syms", version: 1, description: "d", permissions: [],
  contributes: { symbols: [{ id: "x.s", kind: "task", order: 1, sprite: "g-task", writable: true, scan: true, draw, ...item }] },
});

test("symbols check: a good item passes, text is optional", () => {
  assert.deepEqual(problems(manifest({})), []);
  assert.deepEqual(problems(manifest({ text: "x" })), []);
});

test("symbols check: each required field is checked", () => {
  for (const bad of [{ kind: "" }, { kind: 3 }, { order: "1" }, { sprite: "" }, { writable: "yes" }, { scan: 1 }, { draw: "no" }, { text: 5 }]) {
    assert.equal(problems(manifest(bad)).length, 1, JSON.stringify(bad));
  }
});

test("symbols lookup: the orders reproduce the writing and the scan review lists", () => {
  assert.deepEqual(plain(symbols.writable()), ["task", "agent", "note", "event", "done", "migrated", "scheduled"]);
  assert.deepEqual(plain(symbols.scanKinds()), ["task", "agent", "note", "event", "done", "migrated", "scheduled", "dropped"]);
  assert.deepEqual(plain(symbols.all().map((item) => item.kind)), plain(symbols.scanKinds()));
});

test("symbols lookup: byKind gives the sprite and clipboard text, and null for an unknown kind", () => {
  assert.equal(symbols.byKind("migrated")?.sprite, "g-moved");
  assert.equal(symbols.byKind("scheduled")?.sprite, "g-sched");
  assert.equal(symbols.byKind("task")?.text, "\u2022");
  assert.equal(symbols.byKind("agent")?.text, undefined);
  assert.equal(symbols.byKind("nope"), null);
});

test("bujo.bullets is a core plugin: it cannot be switched off", () => {
  assert.throws(() => page.BujoPlugins.registry.setEnabled("bujo.bullets", false), /cannot be switched off/);
  assert.equal(symbols.all().length, 8);
});

test("bullet strokes equal the strokes drawn before the symbols moved into the plugin", () => {
  const before = JSON.parse(readFileSync(new URL("./fixtures/bullet-strokes.json", import.meta.url), "utf8")) as Record<string, Record<string, unknown>>;
  const model = page.BujoLog.ink.bulletModel;
  for (const kind of Object.keys(before)) {
    for (const seed of Object.keys(before[kind])) assert.deepEqual(plain(model.strokes(kind, seed)), before[kind][seed], `${kind} ${seed}`);
  }
  assert.equal(Object.keys(before).length, 8);
});
