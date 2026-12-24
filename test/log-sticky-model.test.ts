import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

type Entry = { id: string; date: string; type: string; title: string; horizon?: string; position?: number; onPaper?: boolean };
type Line = { entry: Entry; written: boolean };
type Model = {
  lines(entries: Entry[], today: string): Line[];
  setWritten(lines: Line[], id: string, written: boolean): Line[];
  unwritten(lines: Line[]): Entry[];
  count(lines: Line[]): number;
  newEntry(text: string, today: string, type?: string): { date: string; type: string; title: string } | null;
};

/** The real sticky model in a page-like sandbox (it needs nothing else). */
function load(): Model {
  const window: { BujoLog: { sticky?: { model: Model } } } = { BujoLog: {} };
  const context = vm.createContext({ window, Array, Object, String });
  vm.runInContext(readFileSync(new URL("../public/js/log/sticky/model.js", import.meta.url), "utf8"), context);
  return window.BujoLog.sticky!.model;
}

const model = load();
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const TODAY = "2026-12-24";
const entry = (id: string, over: Partial<Entry> = {}): Entry => ({ id, date: TODAY, type: "task", title: id, horizon: "day", position: 0, onPaper: false, ...over });

test("capture lines from yesterday follow to today, oldest first, and a day or two older ones with them", () => {
  const lines = model.lines([entry("today"), entry("yesterday", { date: "2026-12-23" }), entry("older", { date: "2026-12-20" })], TODAY);
  assert.deepEqual(lines.map((l) => l.entry.id), ["older", "yesterday", "today"]);
  assert.deepEqual(lines.map((l) => l.written), [false, false, false]);
});

test("only tasks, events and notes of a day make a line: no done, moved, month or future entries, and nothing dated after today", () => {
  const lines = model.lines([
    entry("task"), entry("event", { type: "event" }), entry("note", { type: "note" }),
    entry("done", { type: "done" }), entry("moved", { type: "migrated" }),
    entry("month", { horizon: "month-task" }), entry("future", { horizon: "future" }), entry("tomorrow", { date: "2026-12-25" })
  ], TODAY);
  assert.deepEqual(lines.map((l) => l.entry.id), ["task", "event", "note"]);
});

test("within a day the lines keep their position order", () => {
  const lines = model.lines([entry("b", { position: 2 }), entry("a", { position: 1 })], TODAY);
  assert.deepEqual(lines.map((l) => l.entry.id), ["a", "b"]);
});

test("ticking written strikes the line and drops it from the count and from copy all; undo brings it back", () => {
  const start = model.lines([entry("a"), entry("b")], TODAY);
  const ticked = model.setWritten(start, "a", true);
  assert.deepEqual(ticked.map((l) => [l.entry.id, l.written]), [["a", true], ["b", false]]);
  assert.equal(model.count(ticked), 1);
  assert.deepEqual(model.unwritten(ticked).map((e) => e.id), ["b"]);
  const undone = model.setWritten(ticked, "a", false);
  assert.equal(model.count(undone), 2);
  assert.deepEqual(model.unwritten(undone).map((e) => e.id), ["a", "b"]);
  assert.deepEqual(start.map((l) => l.written), [false, false], "the old list is not changed");
});

test("a typed line becomes a task by default, or the picked type, for today; a blank line is nothing", () => {
  assert.deepEqual(plain(model.newEntry("  Call mum ", TODAY)), { date: TODAY, type: "task", title: "Call mum" });
  assert.deepEqual(plain(model.newEntry("Dentist", TODAY, "event")), { date: TODAY, type: "event", title: "Dentist" });
  assert.deepEqual(plain(model.newEntry("Idea", TODAY, "note")), { date: TODAY, type: "note", title: "Idea" });
  assert.equal(model.newEntry("   ", TODAY), null);
  assert.deepEqual(plain(model.newEntry("x", TODAY, "bogus")), { date: TODAY, type: "task", title: "x" });
});
