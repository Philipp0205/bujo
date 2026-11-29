import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

type Ctx = { line: unknown; pool: () => unknown[]; today: string };
type Item = { id: string; kind: string; options: (token: unknown, ctx: Ctx) => unknown[] };
type Providers = { options(token: { kind: string; query: string }, line: unknown, pool: () => unknown[], today: string): unknown[] };

/** The real dispatcher over a fake registry holding these items (the enabled ones, in registration order). */
function load(items: Item[]): Providers {
  const registry = { contributions: (kind: string) => (kind === "suggestions" ? items.map((item) => ({ ...item })) : []) };
  const window: { BujoPlugins: { registry: typeof registry }; BujoLog?: { suggest: { providers: Providers } } } = { BujoPlugins: { registry } };
  const context = vm.createContext({ window, console: { error: () => undefined } });
  vm.runInContext(readFileSync(new URL("../public/js/log/suggest/providers.js", import.meta.url), "utf8"), context);
  const providers = window.BujoLog!.suggest.providers;
  return { options: (...args) => JSON.parse(JSON.stringify(providers.options(...args))) };
}

const tag = { kind: "tag", query: "ha" };
const date = { kind: "date", query: "mo" };
const never = () => { throw new Error("pool must not be read"); };

test("providers: only the items of the token's kind answer, joined in registration order", () => {
  const providers = load([
    { id: "a", kind: "tag", options: () => ["a1", "a2"] },
    { id: "d", kind: "date", options: () => ["d1"] },
    { id: "b", kind: "tag", options: () => ["b1"] },
  ]);
  assert.deepEqual(providers.options(tag, {}, () => [], "2026-11-29"), ["a1", "a2", "b1"]);
  assert.deepEqual(providers.options(date, {}, () => [], "2026-11-29"), ["d1"]);
});

test("providers: no enabled item gives no options", () => {
  assert.deepEqual(load([]).options(tag, {}, never, "2026-11-29"), []);
});

test("providers: the context carries the line, the token's query and today, and the pool is read only on request", () => {
  const seen: unknown[] = [];
  const line = { tags: [] };
  const providers = load([{ id: "d", kind: "date", options: (token, ctx) => { seen.push(token, ctx.line === line, ctx.today); return []; } }]);
  providers.options(date, line, never, "2026-11-29");
  assert.deepEqual(seen, [date, true, "2026-11-29"]);
  const pool = [{ tag: "x" }];
  const reader = load([{ id: "t", kind: "tag", options: (_token, ctx) => ctx.pool() }]);
  assert.deepEqual(reader.options(tag, {}, () => pool, "2026-11-29"), pool);
});

test("providers: a throwing or non-list provider is skipped and the others still answer", () => {
  const providers = load([
    { id: "bad", kind: "tag", options: () => { throw new Error("boom"); } },
    { id: "odd", kind: "tag", options: () => "nope" as unknown as unknown[] },
    { id: "good", kind: "tag", options: () => ["ok"] },
  ]);
  assert.deepEqual(providers.options(tag, {}, () => [], "2026-11-29"), ["ok"]);
});
