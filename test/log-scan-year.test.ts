import assert from "node:assert/strict";
import test from "node:test";
import { parseHeaderDate } from "../src/log/scan/header.ts";
import { parsePage } from "../src/log/scan/parse.ts";
import { monthOfPage } from "../src/log/scan/future.ts";
import { nearestMonthYear, nearestYearOf, yearlessDate } from "../src/log/scan/year.ts";
import { line } from "./fake-ocr.ts";

test("yearless: the year nearest to the reference wins, at both ends of the year", () => {
  assert.equal(yearlessDate(12, 21, "2027-01-01"), "2026-12-21", "December scanned on New Year's Day is last year's");
  assert.equal(yearlessDate(1, 2, "2026-12-31"), "2027-01-02", "January scanned on New Year's Eve is next year's");
  assert.equal(yearlessDate(12, 21, "2026-12-31"), "2026-12-21");
  assert.equal(yearlessDate(1, 5, "2027-01-01"), "2027-01-05");
  assert.equal(yearlessDate(6, 30, "2027-01-01"), "2027-06-30", "just under 6 months ahead stays in the reference year");
  assert.equal(yearlessDate(7, 5, "2027-01-01"), "2026-07-05", "about 6 months back stays in the past year");
  assert.equal(yearlessDate(2, 29, "2027-01-01"), "2028-02-29", "a leap day lands in the nearest leap year");
  assert.equal(yearlessDate(2, 30, "2027-01-01"), null);
});

test("yearless: an explicit year is kept and only a far one is pulled to the reference", () => {
  assert.equal(parseHeaderDate("21.12.2026", "2027-01-01"), "2026-12-21");
  assert.equal(parseHeaderDate("1.1.2027", "2026-12-31"), "2027-01-01");
  assert.equal(nearestYearOf("2025-11-15", "2026-11-20"), "2026-11-15");
});

test("new year: a month page with no year resolves through the shared helper", () => {
  const dec = { index: 0, type: "month" as const, month: 12, year: null };
  const jan = { index: 0, type: "month" as const, month: 1, year: null };
  assert.equal(monthOfPage(dec, null, "2027-01-01"), "2026-12");
  assert.equal(monthOfPage(jan, null, "2026-12-31"), "2027-01");
  assert.equal(monthOfPage(dec, null, "2026-12-31"), "2026-12");
  assert.equal(monthOfPage(jan, null, "2027-01-01"), "2027-01");
  assert.equal(monthOfPage({ ...dec, year: 2025 }, null, "2027-01-01"), "2025-12", "a written year is kept");
  assert.equal(nearestMonthYear(12, "2027-01-01"), 2026);
  assert.equal(nearestMonthYear(1, "2026-12-31"), 2027);
});

test("new year: day titles of a calendar at 2027-01-01 keep last December", () => {
  const page = parsePage([line("none", "Dezember"), line("•", "A")], "2027-01-01", "calendar");
  assert.equal(page.month, "2026-12");
});

test("new year: scanned on 2027-01-01, a December day title is 2026", () => {
  assert.equal(parseHeaderDate("Mon 21.12", "2027-01-01"), "2026-12-21");
  const page = parsePage([line("none", "Mon 21.12"), line("•", "A"), line("none", "Tue 22.12"), line("•", "B")], "2027-01-01");
  assert.deepEqual(page.titles.map((title) => title.date), ["2026-12-21", "2026-12-22"]);
  assert.deepEqual(page.lines.map((item) => item.date), ["2026-12-21", "2026-12-22"]);
});

test("new year: scanned on 2026-12-31, December stays 2026 and a January title is 2027", () => {
  assert.equal(parseHeaderDate("Mon 21.12", "2026-12-31"), "2026-12-21");
  const page = parsePage([line("none", "Thu 31.12"), line("•", "A"), line("none", "Fri 1.1"), line("•", "B")], "2026-12-31");
  assert.deepEqual(page.titles.map((title) => title.date), ["2026-12-31", "2027-01-01"]);
});
