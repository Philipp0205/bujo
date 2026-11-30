import assert from "node:assert/strict";
import test from "node:test";
import { paperPlace } from "../src/log/scan/paper-place.ts";
import type { Slot } from "../src/log/scan/types.ts";

const FALLBACK = "2026-11-15";
const none: Array<Slot | null> = [];

test("a daily page is kept under its day and physical page, or the fallback day", () => {
  assert.deepEqual(paperPlace({ kind: "daily", date: "2026-11-18", month: null, page: 2 }, none, FALLBACK), { kind: "day", ref: "2026-11-18", page: 2 });
  assert.deepEqual(paperPlace({ kind: "daily", date: null, month: null, page: 1 }, none, FALLBACK), { kind: "day", ref: FALLBACK, page: 1 });
});

test("the calendar and the tasks page of one month have different places", () => {
  const calendar = paperPlace({ kind: "calendar", date: null, month: "2026-12", page: 1 }, none, FALLBACK);
  const tasks = paperPlace({ kind: "month-task", date: null, month: "2026-12", page: 1 }, none, FALLBACK);
  assert.deepEqual(calendar, { kind: "month", ref: "2026-12", page: 1 });
  assert.deepEqual(tasks, { kind: "month", ref: "2026-12", page: 2 });
});

test("a future page is kept under the earliest month of its lines, and has no place without one", () => {
  const slots: Array<Slot | null> = [{ horizon: "future", date: "2027-07-31" }, null, { horizon: "future", date: "2027-04-30" }];
  assert.deepEqual(paperPlace({ kind: "future", date: null, month: null, page: 1 }, slots, FALLBACK), { kind: "future", ref: "2027-04", page: 1 });
  assert.equal(paperPlace({ kind: "future", date: null, month: null, page: 1 }, [null], FALLBACK), null);
});

test("a monthly page with no month has no place", () => {
  assert.equal(paperPlace({ kind: "calendar", date: null, month: null, page: 1 }, none, FALLBACK), null);
});
