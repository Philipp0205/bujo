import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

type Item = { include: boolean; unmatched?: boolean; movedFrom: { id: string; date: string; migrations?: number } | null };
type Page = { status: string; type: string; state: { date: string; paperText: string; items: Item[] } | null };
type Moved = {
  HINT_FROM: number;
  movedBefore(item: Item): { count: number; hint: boolean };
  destinations(pages: Page[]): Array<{ date: string; number: number | null; count: number }>;
  numbersOf(places: Array<{ number: number | null }>): number[];
  targets(places: Array<{ date: string; number: number | null; count: number }>): { pages: Array<{ date: string; number: number }>; skipped: number };
};

/** The real moved rules with the scan model (the page number field) in a page-like sandbox. */
function load(): Moved {
  const window: { BujoLog: { scan?: { moved: Moved } } } = { BujoLog: {} };
  const context = vm.createContext({ window, String, Math, Number, Array, Object, RegExp, Date, Blob: class {} });
  for (const file of ["scan/model.js", "scan/moved.js"]) vm.runInContext(readFileSync(new URL(`../public/js/log/${file}`, import.meta.url), "utf8"), context);
  return window.BujoLog.scan!.moved;
}

const moved = load();
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const carried = (migrations?: number, over: Partial<Item> = {}): Item => ({ include: true, movedFrom: { id: "a", date: "2026-11-20", ...(migrations === undefined ? {} : { migrations }) }, ...over });
const page = (items: Item[], paperText = "", status = "applied", date = "2026-11-25"): Page => ({ status, type: "log", state: { date, paperText, items } });

test("movedBefore says nothing for a line that is not carried or never migrated, the count from 1, and the hint from the third time", () => {
  assert.equal(moved.HINT_FROM, 3);
  assert.deepEqual(plain(moved.movedBefore({ include: true, movedFrom: null })), { count: 0, hint: false });
  assert.deepEqual(plain(moved.movedBefore(carried())), { count: 0, hint: false });
  assert.deepEqual(plain(moved.movedBefore(carried(1))), { count: 1, hint: false });
  assert.deepEqual(plain(moved.movedBefore(carried(2))), { count: 2, hint: false });
  assert.deepEqual(plain(moved.movedBefore(carried(3))), { count: 3, hint: true });
  assert.deepEqual(plain(moved.movedBefore(carried(7))), { count: 7, hint: true });
});

test("a line the person un-matched is not carried, so it shows no count", () => {
  assert.deepEqual(plain(moved.movedBefore(carried(4, { unmatched: true }))), { count: 0, hint: false });
});

test("destinations lists the applied pages that took carried tasks, with their notebook number and how many", () => {
  const pages = [
    page([carried(1), carried(0), { include: true, movedFrom: null }], "12"),
    page([carried(2, { include: false })], "13"),
    page([carried()], "", "applied", "2026-11-26"),
    page([carried()], "14", "skipped"),
    page([{ include: true, movedFrom: null }], "15"),
  ];
  assert.deepEqual(plain(moved.destinations(pages)), [
    { date: "2026-11-25", number: 12, count: 2 },
    { date: "2026-11-26", number: null, count: 1 },
  ]);
});

test("numbersOf gives the notebook numbers once each, ascending", () => {
  assert.deepEqual(plain(moved.numbersOf([{ number: 14 }, { number: null }, { number: 12 }, { number: 14 }])), [12, 14]);
});

test("targets keeps the places with a page number as pages to rescan in order, and counts the ones without a number as skipped", () => {
  const places = [
    { date: "2026-11-25", number: 12, count: 2 },
    { date: "2026-11-26", number: null, count: 1 },
    { date: "2026-11-27", number: 14, count: 1 },
    { date: "2026-11-25", number: 12, count: 1 },
  ];
  assert.deepEqual(plain(moved.targets(places)), { pages: [{ date: "2026-11-25", number: 12 }, { date: "2026-11-27", number: 14 }], skipped: 1 });
  assert.deepEqual(plain(moved.targets([{ date: "2026-11-26", number: null, count: 1 }])), { pages: [], skipped: 1 });
  assert.deepEqual(plain(moved.targets([])), { pages: [], skipped: 0 });
});
