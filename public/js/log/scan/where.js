/*
 * Pure model of the "goes to" box of the scan review: whether the target day is far from today and whether the page number fits the
 * notebook so far. No DOM, no strings to show. Needs dates.js, scan/model.js and scan/titles.js.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.scan = L.scan || {};

  /** A page number this many pages past the last known page is flagged as not fitting. */
  var PAGE_JUMP = 5;

  /** { days } (signed, from today) when a daily review is dated far from today, else null. Only a daily page has a day to doubt. */
  function farOf(state) {
    if (state.kind !== 'daily') return null;
    var today = L.scan.model.today();
    return L.dates.isFar(today, state.date) ? { days: L.dates.daysBetween(today, state.date) } : null;
  }

  /** The far days of a daily review, one { date, days } for each day of the page that is dated far from today (the doubt applies to each day). */
  function farDays(state) {
    if (state.kind !== 'daily') return [];
    return L.scan.titles.daysOf(state).map(function (date) {
      var far = farOf({ kind: 'daily', date: date });
      return far ? { date: date, days: far.days } : null;
    }).filter(Boolean);
  }

  /** { last } when the typed page number lies well past the last known notebook page, else null (no number or no known pages says nothing). */
  function pageOff(state) {
    var number = L.scan.model.paperNumberOf(state).value;
    var known = state.knownPages || [];
    if (number === null || !known.length) return null;
    var last = Math.max.apply(null, known);
    return number > last + PAGE_JUMP ? { last: last } : null;
  }

  L.scan.where = { farOf: farOf, farDays: farDays, pageOff: pageOff };
})();
