import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";

type Calls = string[];

/** Deep equality across the sandbox boundary (objects made in the vm have another Object prototype). */
const same = (actual: unknown, expected: unknown) => assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected);

/** Loads public/js/collections/model.js and filing.js into a sandbox with a stub api that records its calls. */
function load(calls: Calls) {
  const window: Record<string, any> = { BujoLog: {} };
  window.BujoLog.api = {
    createCollection: async (name: string) => { calls.push(`create ${name}`); return { id: "new-id", name }; },
    addCollectionPage: async (id: string, number: number | null) => { calls.push(`add ${id} ${number}`); return { collection: { id, name: "x" }, page: 2 }; },
    uploadPagePhoto: async (place: { collection: string; page: number }) => { calls.push(`photo ${place.collection} ${place.page}`); return "photo-id"; },
  };
  const read = (name: string) => fs.readFileSync(path.join(import.meta.dirname, "..", "public", "js", "collections", name), "utf8");
  vm.runInNewContext(read("model.js"), { window });
  vm.runInNewContext(read("filing.js"), { window });
  return window.BujoLog.collections;
}

test("pagesOf and numbersOf: the pages a collection has, an older answer has one page, numbers ascend and skip empty pages", () => {
  const { model } = load([]);
  same(model.pagesOf({ paperPage: 4 }), [{ page: 1, number: 4 }]);
  same(model.pagesOf({ paperPage: null }), [{ page: 1, number: null }]);
  const several = { paperPage: 20, pages: [{ page: 1, number: 20 }, { page: 2, number: null }, { page: 3, number: 7 }] };
  same(model.numbersOf(several), [7, 20]);
  same(model.numbersOf({ paperPage: null }), []);
});

test("parsePage: empty is none, a whole number 1 to 9999 is a number, anything else is refused", () => {
  const { model } = load([]);
  same(model.parsePage(""), { ok: true, value: null });
  same(model.parsePage(" 12 "), { ok: true, value: 12 });
  for (const bad of ["0", "10000", "1.5", "abc", "-5"]) assert.equal(model.parsePage(bad).ok, false, bad);
});

const CORE = ["Index", "Future log", "Monthly log", "Daily log"];
const CUSTOM = [{ id: "g1", name: "Goals" }, { id: "c1", name: "Challenges" }];

test("matchCustom finds the custom collection a page title names, ignoring case and spacing", () => {
  const { model } = load([]);
  assert.equal(model.matchCustom(CUSTOM, "goals", CORE).id, "g1");
  assert.equal(model.matchCustom(CUSTOM, "  CHALLENGES ", CORE).id, "c1");
  assert.equal(model.matchCustom(CUSTOM, "Tasks", CORE), null);
  assert.equal(model.matchCustom(CUSTOM, "", CORE), null);
});

test("matchCustom never matches a core collection title, even when a custom collection has that name", () => {
  const { model } = load([]);
  const clash = [{ id: "x1", name: "Future Log" }, { id: "x2", name: "index" }];
  for (const title of ["Index", "future log", "MONTHLY LOG", "Daily log"]) assert.equal(model.matchCustom(clash, title, CORE), null, title);
});

test("filing a page on a new collection creates it by name, then adds the page with its number", async () => {
  const calls: Calls = [];
  const { filing } = load(calls);
  const filed = await filing.file({ mode: "new", name: "misc", collection: null, number: 12 });
  assert.deepEqual(calls, ["create misc", "add new-id 12"]);
  assert.equal(filed.page, 2);
});

test("filing a page on an existing collection creates nothing and adds the page, with no number when none was read", async () => {
  const calls: Calls = [];
  const { filing } = load(calls);
  await filing.file({ mode: "existing", name: "", collection: { id: "c1", name: "misc" }, number: null });
  assert.deepEqual(calls, ["add c1 null"]);
});

test("the page photo goes to the page the filing answered, and nothing is sent without a photo", async () => {
  const calls: Calls = [];
  const { filing } = load(calls);
  await filing.keepPhoto({ collection: { id: "c1" }, page: 3 }, { size: 1 });
  await filing.keepPhoto({ collection: { id: "c1" }, page: 3 }, null);
  assert.deepEqual(calls, ["photo c1 3"]);
});
