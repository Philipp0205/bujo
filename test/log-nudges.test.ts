import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

type Item = { id: string; order: number; onOpen?: (ctx: unknown) => void; onApplied?: (result: unknown, ctx: unknown) => void };
type Nudges = { open(ctx: unknown): void; applied(result: unknown, ctx: unknown): void };

/** The real dispatcher over a fake registry holding these items (the enabled ones, in registration order). */
function load(items: Item[]): Nudges {
  const registry = { contributions: (kind: string) => (kind === "logNudges" ? items.map((item) => ({ ...item })) : []) };
  const window: { BujoPlugins: { registry: typeof registry }; BujoLog?: { nudges: Nudges } } = { BujoPlugins: { registry } };
  const context = vm.createContext({ window, console: { error: () => undefined } });
  vm.runInContext(readFileSync(new URL("../public/js/log/nudges.js", import.meta.url), "utf8"), context);
  return window.BujoLog!.nudges;
}

test("open calls onOpen of every item in order, and passes the context", () => {
  const seen: string[] = [];
  const ctx = { today: () => "2026-11-29" };
  const nudges = load([
    { id: "late", order: 20, onOpen: (c) => seen.push(`late:${c === ctx}`) },
    { id: "early", order: 10, onOpen: () => seen.push("early") },
    { id: "only-applied", order: 15, onApplied: () => seen.push("wrong") },
  ]);
  nudges.open(ctx);
  assert.deepEqual(seen, ["early", "late:true"]);
});

test("applied calls onApplied with the result and the context", () => {
  const seen: unknown[] = [];
  const nudges = load([{ id: "a", order: 1, onApplied: (result, ctx) => seen.push(result, ctx) }, { id: "b", order: 2, onOpen: () => seen.push("wrong") }]);
  nudges.applied({ paperNumber: 7 }, "ctx");
  assert.deepEqual(seen, [{ paperNumber: 7 }, "ctx"]);
});

test("only the items the registry returns run, so a switched off plugin is silent", () => {
  const seen: string[] = [];
  load([]).open({});
  const nudges = load([{ id: "on", order: 1, onOpen: () => seen.push("on") }]);
  nudges.open({});
  assert.deepEqual(seen, ["on"]);
});

test("a throwing hook does not stop the others", () => {
  const seen: string[] = [];
  const nudges = load([
    { id: "bad", order: 1, onOpen: () => { throw new Error("boom"); }, onApplied: () => { throw new Error("boom"); } },
    { id: "good", order: 2, onOpen: () => seen.push("open"), onApplied: () => seen.push("applied") },
  ]);
  nudges.open({});
  nudges.applied({}, {});
  assert.deepEqual(seen, ["open", "applied"]);
});
