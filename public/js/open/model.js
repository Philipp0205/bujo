/*
 * Pure model of the Open tab: how the open entries group by age, and what mark a row carries. No DOM, no fetch, no words.
 * An entry is Today, Yesterday, This week (two to six days back) or Older, by its date. Needs nothing; the dates are plain YYYY-MM-DD.
 */
(function () {
  'use strict';

  var O = window.BujoOpen = window.BujoOpen || {};

  var DAY_MS = 86400000;
  var WEEK_DAYS = 6;
  var ORDER = ['today', 'yesterday', 'week', 'older'];

  /** Whole days from a date up to today (negative for a date after today). */
  function daysAgo(date, today) {
    return Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(date + 'T00:00:00Z')) / DAY_MS);
  }

  /** The group an entry of this date falls in. A day after today counts as Today. */
  function groupOf(date, today) {
    var ago = daysAgo(date, today);
    if (ago <= 0) return 'today';
    if (ago === 1) return 'yesterday';
    return ago <= WEEK_DAYS ? 'week' : 'older';
  }

  /** The groups that hold entries, newest first: [{ key, entries }]. Inside a group the entries keep the order given (oldest day first). */
  function groups(entries, today) {
    var by = {};
    entries.forEach(function (entry) { (by[groupOf(entry.date, today)] = by[groupOf(entry.date, today)] || []).push(entry); });
    return ORDER.filter(function (key) { return by[key]; }).map(function (key) { return { key: key, entries: by[key] }; });
  }

  /** What a row says about where the entry is: { inbox: true } while it is not on paper, else { number } (the notebook page, 0 when unknown) and its date. */
  function placeOf(entry, numberOfDay) {
    if (!entry.onPaper) return { inbox: true, number: 0, date: entry.date };
    return { inbox: false, number: numberOfDay(entry.date), date: entry.date };
  }

  O.model = { groups: groups, groupOf: groupOf, daysAgo: daysAgo, placeOf: placeOf, ORDER: ORDER };
})();
