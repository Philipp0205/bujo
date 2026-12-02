/*
 * The date maths of a reminder snooze, pure: a snooze is one day (YYYY-MM-DD), at the earliest tomorrow and at most 90 days from today.
 * No DOM, no storage, no strings to show. Arithmetic runs in UTC so a daylight saving change never shifts a day.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.remind = L.remind || {};

  /** The furthest a reminder can be postponed, in days. */
  var MAX_DAYS = 90;
  var DAY_MS = 24 * 60 * 60 * 1000;

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  /** The day as a UTC date, or null when it is not a real YYYY-MM-DD day. */
  function parse(day) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day))) return null;
    var parts = day.split('-').map(Number);
    var date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    return date.toISOString().slice(0, 10) === day ? date : null;
  }

  /** The day n days after a day. */
  function addDays(day, n) {
    return new Date(parse(day).getTime() + n * DAY_MS).toISOString().slice(0, 10);
  }

  /** The first day of the month after the one a day is in. */
  function nextMonth(today) {
    var parts = today.split('-').map(Number);
    return parts[1] === 12 ? (parts[0] + 1) + '-01-01' : parts[0] + '-' + pad(parts[1] + 1) + '-01';
  }

  /** The earliest day a snooze can end on: tomorrow. */
  function earliest(today) {
    return addDays(today, 1);
  }

  /** The latest day a snooze can end on: 90 days from today. */
  function latest(today) {
    return addDays(today, MAX_DAYS);
  }

  /** True when a day is a real day between tomorrow and 90 days from today, both included. */
  function inBounds(day, today) {
    return !!parse(day) && day >= earliest(today) && day <= latest(today);
  }

  /** True when a snoozed reminder is due again: today is the snoozed day or later. A stored value that is no real day, or lies beyond the 90 day maximum, never holds a reminder back. */
  function isDue(snoozed, today) {
    if (!parse(snoozed) || snoozed > latest(today)) return true;
    return today >= snoozed;
  }

  L.remind.snooze = { MAX_DAYS: MAX_DAYS, nextMonth: nextMonth, earliest: earliest, latest: latest, inBounds: inBounds, isDue: isDue };
})();
