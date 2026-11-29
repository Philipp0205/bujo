import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

type Kind = { id: string; type: string; sub: string; order: number; label: string };
type Lookup = { subs(type: string): Kind[]; types(): string[] };

const kind = (id: string, type: string, sub: string, order: number): Kind => ({ id, type, sub, order, label: sub });

/** The real manifest check, run in a bare context. */
function problems(contributes: Record<string, unknown>): string[] {
  const window: { BujoPlugins?: { manifest: { problems(m: unknown): string[] } } } = {};
  vm.runInContext(readFileSync(new URL("../public/js/plugins/manifest.js", import.meta.url), "utf8"), vm.createContext({ window }));
  return window.BujoPlugins!.manifest.problems({ id: "x.y", name: "N", version: 1, description: "D", permissions: [], contributes });
}

/** The real lookup over a fake registry holding these scan kinds (the enabled plugins' only) and a Daily label from the scan copy. */
function lookup(items: Kind[]): Lookup {
  const registry = { contributions: (asked: string) => (asked === "scanKinds" ? items.map((item) => ({ ...item })) : []) };
  const window: { BujoPlugins: { registry: typeof registry }; BujoLog: Record<string, unknown> } = {
    BujoPlugins: { registry },
    BujoLog: { copy: { scan: { picker: { sub: { daily: "Daily" } } } } },
  };
  vm.runInContext(readFileSync(new URL("../public/js/log/scan/kinds.js", import.meta.url), "utf8"), vm.createContext({ window }));
  const kinds = (window.BujoLog.scan as { kinds: Lookup }).kinds;
  return { subs: (type) => JSON.parse(JSON.stringify(kinds.subs(type))), types: () => Array.from(kinds.types()) };
}

const subsOf = (found: Lookup, type: string) => found.subs(type).map((item) => item.sub);

test("scanKinds manifest check: a good item passes", () => {
  assert.equal(problems({ scanKinds: [kind("a", "log", "monthly", 20), kind("b", "collection", "list", 10)] }).length, 0);
});

test("scanKinds manifest check: a wrong type, empty sub or label, or a non-number order is refused", () => {
  assert.equal(problems({ scanKinds: [{ ...kind("a", "log", "x", 1), type: "page" }] }).length, 1);
  assert.equal(problems({ scanKinds: [{ ...kind("a", "log", "x", 1), sub: " " }] }).length, 1);
  assert.equal(problems({ scanKinds: [{ ...kind("a", "log", "x", 1), label: "" }] }).length, 1);
  assert.equal(problems({ scanKinds: [{ ...kind("a", "log", "x", 1), order: "1" }] }).length, 1);
});

test("scan kinds: Daily is always first in the log, with its label from the scan copy", () => {
  const found = lookup([kind("m", "log", "monthly", 20), kind("f", "log", "future", 30)]);
  assert.deepEqual(subsOf(found, "log"), ["daily", "monthly", "future"]);
  assert.equal(found.subs("log")[0].label, "Daily");
});

test("scan kinds: sorted by order, registration order breaks a tie", () => {
  const found = lookup([kind("late", "collection", "misc", 40), kind("a", "collection", "list", 10), kind("b", "collection", "tracker", 10)]);
  assert.deepEqual(subsOf(found, "collection"), ["list", "tracker", "misc"]);
});

test("scan kinds: with no plugin (notes off) there are no collection subs, and types() is only log", () => {
  const found = lookup([kind("m", "log", "monthly", 20)]);
  assert.deepEqual(subsOf(found, "collection"), []);
  assert.deepEqual(found.types(), ["log"]);
});

test("scan kinds: types() has log first and collection when a plugin offers a sub", () => {
  assert.deepEqual(lookup([kind("l", "collection", "list", 10)]).types(), ["log", "collection"]);
});

test("scan kinds: with every plugin off the log still offers Daily", () => {
  assert.deepEqual(subsOf(lookup([]), "log"), ["daily"]);
});
