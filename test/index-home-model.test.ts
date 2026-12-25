import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";

type Row = { kind: string; ref: string; label?: string; numbers: number[]; open?: number; photo: string | null };
type Home = { future: Row; months: Row[]; days: Row[]; collections: Row[] };
type Model = {
  pageMark(numbers: number[]): string;
  labelOf(row: Row): string;
  targetOf(row: Row): Record<string, unknown>;
  openText(row: Row): string;
  isToday(row: Row, today: string): boolean;
  sections(home: Home): Array<{ key: string; title: string; rows: Row[] }>;
  coreRows(home: Home, today: string): Array<{ key: string; label: string; mark: string; target: Record<string, unknown> | null }>;
};
type Search = {
  queryOf(text: unknown): string;
  isNote(result: { body?: string | null }): boolean;
  targetOf(result: Record<string, unknown>): Record<string, unknown>;
  markOf(result: { number?: number | null }): string;
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Loads the index copy and models into a sandbox, with the log's dates and month names stubbed. */
function load(): { model: Model; search: Search; copy: Record<string, any> } {
  const window: Record<string, any> = {
    BujoLog: {
      dates: { weekdayShort: (iso: string) => WEEKDAYS[new Date(`${iso}T12:00:00Z`).getUTCDay()] },
      copy: { pages: { picker: { months: MONTHS } } },
    },
  };
  const read = (file: string) => fs.readFileSync(path.join(import.meta.dirname, "..", "public", "js", "index", file), "utf8");
  for (const file of ["copy.js", "model.js", "home/copy.js", "home/model.js", "search/copy.js", "search/model.js"]) vm.runInNewContext(read(file), { window });
  return { model: window.BujoIndex.homeModel, search: window.BujoIndex.searchModel, copy: window.BujoIndex.homeCopy };
}

const row = (kind: string, ref: string, extra: Partial<Row> = {}): Row => ({ kind, ref, numbers: [], photo: null, ...extra });

/** A value made in the sandbox, as plain data of this realm, so deepEqual compares it by content. */
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

test("pageMark: nothing, one page, or the first to the last page of a spread", () => {
  const { model } = load();
  assert.equal(model.pageMark([]), "");
  assert.equal(model.pageMark([18]), "p. 18");
  assert.equal(model.pageMark([4, 5]), "p. 4-5");
  assert.equal(model.pageMark([40, 42, 44]), "p. 40-44");
});

test("labelOf words a row: the future log, a month, a day and a collection", () => {
  const { model } = load();
  assert.equal(model.labelOf(row("future", "future")), "Future log");
  assert.equal(model.labelOf(row("month", "2026-12")), "December 2026");
  assert.equal(model.labelOf(row("day", "2026-12-21")), "Mon 21.12");
  assert.equal(model.labelOf(row("collection", "c1", { label: "Books to read" })), "Books to read");
});

test("targetOf sends a row to its page: a day, a month calendar, the future log or a collection", () => {
  const { model } = load();
  assert.deepEqual(plain(model.targetOf(row("day", "2026-12-21"))), { view: "daily", date: "2026-12-21" });
  assert.deepEqual(plain(model.targetOf(row("month", "2026-12"))), { view: "month", month: "2026-12", part: "calendar" });
  assert.deepEqual(plain(model.targetOf(row("future", "future"))), { view: "future", month: null });
  assert.deepEqual(plain(model.targetOf(row("collection", "c1"))), { collection: "c1" });
});

test("openText shows the open count only when a day has open tasks, and isToday marks only today's day", () => {
  const { model } = load();
  assert.equal(model.openText(row("day", "2026-12-21", { open: 1 })), "1 open");
  assert.equal(model.openText(row("day", "2026-12-21", { open: 3 })), "3 open");
  assert.equal(model.openText(row("day", "2026-12-21", { open: 0 })), "");
  assert.equal(model.openText(row("month", "2026-12")), "");
  assert.equal(model.isToday(row("day", "2026-12-23"), "2026-12-23"), true);
  assert.equal(model.isToday(row("day", "2026-12-22"), "2026-12-23"), false);
  assert.equal(model.isToday(row("month", "2026-12"), "2026-12"), false);
});

test("sections: future and monthly logs, daily logs, collections, in that order, with the future log first", () => {
  const { model, copy } = load();
  const home: Home = { future: row("future", "future"), months: [row("month", "2026-12")], days: [row("day", "2026-12-23")], collections: [] };
  const sections = model.sections(home);
  assert.deepEqual(plain(sections.map((section) => section.key)), ["future", "daily", "collections"]);
  assert.deepEqual(plain(sections.map((section) => section.title)), [copy.sections.future, copy.sections.daily, copy.sections.collections]);
  assert.deepEqual(plain(sections[0].rows.map((item) => item.kind)), ["future", "month"]);
  assert.equal(sections[1].rows.length, 1);
  assert.equal(sections[2].rows.length, 0);
});

test("sections title the last one Custom collections", () => {
  const { model, copy } = load();
  const home: Home = { future: row("future", "future"), months: [], days: [], collections: [] };
  assert.equal(model.sections(home)[2].title, "Custom collections");
  assert.equal(copy.sections.collections, "Custom collections");
});

test("coreRows lists Index, Future log, Monthly log and Daily log with their pages and where a tap goes", () => {
  const { model } = load();
  const home: Home = {
    future: row("future", "future", { numbers: [2, 3] }),
    months: [row("month", "2026-11", { numbers: [4, 5] }), row("month", "2026-12", { numbers: [6] })],
    days: [row("day", "2026-12-24", { numbers: [18] }), row("day", "2026-12-25", { numbers: [19, 20] })],
    collections: [row("collection", "c1", { label: "Goals", numbers: [40] })],
  };
  const core = plain(model.coreRows(home, "2026-12-25"));
  assert.deepEqual(core.map((item: { key: string }) => item.key), ["index", "future", "monthly", "daily"]);
  assert.deepEqual(core.map((item: { label: string }) => item.label), ["Index", "Future log", "Monthly log", "Daily log"]);
  assert.deepEqual(core.map((item: { mark: string }) => item.mark), ["p. 1", "p. 2-3", "p. 4-6", "p. 18-20"]);
  assert.equal(core[0].target, null);
  assert.deepEqual(core[1].target, { view: "future", month: null });
  assert.deepEqual(core[2].target, { view: "month", month: "2026-12", part: "calendar" });
  assert.deepEqual(core[3].target, { view: "daily", date: "2026-12-25" });
});

test("search model: a blank query asks nothing, and a tap goes to the note, the collection, the month, the future log or the day", () => {
  const { search } = load();
  assert.equal(search.queryOf("  brot "), "brot");
  assert.equal(search.queryOf(undefined), "");
  const note = { body: "# Garten" };
  assert.equal(search.isNote(note), true);
  assert.equal(search.isNote({ body: null }), false);
  assert.deepEqual(plain(search.targetOf(note)), { note });
  assert.deepEqual(plain(search.targetOf({ collectionId: "c1" })), { collection: "c1" });
  assert.deepEqual(plain(search.targetOf({ horizon: "month-task", date: "2026-12-31" })), { view: "month", month: "2026-12", part: "tasks" });
  assert.deepEqual(plain(search.targetOf({ horizon: "month-calendar", date: "2026-12-05" })), { view: "month", month: "2026-12", part: "calendar" });
  assert.deepEqual(plain(search.targetOf({ horizon: "future", date: "2027-03-31" })), { view: "future", month: null });
  assert.deepEqual(plain(search.targetOf({ horizon: "day", date: "2026-12-21" })), { view: "daily", date: "2026-12-21" });
});

test("search markOf shows the page number of a result when it is known", () => {
  const { search } = load();
  assert.equal(search.markOf({ number: 18 }), "p. 18");
  assert.equal(search.markOf({ number: null }), "");
  assert.equal(search.markOf({}), "");
});
