import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

type Item = { id: string; order: number; when?: (entry: { type: string }) => boolean };
type Lookup = { list(entry?: { type: string }): Array<{ id: string }> };

/** The real lookup over a fake registry holding these contributions of one kind (the enabled plugins only, in registration order). */
function load(file: string, kind: string, items: Item[]): Lookup {
  const registry = { contributions: (asked: string) => (asked === kind ? items.map((item) => ({ ...item })) : []) };
  const window: { BujoPlugins: { registry: typeof registry }; BujoLog?: Record<string, { actions: Lookup }> } = { BujoPlugins: { registry } };
  vm.runInContext(readFileSync(new URL(file, import.meta.url), "utf8"), vm.createContext({ window }));
  const space = kind === "selectActions" ? "select" : "entry";
  const actions = window.BujoLog![space].actions;
  return { list: (entry) => JSON.parse(JSON.stringify(actions.list(entry))) };
}

const ids = (list: Array<{ id: string }>) => list.map((item) => item.id);

test("select actions: sorted by order, registration order breaks a tie", () => {
  const actions = load("../public/js/log/select/actions.js", "selectActions", [{ id: "late", order: 30 }, { id: "a", order: 10 }, { id: "b", order: 10 }]);
  assert.deepEqual(ids(actions.list()), ["a", "b", "late"]);
});

test("select actions: a disabled plugin contributes nothing, so no button is left", () => {
  assert.deepEqual(load("../public/js/log/select/actions.js", "selectActions", []).list(), []);
});

test("entry actions: sorted by order, registration order breaks a tie", () => {
  const actions = load("../public/js/log/entry/actions.js", "entryActions", [{ id: "note", order: 20 }, { id: "a", order: 10 }, { id: "b", order: 10 }]);
  assert.deepEqual(ids(actions.list({ type: "task" })), ["a", "b", "note"]);
});

test("entry actions: when filters the rows for the entry", () => {
  const onlyTasks = (entry: { type: string }) => entry.type === "task";
  const actions = load("../public/js/log/entry/actions.js", "entryActions", [{ id: "all", order: 10 }, { id: "tasks", order: 20, when: onlyTasks }]);
  assert.deepEqual(ids(actions.list({ type: "task" })), ["all", "tasks"]);
  assert.deepEqual(ids(actions.list({ type: "event" })), ["all"]);
});

test("entry actions: a disabled plugin gives no row", () => {
  assert.deepEqual(load("../public/js/log/entry/actions.js", "entryActions", []).list({ type: "task" }), []);
});
