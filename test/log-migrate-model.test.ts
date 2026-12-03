import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

type Item = { id: string; date: string; type: string; horizon?: string; position: number; createdAt: number; isTrace?: boolean; collectionId?: string | null };
type Row = { entry: Item; off: boolean; decision: string | null; written: boolean; page: number | null };
type Group = { date: string; month: boolean; rows: Row[] };
type Api = {
  migrate: {
    model: {
      reviewable: (entry: Item, today: string) => boolean;
      open: (entries: Item[], today: string) => Item[];
      choosable: (entry: Item) => boolean;
      union: (review: Item[], off: Item[], today: string) => Row[];
      groups: (rows: Row[]) => Group[];
      waiting: (row: Row) => boolean;
      showsPage: (row: Row) => boolean;
      placeOf: (entry: Item) => { kind: string; ref: string } | null;
      parsePage: (text: string) => { ok: boolean; value?: number | null };
      pages: (rows: Row[]) => number[];
      decisions: (rows: Row[]) => string[];
      writtenCount: (rows: Row[]) => number;
      didAnything: (rows: Row[]) => boolean;
      copyable: (rows: Row[]) => Item[];
      tally: (decisions: string[], written?: number) => Record<string, number>;
      movedBefore: (entry: { migrations?: number }) => { count: number; hint: boolean };
      HINT_FROM: number;
    };
  };
};

/** The pure scripts, loaded the way a page loads them: each one hangs itself on window.BujoLog. */
function load(): Api {
  const window: { BujoLog?: unknown } = {};
  const context = vm.createContext({ window, Object, Array, Math, JSON, String, Number });
  for (const file of ["dates", "days", "paper/recent", "paper/model", "migrate/model"]) {
    vm.runInContext(readFileSync(new URL(`../public/js/log/${file}.js`, import.meta.url), "utf8"), context);
  }
  return window.BujoLog as Api;
}

const M = load().migrate.model;
const TODAY = "2026-11-23";
const item = (id: string, date: string, over: Partial<Item> = {}): Item => ({ id, date, type: "task", horizon: "day", position: 0, createdAt: 1, ...over });
const ids = (rows: Row[]) => rows.map((row) => row.entry.id);
const row = (over: Partial<Row> = {}): Row => ({ entry: item("x", TODAY), off: false, decision: null, written: false, page: null, ...over });

test("reviewable is the one rule of the review: an open daily task of an earlier day, nothing else", () => {
  assert.equal(M.reviewable(item("a", "2026-11-22"), TODAY), true);
  assert.equal(M.reviewable(item("today", TODAY), TODAY), false);
  assert.equal(M.reviewable(item("future", "2026-11-25"), TODAY), false);
  assert.equal(M.reviewable(item("note", "2026-11-22", { type: "note" }), TODAY), false);
  assert.equal(M.reviewable(item("month", "2026-11-30", { horizon: "month-task" }), TODAY), false);
  assert.equal(M.reviewable(item("trace", "2026-11-22", { isTrace: true }), TODAY), false);
});

test("the review set is the open daily tasks of days before today, oldest day first, then by position, whatever their age", () => {
  const list = [
    item("late", "2026-11-22", { position: 0 }), item("b", "2026-11-20", { position: 1 }), item("a", "2026-11-20", { position: 0 }),
    item("today", TODAY), item("year", "2025-11-23"), item("done", "2026-11-20", { type: "done" }), item("trace", "2026-11-20", { isTrace: true }),
  ];
  assert.deepEqual(M.open(list, TODAY).map((entry) => entry.id), ["year", "a", "b", "late"]);
});

test("the union holds a task that is both an open task of an earlier day and not on paper once, with the page mark", () => {
  const both = item("both", "2026-11-20");
  const rows = M.union([both, item("only-open", "2026-11-19")], [both, item("only-off", TODAY)], TODAY);
  assert.deepEqual(ids(rows).sort(), ["both", "only-off", "only-open"]);
  const byId = Object.fromEntries(rows.map((r) => [r.entry.id, r.off]));
  assert.deepEqual(byId, { both: true, "only-off": true, "only-open": false });
});

test("the union keeps an open task of any age and drops review entries that are not open tasks of earlier days", () => {
  const review = [item("year", "2025-11-23"), item("today", TODAY), item("done", "2026-11-20", { type: "done" })];
  assert.deepEqual(ids(M.union(review, [], TODAY)), ["year"]);
});

test("only a task has choices: notes, events and dropped marks that are not on paper can only be written down", () => {
  const off = ["note", "event", "dropped", "task"].map((type) => item(type, TODAY, { type }));
  assert.deepEqual(off.filter(M.choosable).map((entry) => entry.id), ["task"]);
  assert.equal(M.choosable(item("trace", TODAY, { isTrace: true })), false);
});

test("the rows group by day, oldest first with today last, then by page order within a day", () => {
  const rows = M.union(
    [item("old-b", "2026-11-20", { position: 1 }), item("old-a", "2026-11-20", { position: 0 }), item("mid", "2026-11-22")],
    [item("today-note", TODAY, { type: "note" }), item("today-task", TODAY, { position: 1 })],
    TODAY,
  );
  const groups = M.groups(rows);
  assert.deepEqual(groups.map((g) => g.date), ["2026-11-20", "2026-11-22", TODAY]);
  assert.deepEqual(groups.map((g) => ids(g.rows)), [["old-a", "old-b"], ["mid"], ["today-note", "today-task"]]);
});

