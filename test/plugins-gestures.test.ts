import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

type Item = { id: string; kind: string; drag?: unknown };
const fns = ["init", "start", "move", "end", "cancel", "defer"];
const drag = () => Object.fromEntries(fns.map((name) => [name, () => false]));

/** The real manifest check, run in a bare context. */
function problems(contributes: Record<string, unknown>): string[] {
  const window: { BujoPlugins?: { manifest: { problems(m: unknown): string[] } } } = {};
  vm.runInContext(readFileSync(new URL("../public/js/plugins/manifest.js", import.meta.url), "utf8"), vm.createContext({ window }));
  return window.BujoPlugins!.manifest.problems({ id: "x.y", name: "N", version: 1, description: "D", permissions: [], contributes });
}

/** The real lookup over a fake registry holding these items (the enabled ones). */
function lookup(items: Item[]): { drag(): unknown } {
  const registry = { contributions: (kind: string) => (kind === "entryGestures" ? items : []) };
  const window: { BujoPlugins: { registry: typeof registry }; BujoLog?: { gesture: { gestures: { drag(): unknown } } } } = { BujoPlugins: { registry } };
  vm.runInContext(readFileSync(new URL("../public/js/log/gesture/gestures.js", import.meta.url), "utf8"), vm.createContext({ window }));
  return window.BujoLog!.gesture.gestures;
}

test("entryGestures: a drag item with the six functions is good", () => {
  assert.equal(problems({ entryGestures: [{ id: "a", kind: "drag", drag: drag() }] }).length, 0);
});

test("entryGestures: a wrong kind, no drag object or a missing function is refused", () => {
  assert.equal(problems({ entryGestures: [{ id: "a", kind: "swipe", drag: drag() }] }).length, 1);
  assert.equal(problems({ entryGestures: [{ id: "a", kind: "drag" }] }).length, 1);
  const partial = drag() as Record<string, unknown>;
  delete partial.defer;
  assert.equal(problems({ entryGestures: [{ id: "a", kind: "drag", drag: partial }] }).length, 1);
});

test("gestures lookup: the drag of the first drag item, and null when no plugin is enabled", () => {
  const first = drag();
  assert.equal(lookup([{ id: "a", kind: "drag", drag: first }, { id: "b", kind: "drag", drag: drag() }]).drag(), first);
  assert.equal(lookup([]).drag(), null);
});
