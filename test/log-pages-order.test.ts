import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";

const PUBLIC_DIR = path.join(import.meta.dirname, "..", "public");
const TODAY = "2026-11-22";

type Row = { kind: string; ref: string; label?: string; numbers: number[] };
type Home = { future: Row; months: Row[]; days: Row[]; collections: Row[] };
type Page = { kind: string; ref: string; number: number; label?: string };
type Order = {
  build(home: Home, extraDays: string[], today: string): Page[];
  step(pages: Page[], current: { kind: string; ref: string }, direction: "next" | "prev"): Page | null;
  keyOf(page: { kind: string; ref: string }): string;
};

/** Loads dates.js, days.js, pages/model.js and pages/order.js into one sandbox and returns the order model. */
function loadOrder(): Order {
  const window: Record<string, any> = {};
  for (const file of [["dates.js"], ["days.js"], ["pages", "model.js"], ["pages", "order.js"]]) {
    vm.runInNewContext(fs.readFileSync(path.join(PUBLIC_DIR, "js", "log", ...file), "utf8"), { window });
  }
  return window.BujoLog.pages.order;
}

const row = (kind: string, ref: string, numbers: number[], label?: string): Row => ({ kind, ref, numbers, ...(label ? { label } : {}) });
const emptyHome = (): Home => ({ future: row("future", "future", []), months: [], days: [], collections: [] });
const keys = (order: Order, pages: Page[]): string[] => [...pages.map((page) => order.keyOf(page))];

test("order: the index is first, then future, month, day and collection pages interleave by page number", () => {
  const order = loadOrder();
  const home: Home = {
    future: row("future", "future", [4]),
    months: [row("month", "2026-11", [3])],
    days: [row("day", "2026-11-20", [2]), row("day", "2026-11-21", [6]), row("day", TODAY, [])],
    collections: [row("collection", "c1", [5], "Books"), row("collection", "c2", [7], "Trips")],
  };
  assert.deepEqual(keys(order, order.build(home, [], TODAY)), [
    "index:index", "day:2026-11-20", "month:2026-11", "future:future", "collection:c1", "day:2026-11-21", "collection:c2", `day:${TODAY}`,
  ]);
});

test("order: a page that spans several numbers sits at its first one", () => {
  const order = loadOrder();
  const home = emptyHome();
  home.days = [row("day", "2026-11-20", [9, 10]), row("day", "2026-11-21", [11]), row("day", TODAY, [])];
  home.collections = [row("collection", "c1", [12, 5], "Books")];
  const pages = order.build(home, [], TODAY);
  assert.deepEqual(keys(order, pages), ["index:index", "collection:c1", "day:2026-11-20", "day:2026-11-21", "future:future", `day:${TODAY}`]);
  assert.equal(pages.find((page) => page.ref === "c1")!.number, 5);
});

test("order: pages without a number follow the numbered ones, by kind then date, and today is never lost", () => {
  const order = loadOrder();
  const home: Home = {
    future: row("future", "future", []),
    months: [row("month", "2026-12", []), row("month", "2026-11", [8])],
    days: [row("day", "2026-11-23", []), row("day", TODAY, []), row("day", "2026-11-19", [3])],
    collections: [row("collection", "c9", [], "Loose")],
  };
  assert.deepEqual(keys(order, order.build(home, [], TODAY)), [
    "index:index", "day:2026-11-19", "month:2026-11", "future:future", "month:2026-12", `day:${TODAY}`, "day:2026-11-23", "collection:c9",
  ]);
});

test("order: today is added when the notebook does not list it, and an extra day joins once", () => {
  const order = loadOrder();
  const home = emptyHome();
  home.days = [row("day", "2026-11-20", [4])];
  const found = keys(order, order.build(home, ["2026-11-20", "2026-11-18"], TODAY));
  assert.deepEqual(found, ["index:index", "day:2026-11-20", "future:future", "day:2026-11-18", `day:${TODAY}`]);
});

test("order: a month the app cannot show (before this month or past the sixth) is left out", () => {
  const order = loadOrder();
  const home = emptyHome();
  home.months = [row("month", "2026-10", [5]), row("month", "2026-11", [6]), row("month", "2027-04", [7]), row("month", "2027-05", [8])];
  const months = keys(order, order.build(home, [], TODAY)).filter((key) => key.startsWith("month:"));
  assert.deepEqual(months, ["month:2026-11", "month:2027-04"]);
});

test("order: a day the log cannot load around today is left out", () => {
  const order = loadOrder();
  const home = emptyHome();
  home.days = [row("day", "2025-01-05", [4]), row("day", "2026-11-20", [5])];
  const days = keys(order, order.build(home, [], TODAY)).filter((key) => key.startsWith("day:"));
  assert.deepEqual(days, ["day:2026-11-20", `day:${TODAY}`]);
});

test("order: step walks to the next and previous page across kinds, and stops at both ends", () => {
  const order = loadOrder();
  const home: Home = {
    future: row("future", "future", [3]),
    months: [row("month", "2026-11", [2])],
    days: [row("day", TODAY, [4])],
    collections: [],
  };
  const pages = order.build(home, [], TODAY);
  const at = (kind: string, ref: string) => ({ kind, ref });
  assert.equal(order.step(pages, at("day", TODAY), "prev")!.kind, "future");
  assert.equal(order.step(pages, at("future", "future"), "prev")!.kind, "month");
  assert.equal(order.step(pages, at("month", "2026-11"), "prev")!.kind, "index");
  assert.equal(order.step(pages, at("index", "index"), "prev"), null);
  assert.equal(order.step(pages, at("index", "index"), "next")!.kind, "month");
  assert.equal(order.step(pages, at("day", TODAY), "next"), null);
});

test("order: step from a page the notebook does not hold finds nothing", () => {
  const order = loadOrder();
  const pages = order.build(emptyHome(), [], TODAY);
  assert.equal(order.step(pages, { kind: "collection", ref: "gone" }, "next"), null);
});

test("order: another notebook has its own sequence", () => {
  const order = loadOrder();
  const first = emptyHome();
  first.collections = [row("collection", "a", [2], "A")];
  const second = emptyHome();
  second.collections = [row("collection", "b", [2], "B")];
  assert.ok(keys(order, order.build(first, [], TODAY)).includes("collection:a"));
  assert.ok(!keys(order, order.build(second, [], TODAY)).includes("collection:a"));
  assert.equal(order.step(order.build(second, [], TODAY), { kind: "index", ref: "index" }, "next")!.ref, "b");
});
