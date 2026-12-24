import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";

const LOG_DIR = path.join(import.meta.dirname, "..", "public", "js", "log");

type Range = { from: string; to: string };
type Dates = {
  dateWithYear(iso: string): string;
  daysBetween(from: string, to: string): number;
  isFar(today: string, iso: string): boolean;
  windowWith(today: string, extra: string | null): Range;
  windowAround(today: string): Range;
};
type State = { kind: string; date: string; paperText: string; knownPages: number[] };
type Where = { farOf(state: State): { days: number } | null; pageOff(state: State): { last: number } | null };
type Loaded = { dates: Dates; where: Where; setClock(now: () => Date): void };

/** Loads the date helpers, the scan model and the where model into one sandbox. */
function load(): Loaded {
  const window: Record<string, any> = {};
  for (const file of ["dates.js", "tags.js", path.join("scan", "model.js"), path.join("scan", "where.js")]) {
    vm.runInNewContext(fs.readFileSync(path.join(LOG_DIR, file), "utf8"), { window });
  }
  const log = window.BujoLog;
  return { dates: log.dates, where: log.scan.where, setClock: log.scan.model.setClock };
}

const state = (patch: Partial<State>): State => ({ kind: "daily", date: "2026-12-23", paperText: "", knownPages: [], ...patch });

test("dateWithYear: short weekday, day, month and the year, like Wed 23.12.2026", () => {
  const { dates } = load();
  assert.equal(dates.dateWithYear("2026-12-23"), "Wed 23.12.2026");
  assert.equal(dates.dateWithYear("2025-11-15"), "Sat 15.11.2025");
});

test("dayHeading keeps its short form without a year", () => {
  const { dates } = load();
  assert.equal((dates as unknown as { dayHeading(iso: string): string }).dayHeading("2026-12-23"), "Wednesday 23.12");
});

test("daysBetween counts whole days, signed, across a daylight saving change", () => {
  const { dates } = load();
  assert.equal(dates.daysBetween("2026-12-24", "2026-12-24"), 0);
  assert.equal(dates.daysBetween("2026-12-24", "2026-12-23"), -1);
  assert.equal(dates.daysBetween("2026-03-20", "2026-04-02"), 13);
});

test("isFar: more than 60 days from today, either way", () => {
  const { dates } = load();
  assert.equal(dates.isFar("2026-12-24", "2026-10-25"), false);
  assert.equal(dates.isFar("2026-12-24", "2026-10-24"), true);
  assert.equal(dates.isFar("2026-12-24", "2027-02-22"), false);
  assert.equal(dates.isFar("2026-12-24", "2027-02-23"), true);
});

test("windowWith: a day more than 200 days back is inside the window, which stays within the server's 200 day cap", () => {
  const { dates } = load();
  const range = dates.windowWith("2026-12-24", "2026-03-01");
  assert.ok(range.from <= "2026-03-01" && range.to >= "2026-03-01", `window ${range.from} to ${range.to} holds the day`);
  assert.ok(dates.daysBetween(range.from, range.to) <= 199, "at most 200 days");
});

test("windowWith: a day far ahead is inside the window too, and a near day still keeps the usual window", () => {
  const { dates } = load();
  const far = dates.windowWith("2026-12-24", "2027-09-01");
  assert.ok(far.from <= "2027-09-01" && far.to >= "2027-09-01");
  assert.ok(dates.daysBetween(far.from, far.to) <= 199);
  const near = dates.windowWith("2026-12-24", "2026-12-10");
  assert.equal(JSON.stringify(near), JSON.stringify({ from: "2026-12-10", to: "2026-12-31" }));
  assert.equal(JSON.stringify(dates.windowWith("2026-12-24", null)), JSON.stringify(dates.windowAround("2026-12-24")));
});

test("farOf: a daily review dated over 60 days from today reports the signed days, a near one reports nothing", () => {
  const { where, setClock } = load();
  setClock(() => new Date(2026, 11, 24, 12, 0, 0));
  assert.equal(where.farOf(state({ date: "2026-03-01" }))?.days, -298);
  assert.equal(where.farOf(state({ date: "2027-03-01" }))?.days, 67);
  assert.equal(where.farOf(state({ date: "2026-12-23" })), null);
  assert.equal(where.farOf(state({ kind: "future", date: "2026-03-01" })), null);
});

test("pageOff: a page number well past the last known notebook page is flagged, a fitting one is not", () => {
  const { where } = load();
  assert.equal(where.pageOff(state({ paperText: "40", knownPages: [1, 2, 3, 19] }))?.last, 19);
  assert.equal(where.pageOff(state({ paperText: "20", knownPages: [1, 2, 3, 19] })), null);
  assert.equal(where.pageOff(state({ paperText: "", knownPages: [19] })), null);
  assert.equal(where.pageOff(state({ paperText: "40", knownPages: [] })), null);
});