test("month tasks and future items that are not on paper group under their month", () => {
  const groups = M.groups(M.union([], [item("m", "2026-12-31", { horizon: "month-task" }), item("d", TODAY)], TODAY));
  assert.deepEqual(groups.map((g) => [g.date, g.month]), [[TODAY, false], ["2026-12-31", true]]);
});

test("waiting is a task with no destination and not written down; a page field shows once decided (not dropped) or written", () => {
  assert.equal(M.waiting(row()), true);
  assert.equal(M.waiting(row({ decision: "daily" })), false);
  assert.equal(M.waiting(row({ written: true })), false);
  assert.equal(M.waiting(row({ entry: item("n", TODAY, { type: "note" }) })), false);
  assert.equal(M.showsPage(row()), false);
  assert.equal(M.showsPage(row({ decision: "daily" })), true);
  assert.equal(M.showsPage(row({ decision: "collection" })), true);
  assert.equal(M.showsPage(row({ decision: "dropped" })), false);
  assert.equal(M.showsPage(row({ decision: "dropped", written: true })), true);
  assert.equal(M.showsPage(row({ written: true })), true);
});

test("placeOf is the day of a daily entry, the month of a month task or future item, and nothing for a collection", () => {
  assert.deepEqual({ ...M.placeOf(item("a", "2026-11-23")) }, { kind: "day", ref: "2026-11-23" });
  assert.deepEqual({ ...M.placeOf(item("c", "2026-11-23", { horizon: "month-calendar" })) }, { kind: "day", ref: "2026-11-23" });
  assert.deepEqual({ ...M.placeOf(item("m", "2026-12-31", { horizon: "month-task" })) }, { kind: "month", ref: "2026-12" });
  assert.deepEqual({ ...M.placeOf(item("f", "2027-02-28", { horizon: "future" })) }, { kind: "future", ref: "2027-02" });
  assert.equal(M.placeOf(item("k", "2026-11-23", { collectionId: "col" })), null);
});

test("parsePage takes an empty field as no number and a whole number from 1 to 9999, nothing else", () => {
  assert.deepEqual({ ...M.parsePage("") }, { ok: true, value: null });
  assert.deepEqual({ ...M.parsePage(" 12 ") }, { ok: true, value: 12 });
  assert.deepEqual({ ...M.parsePage("9999") }, { ok: true, value: 9999 });
  for (const bad of ["0", "10000", "1.5", "-3", "abc", "1e2", "12a"]) assert.equal(M.parsePage(bad).ok, false, bad);
});

test("pages are the distinct page numbers, ascending, of rows that show a page field", () => {
  const rows = [
    row({ decision: "daily", page: 13 }), row({ written: true, page: 12 }), row({ decision: "monthly", page: 13 }),
    row({ decision: "dropped", page: 99 }), row({ decision: "daily", page: null }), row({ page: 7 }),
  ];
  assert.deepEqual(M.pages(rows), [12, 13]);
  assert.deepEqual(M.pages([row()]), []);
});

test("tally counts daily, monthly, future, collection, dropped and written down", () => {
  assert.deepEqual({ ...M.tally(["daily", "dropped", "daily", "future", "daily"], 2) }, { daily: 3, monthly: 0, future: 1, collection: 0, dropped: 1, written: 2 });
  assert.deepEqual({ ...M.tally(["monthly", "daily", "monthly", "collection"]) }, { daily: 1, monthly: 2, future: 0, collection: 1, dropped: 0, written: 0 });
  assert.deepEqual({ ...M.tally([]) }, { daily: 0, monthly: 0, future: 0, collection: 0, dropped: 0, written: 0 });
});

test("decisions, writtenCount and didAnything read the rows", () => {
  const rows = [row({ decision: "daily", written: true }), row({ written: true }), row()];
  assert.deepEqual(M.decisions(rows), ["daily"]);
  assert.equal(M.writtenCount(rows), 2);
  assert.equal(M.didAnything(rows), true);
  assert.equal(M.didAnything([row(), row()]), false);
});

test("copyable is the not-on-paper entries still unwritten, without dropped ones", () => {
  const rows = [
    row({ entry: item("a", TODAY), off: true }), row({ entry: item("b", TODAY), off: true, written: true }),
    row({ entry: item("c", TODAY), off: true, decision: "dropped" }), row({ entry: item("d", TODAY), off: false }),
    row({ entry: item("e", TODAY), off: true, decision: "daily" }),
  ];
  assert.deepEqual(M.copyable(rows).map((entry) => entry.id), ["a", "e"]);
});

test("movedBefore shows nothing for a task never migrated, the count from 1, and the hint from the third time", () => {
  const before = (migrations?: number) => ({ ...M.movedBefore({ migrations }) });
  assert.deepEqual(before(undefined), { count: 0, hint: false });
  assert.deepEqual(before(1), { count: 1, hint: false });
  assert.deepEqual(before(2), { count: 2, hint: false });
  assert.equal(M.HINT_FROM, 3);
  assert.deepEqual(before(3), { count: 3, hint: true });
  assert.deepEqual(before(7), { count: 7, hint: true });
});
