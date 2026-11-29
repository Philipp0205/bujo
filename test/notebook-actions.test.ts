import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

type Action = { id: string; order: number };
type Actions = { list(kernel: Action[]): Action[] };

/** The real lookup over a fake registry holding these contributed actions (the enabled ones, in registration order). */
function load(items: Action[]): Actions {
  const registry = { contributions: (kind: string) => (kind === "notebookActions" ? items.map((item) => ({ ...item })) : []) };
  const window: { BujoPlugins: { registry: typeof registry }; BujoNotebooks?: { actions: Actions } } = { BujoPlugins: { registry } };
  const context = vm.createContext({ window });
  vm.runInContext(readFileSync(new URL("../public/js/notebooks/actions.js", import.meta.url), "utf8"), context);
  const actions = window.BujoNotebooks!.actions;
  return { list: (kernel) => JSON.parse(JSON.stringify(actions.list(kernel))) };
}

const kernel = [{ id: "kernel", order: 20 }];

test("notebook actions: the kernel action and the contributed ones come sorted by order", () => {
  const actions = load([{ id: "late", order: 30 }, { id: "note", order: 10 }]);
  assert.deepEqual(actions.list(kernel).map((item) => item.id), ["note", "kernel", "late"]);
});

test("notebook actions: registration order breaks a tie, the kernel action first", () => {
  const actions = load([{ id: "a", order: 20 }, { id: "b", order: 20 }]);
  assert.deepEqual(actions.list(kernel).map((item) => item.id), ["kernel", "a", "b"]);
});

test("notebook actions: with no plugin enabled only the kernel actions are left", () => {
  assert.deepEqual(load([]).list(kernel).map((item) => item.id), ["kernel"]);
});

test("notebook actions: core New note then New collection, with no kernel action", () => {
  const actions = load([{ id: "bujo.collections.new-collection", order: 20 }, { id: "bujo.notes.new-note", order: 10 }]);
  assert.deepEqual(actions.list([]).map((item) => item.id), ["bujo.notes.new-note", "bujo.collections.new-collection"]);
});
