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
  sections(home: Home): Array<{ key: string; title: string; head?: Row; rows: Row[] }>;
  indexRow(): { label: string; mark: string };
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

test("sections follow the core collections: future log, monthly log, daily log, then the custom collections", () => {
  const { model, copy } = load();
  const home: Home = { future: row("future", "future"), months: [row("month", "2026-12")], days: [row("day", "2026-12-23")], collections: [] };
  const sections = model.sections(home);
  assert.deepEqual(plain(sections.map((section) => section.key)), ["future", "monthly", "daily", "collections"]);
  assert.deepEqual(plain(sections.map((section) => section.title)), ["Future log", "Monthly log", "Daily log", "Custom collections"]);
  assert.deepEqual(plain(sections.map((section) => section.title)), [copy.sections.future, copy.sections.monthly, copy.sections.daily, copy.sections.collections]);
  assert.equal(sections[0].head?.kind, "future");
  assert.equal(sections[0].rows.length, 0);
  assert.deepEqual(plain(sections[1].rows.map((item) => item.kind)), ["month"]);
  assert.equal(sections[2].rows.length, 1);
  assert.equal(sections[3].rows.length, 0);
});

test("a section with no rows is still listed, and the words Future log and Daily log are each a title once", () => {
  const { model } = load();
  const sections = model.sections({ future: row("future", "future"), months: [], days: [], collections: [] });
  assert.equal(sections.length, 4);
  const words = sections.map((section) => section.title).concat(sections.flatMap((section) => section.rows.map((item) => model.labelOf(item))));
  assert.equal(words.filter((word) => word === "Future log").length, 1);
  assert.equal(words.filter((word) => word === "Daily log").length, 1);
});

test("indexRow is the front page itself: Index, page 1", () => {
  const { model } = load();
  assert.deepEqual(plain(model.indexRow()), { label: "Index", mark: "p. 1" });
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
