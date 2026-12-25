import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";

type Row = { kind: string; ref: string; numbers: number[] };
type Model = {
  numbersOf(pages: string): number[];
  lookup(home: { future: Row | null; months: Row[]; days: Row[]; collections: Row[] }): Record<number, Row>;
  openTarget(entry: { pages: string }, known: Record<number, Row>): { row: Row; number: number } | null;
  readView(storage?: { getItem(key: string): string | null }): string;
  writeView(view: string, storage: { setItem(key: string, value: string): void }): void;
};

/** Loads the handwritten index model into a sandbox. */
function load(): Model {
  const window: Record<string, any> = {};
  const file = path.join(import.meta.dirname, "..", "public", "js", "index", "written", "model.js");
  vm.runInNewContext(fs.readFileSync(file, "utf8"), { window });
  return window.BujoIndex.writtenModel;
}

const model = load();
const numbers = (pages: string): number[] => [...model.numbersOf(pages)];
const row = (kind: string, ref: string, numbers: number[]): Row => ({ kind, ref, numbers });

test("the page numbers of an entry are listed in the order written, a range from end to end", () => {
  assert.deepEqual(numbers("12"), [12]);
  assert.deepEqual(numbers("14-15"), [14, 15]);
  assert.deepEqual(numbers("20, 23"), [20, 23]);
  assert.deepEqual(numbers(""), []);
  assert.deepEqual(numbers("1-9999"), [1]);
});

test("a tap opens the first named page the app knows, and nothing when none is known", () => {
  const goals = row("collection", "c1", [12]);
  const day = row("day", "2026-11-20", [20, 21]);
  const known = model.lookup({ future: null, months: [], days: [day], collections: [goals] });
  assert.equal(model.openTarget({ pages: "12" }, known)?.row, goals);
  assert.equal(model.openTarget({ pages: "5, 21" }, known)?.number, 21);
  assert.equal(model.openTarget({ pages: "99" }, known), null);
  assert.equal(model.openTarget({ pages: "" }, known), null);
});

test("the view the phone remembers is Index unless Pages was chosen", () => {
  const store: Record<string, string> = {};
  const storage = { getItem: (key: string) => store[key] ?? null, setItem: (key: string, value: string) => { store[key] = value; } };
  assert.equal(model.readView(storage), "index");
  model.writeView("pages", storage);
  assert.equal(model.readView(storage), "pages");
  store["bujo.index.view"] = "nonsense";
  assert.equal(model.readView(storage), "index");
  assert.equal(model.readView({ getItem() { throw new Error("blocked"); } }), "index");
});
