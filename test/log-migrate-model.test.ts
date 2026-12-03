import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

type Item = { id: string; date: string; type: string; horizon?: string; position: number; createdAt: number; isTrace?: boolean };
type Api = {
  migrate: { model: { reviewable: (entry: Item, today: string) => boolean; open: (entries: Item[], today: string) => Item[]; tally: (decisions: string[]) => { daily: number; monthly: number; future: number; collection: number; dropped: number }; movedBefore: (entry: { migrations?: number }) => { count: number; hint: boolean }; HINT_FROM: number } };
};

/** The pure scripts, loaded the way a page loads them: each one hangs itself on window.BujoLog. */
function load(): Api {
  const window: { BujoLog?: unknown } = {};
  const context = vm.createContext({ window, Object, Array, Math, JSON, String, Number });
  for (const file of ["dates", "days", "migrate/model"]) {
    vm.runInContext(readFileSync(new URL(`../public/js/log/${file}.js`, import.meta.url), "utf8"), context);
  }
  return window.BujoLog as Api;
}

const M = load().migrate.model;
const TODAY = "2026-11-23";
const item = (id: string, date: string, over: Partial<Item> = {}): Item => ({ id, date, type: "task", horizon: "day", position: 0, createdAt: 1, ...over });
const ids = (list: Item[]) => list.map((entry) => entry.id);

test("the review asks about open daily tasks of days before today, oldest day first, then by position", () => {
  const list = [
    item("late", "2026-11-22", { position: 0 }),
    item("b", "2026-11-20", { position: 1 }),
    item("a", "2026-11-20", { position: 0 }),
    item("today", TODAY),
    item("future-day", "2026-11-25"),
  ];
  assert.deepEqual(ids(M.open(list, TODAY)), ["a", "b", "late"]);
});

test("there is no day cap: a task a month or a year old is reviewed too", () => {
  const list = [item("month", "2026-10-20"), item("year", "2025-11-23"), item("week", "2026-11-16")];
  assert.deepEqual(ids(M.open(list, TODAY)), ["year", "month", "week"]);
});

test("done, notes, events, moved, scheduled and dropped marks, traces, calendar rows, month tasks and future items are not reviewed", () => {
  const earlier = "2026-11-20";
  const list = [
    ...["done", "note", "event", "migrated", "scheduled", "dropped"].map((type) => item(type, earlier, { type })),
    item("trace", earlier, { isTrace: true }),
    item("calendar", earlier, { horizon: "month-calendar" }),
    item("month", "2026-11-30", { horizon: "month-task" }),
    item("future", "2026-01-31", { horizon: "future" }),
    item("legacy", earlier, { horizon: undefined }),
  ];
  assert.deepEqual(ids(M.open(list, TODAY)), ["legacy"]);
});

test("reviewable is the one rule of the step, also for an entry that is not on paper yet: an open daily task of an earlier day, nothing else", () => {
  assert.equal(M.reviewable(item("a", "2026-11-22"), TODAY), true);
  assert.equal(M.reviewable(item("today", TODAY), TODAY), false);
  assert.equal(M.reviewable(item("future", "2026-11-25"), TODAY), false);
  assert.equal(M.reviewable(item("note", "2026-11-22", { type: "note" }), TODAY), false);
  assert.equal(M.reviewable(item("month", "2026-11-30", { horizon: "month-task" }), TODAY), false);
  assert.equal(M.reviewable(item("trace", "2026-11-22", { isTrace: true }), TODAY), false);
});

test("movedBefore shows nothing for a task never migrated, the count from 1, and the hint from the third time", () => {
  const before = (migrations?: number) => ({ ...M.movedBefore({ migrations }) });
  assert.deepEqual(before(undefined), { count: 0, hint: false });
  assert.deepEqual(before(0), { count: 0, hint: false });
  assert.deepEqual(before(1), { count: 1, hint: false });
  assert.deepEqual(before(2), { count: 2, hint: false });
  assert.equal(M.HINT_FROM, 3);
  assert.deepEqual(before(3), { count: 3, hint: true });
  assert.deepEqual(before(7), { count: 7, hint: true });
});

test("tally counts daily, monthly, future, collection and dropped", () => {
  assert.deepEqual({ ...M.tally(["daily", "dropped", "daily", "future", "daily"]) }, { daily: 3, monthly: 0, future: 1, collection: 0, dropped: 1 });
  assert.deepEqual({ ...M.tally(["monthly", "daily", "monthly", "collection"]) }, { daily: 1, monthly: 2, future: 0, collection: 1, dropped: 0 });
  assert.deepEqual({ ...M.tally([]) }, { daily: 0, monthly: 0, future: 0, collection: 0, dropped: 0 });
});
