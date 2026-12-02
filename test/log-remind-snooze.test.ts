import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

type Snooze = {
  MAX_DAYS: number;
  nextMonth(today: string): string;
  earliest(today: string): string;
  latest(today: string): string;
  inBounds(day: string, today: string): boolean;
  isDue(snoozed: string, today: string): boolean;
};

/** The real remind/snooze.js in a page-like sandbox. */
function load(): Snooze {
  const window: { BujoLog?: { remind: { snooze: Snooze } } } = {};
  const context = vm.createContext({ window, String, Number, Date });
  vm.runInContext(readFileSync(new URL("../public/js/log/remind/snooze.js", import.meta.url), "utf8"), context);
  return window.BujoLog!.remind.snooze;
}

const snooze = load();

test("next month is the 1st of the next month, across a year end too", () => {
  assert.equal(snooze.nextMonth("2026-11-15"), "2026-12-01");
  assert.equal(snooze.nextMonth("2026-12-31"), "2027-01-01");
  assert.equal(snooze.nextMonth("2026-01-31"), "2026-02-01");
  assert.equal(snooze.nextMonth("2026-12-01"), "2027-01-01");
});

test("the bounds run from tomorrow to 90 days ahead", () => {
  assert.equal(snooze.MAX_DAYS, 90);
  assert.equal(snooze.earliest("2026-11-30"), "2026-12-01");
  assert.equal(snooze.latest("2026-11-15"), "2027-02-13");
  assert.equal(snooze.latest("2026-12-02"), "2027-03-02");
});

test("a day is in bounds from tomorrow through the 90th day, and not outside", () => {
  assert.equal(snooze.inBounds("2026-11-15", "2026-11-15"), false, "today");
  assert.equal(snooze.inBounds("2026-11-14", "2026-11-15"), false, "yesterday");
  assert.equal(snooze.inBounds("2026-11-16", "2026-11-15"), true, "tomorrow");
  assert.equal(snooze.inBounds("2027-02-13", "2026-11-15"), true, "day 90");
  assert.equal(snooze.inBounds("2027-02-14", "2026-11-15"), false, "day 91");
});

test("something that is not a real day is out of bounds", () => {
  for (const day of ["", "tomorrow", "2026-02-30", "2026-13-01", "2026-1-5", "20261201"]) {
    assert.equal(snooze.inBounds(day, "2026-11-15"), false, day);
  }
});

test("a snoozed reminder is due on its day and after, not before", () => {
  assert.equal(snooze.isDue("2026-12-01", "2026-11-30"), false);
  assert.equal(snooze.isDue("2026-12-01", "2026-12-01"), true);
  assert.equal(snooze.isDue("2026-12-01", "2027-01-20"), true);
});

test("a stored value that is no real day, or beyond 90 days, is due at once", () => {
  assert.equal(snooze.isDue("later", "2026-11-15"), true);
  assert.equal(snooze.isDue("2027-02-14", "2026-11-15"), true);
  assert.equal(snooze.isDue("2027-02-13", "2026-11-15"), false);
});
