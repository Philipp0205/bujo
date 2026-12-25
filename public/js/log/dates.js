/*
 * Pure date helpers for the rapid log. A day is a YYYY-MM-DD string. No DOM, no fetch, no strings to show.
 * Arithmetic runs in UTC so a daylight saving change never skips or repeats a day.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};

  var BACK_DAYS = 6;
  var AHEAD_DAYS = 7;
  /** The longest range the server lists (RANGE_MAX_DAYS in src/log/validation.ts). */
  var MAX_DAYS = 200;
  /** A day further than this from today gets a warning in the scan review. */
  var FAR_DAYS = 60;

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  /** Today as the person's own calendar day, not the UTC day. */
  function todayIso(now) {
    var date = now || new Date();
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }

  function parseIso(iso) {
    var parts = iso.split('-').map(Number);
    return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  }

  /** The day n days after (or before, when negative) a given day. */
  function addDays(iso, n) {
    var date = parseIso(iso);
    date.setUTCDate(date.getUTCDate() + n);
    return date.toISOString().slice(0, 10);
  }

  /** The heading of a day: English weekday, German day and month, like "Wednesday 18.11". */
  function dayHeading(iso) {
    var weekday = parseIso(iso).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
    return weekday + ' ' + iso.slice(8, 10) + '.' + iso.slice(5, 7);
  }

  /** The short English weekday of a day, like "Wed". */
  function weekdayShort(iso) {
    return parseIso(iso).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
  }

  /** A day with its year, like "Wed 23.12.2026": for places that must not leave the year in doubt. */
  function dateWithYear(iso) {
    return weekdayShort(iso) + ' ' + iso.slice(8, 10) + '.' + iso.slice(5, 7) + '.' + iso.slice(0, 4);
  }

  /** The signed whole days from one day to another (negative when the second lies before the first). */
  function daysBetween(from, to) {
    return Math.round((parseIso(to) - parseIso(from)) / 86400000);
  }

  /** Whether a day lies far enough from today (either way) to be worth a second look. */
  function isFar(today, iso) {
    return Math.abs(daysBetween(today, iso)) > FAR_DAYS;
  }

  /** The days the log shows around today: six back, seven ahead. */
  function windowAround(today) {
    return { from: addDays(today, -BACK_DAYS), to: addDays(today, AHEAD_DAYS) };
  }

  /** The first day of the month of a day. */
  function monthStart(iso) {
    return iso.slice(0, 7) + '-01';
  }

  /** The last day of the month that lies `ahead` months after the month of a day (0 is that month itself). */
  function monthEnd(iso, ahead) {
    var parts = iso.split('-').map(Number);
    return new Date(Date.UTC(parts[0], parts[1] + ahead, 0)).toISOString().slice(0, 10);
  }

  /** Every day of a month (YYYY-MM), first to last, as YYYY-MM-DD. */
  function daysOfMonth(month) {
    var last = Number(monthEnd(month + '-01', 0).slice(8, 10));
    var days = [];
    for (var n = 1; n <= last; n += 1) days.push(month + '-' + pad(n));
    return days;
  }

  /** The weekday of a day as a number, Sunday 0 through Saturday 6. */
  function weekdayIndex(iso) {
    return parseIso(iso).getUTCDay();
  }

  /** The usual window, stretched to include one more day (a scan applied to a day outside it), within the server's range cap.
   * A day too far for the usual window to stay is read on its own: the window then starts or ends at that day. */
  function windowWith(today, extra) {
    var usual = windowAround(today);
    if (!extra) return usual;
    var from = extra < usual.from ? extra : usual.from;
    var to = extra > usual.to ? extra : usual.to;
    if (daysBetween(from, to) < MAX_DAYS) return { from: from, to: to };
    if (extra < usual.from) return { from: extra, to: addDays(extra, MAX_DAYS - 1) };
    return { from: addDays(extra, -(MAX_DAYS - 1)), to: extra };
  }

  /** The first and last day the log can load together with the usual window around today (the stretched window stays within the server's range cap). */
  function reachable(today) {
    var usual = windowAround(today);
    return { from: addDays(usual.to, -(MAX_DAYS - 1)), to: addDays(usual.from, MAX_DAYS - 1) };
  }

  /** Whether a day can be loaded together with the usual window around today. */
  function reaches(today, iso) {
    var range = reachable(today);
    return iso >= range.from && iso <= range.to;
  }

  L.dates = {
    todayIso: todayIso, parseIso: parseIso, addDays: addDays, dayHeading: dayHeading, weekdayShort: weekdayShort,
    dateWithYear: dateWithYear, daysBetween: daysBetween, isFar: isFar,
    monthStart: monthStart, monthEnd: monthEnd, daysOfMonth: daysOfMonth, weekdayIndex: weekdayIndex,
    windowAround: windowAround, windowWith: windowWith,
    reachable: reachable, reaches: reaches
  };
})();
