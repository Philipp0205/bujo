import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

type View = { id: string; slot: string; order?: number; path?: string; view?: string };
type Views = { notebook(): View[]; page(path: string): View | null; log(): View[] };

/** The real lookup over a fake registry holding these views (the enabled ones, in registration order). */
function load(items: View[]): Views {
  const registry = { contributions: (kind: string) => (kind === "views" ? items.map((item) => ({ ...item })) : []) };
  const window: { BujoPlugins: { registry: typeof registry; views?: Views } } = { BujoPlugins: { registry } };
  const context = vm.createContext({ window });
  vm.runInContext(readFileSync(new URL("../public/js/plugins/views.js", import.meta.url), "utf8"), context);
  const views = window.BujoPlugins.views!;
  return { notebook: () => JSON.parse(JSON.stringify(views.notebook())), log: () => JSON.parse(JSON.stringify(views.log())), page: (path) => JSON.parse(JSON.stringify(views.page(path))) };
}

test("views: log views come in order of their order number, and other slots are left out", () => {
  const views = load([
    { id: "month", slot: "log", view: "month", order: 20 },
    { id: "nb", slot: "notebook", order: 1 },
    { id: "future", slot: "log", view: "future", order: 10 },
  ]);
  assert.deepEqual(views.log().map((view) => view.view), ["future", "month"]);
  assert.deepEqual(load([{ id: "nb", slot: "notebook", order: 1 }]).log(), []);
});

test("views: notebook views come in order, registration order breaking a tie, and page views are left out", () => {
  const views = load([
    { id: "late", slot: "notebook", order: 20 },
    { id: "page", slot: "page", path: "/backlog" },
    { id: "first", slot: "notebook", order: 10 },
    { id: "tie", slot: "notebook", order: 10 },
  ]);
  assert.deepEqual(views.notebook().map((view) => view.id), ["first", "tie", "late"]);
});

test("views: a page view is found by its path, and none enabled gives null", () => {
  const views = load([{ id: "b", slot: "page", path: "/backlog" }, { id: "n", slot: "notebook", order: 1 }]);
  assert.equal(views.page("/backlog")?.id, "b");
  assert.equal(views.page("/other"), null);
  assert.equal(load([]).page("/backlog"), null);
  assert.deepEqual(load([]).notebook(), []);
});
