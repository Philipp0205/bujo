import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";

const LOG_DIR = path.join(import.meta.dirname, "..", "public", "js", "log");
const TODAY = "2026-12-23";

type Row = { kind: string; ref: string; numbers: number[] };
type Page = { kind: string; ref: string; number: number; days?: string[] };
type Ref = { kind: string; ref: string };
type Order = {
  build(home: { future: Row; months: Row[]; days: Row[]; collections: Row[] }, extraDays: string[], today: string): Page[];
  step(pages: Page[], current: Ref, direction: "next" | "prev"): Page | null;
  daysOf(pages: Page[], date: string): string[];
};
type Item = { id: string; type: string; title: string; titleId: string | null; tags: string[]; time: string | null };
type State = { kind: string; date: string; titles: Array<{ id: string; date: string }>; items: Item[]; page: number; paperText: string };
type Window = {
  BujoLog: {
    pages: { order: Order };
    scan: {
      titles: { daysOf(s: State): string[]; dateOf(s: State, i: Item): string; setDate(s: State, id: string, d: string): void; groups(s: State): Array<{ title: unknown; items: Item[] }> };
      model: { checkBody(s: State): Record<string, any>; applyBody(s: State): Record<string, any>; setClock(now: () => Date): void };
      where: { farDays(s: State): Array<{ date: string; days: number }> };
      goes: { placeText(s: State): string };
    };
  };
};

/** Loads the real scripts the day title features use into one sandbox. */
function load(): Window["BujoLog"] {
  const window: Record<string, any> = {};
  const files = [["dates.js"], ["days.js"], ["tags.js"], ["copy.js"], ["scan", "copy.js"], ["pages", "model.js"], ["pages", "order.js"], ["scan", "model.js"], ["scan", "titles.js"], ["scan", "where.js"]];
  for (const file of files) vm.runInNewContext(fs.readFileSync(path.join(LOG_DIR, ...file), "utf8"), { window, document: {}, AppKit: {}, Date, JSON });
  const goes = fs.readFileSync(path.join(LOG_DIR, "scan", "goes.js"), "utf8");
  vm.runInNewContext(goes, { window, AppKit: { h: () => ({}) } });
  return (window as unknown as Window).BujoLog;
}

const row = (kind: string, ref: string, numbers: number[]): Row => ({ kind, ref, numbers });
/** Arrays made inside the vm sandbox are another realm's: copy them so deepEqual compares them by value. */
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const home = (days: Row[]) => ({ future: row("future", "future", []), months: [], days, collections: [] });
const keys = (pages: Page[]) => plain(pages.map((page) => `${page.kind}:${page.ref}`));

test("order: days that share a page number are one page, led by the earliest day", () => {
  const order = load().pages.order;
  const pages = order.build(home([row("day", "2026-12-22", [20]), row("day", "2026-12-21", [20]), row("day", "2026-12-23", [21]), row("day", "2026-12-20", [19])]), [], TODAY);
  assert.deepEqual(keys(pages), ["index:index", "day:2026-12-20", "day:2026-12-21", "day:2026-12-23", "future:future"]);
  assert.deepEqual(plain(pages[2].days), ["2026-12-21", "2026-12-22"]);
  assert.equal(pages[1].days, undefined, "a day on its own page has no day list");
});

test("order: a swipe from either side lands on the shared page once, and from its second day steps the same", () => {
  const order = load().pages.order;
  const pages = order.build(home([row("day", "2026-12-20", [19]), row("day", "2026-12-21", [20]), row("day", "2026-12-22", [20]), row("day", "2026-12-23", [21])]), [], TODAY);
  assert.equal(order.step(pages, { kind: "day", ref: "2026-12-20" }, "next")!.ref, "2026-12-21");
  assert.equal(order.step(pages, { kind: "day", ref: "2026-12-23" }, "prev")!.ref, "2026-12-21");
  assert.equal(order.step(pages, { kind: "day", ref: "2026-12-22" }, "next")!.ref, "2026-12-23", "from the second day the next page is after the shared one");
  assert.equal(order.step(pages, { kind: "day", ref: "2026-12-22" }, "prev")!.ref, "2026-12-20");
  assert.deepEqual(plain(order.daysOf(pages, "2026-12-22")), ["2026-12-21", "2026-12-22"]);
  assert.deepEqual(plain(order.daysOf(pages, "2026-12-23")), ["2026-12-23"]);
  assert.deepEqual(plain(order.daysOf(pages, "2026-01-01")), ["2026-01-01"]);
});

test("order: days with no page number never share a page", () => {
  const pages = load().pages.order.build(home([row("day", "2026-12-21", []), row("day", "2026-12-22", [])]), [], TODAY);
  assert.deepEqual(keys(pages), ["index:index", "future:future", "day:2026-12-21", "day:2026-12-22", `day:${TODAY}`]);
});

const item = (id: string, titleId: string | null): Item => ({ id, type: "task", title: `T${id}`, titleId, tags: [], time: null });
const state = (): State => ({
  kind: "daily", date: "2026-12-21", page: 1, paperText: "20",
  titles: [{ id: "l4", date: "2026-12-22" }],
  items: [item("l2", null), item("l3", null), item("l5", "l4")],
});

test("titles: the days of the page, the day of each line, and changing a heading moves its lines", () => {
  const { scan } = load();
  const review = state();
  assert.deepEqual(plain(scan.titles.daysOf(review)), ["2026-12-21", "2026-12-22"]);
  assert.equal(scan.titles.dateOf(review, review.items[0]), "2026-12-21");
  assert.equal(scan.titles.dateOf(review, review.items[2]), "2026-12-22");
  scan.titles.setDate(review, "l4", "2026-12-24");
  assert.equal(scan.titles.dateOf(review, review.items[2]), "2026-12-24");
  assert.deepEqual(plain(scan.titles.groups(review).map((group) => group.items.map((i) => i.id))), [["l2", "l3"], ["l5"]]);
});

test("bodies: only a line under a later title sends its day, and the request lists the later days", () => {
  const { scan } = load();
  const review = state();
  const body = scan.model.applyBody(review);
  assert.deepEqual(plain(body.items.map((i: any) => i.date)), [null, null, "2026-12-22"], "an undefined day is left out of the JSON");
  assert.deepEqual(plain(body.dates), ["2026-12-22"]);
  assert.equal(body.date, "2026-12-21");
  const single = { ...state(), titles: [] };
  assert.equal("dates" in scan.model.checkBody(single), false);
});

test("goes: the box names every day, and a far day is warned about by name", () => {
  const { scan } = load();
  assert.equal(scan.goes.placeText(state()), "Mon 21.12.2026 and Tue 22.12.2026");
  assert.equal(scan.goes.placeText({ ...state(), titles: [] }), "Mon 21.12.2026");
  const three = { ...state(), titles: [{ id: "l4", date: "2026-12-22" }, { id: "l6", date: "2026-12-23" }] };
  assert.equal(scan.goes.placeText(three), "Mon 21.12.2026, Tue 22.12.2026 and Wed 23.12.2026");
  scan.model.setClock(() => new Date(2026, 11, 23, 12));
  const far = { ...state(), titles: [{ id: "l4", date: "2026-02-01" }] };
  assert.deepEqual(plain(scan.where.farDays(far).map((day) => day.date)), ["2026-02-01"]);
});
