/*
 * Pure model of the "goes to" box of the scan review: whether the target day is far from today and whether the page number fits the
 * notebook so far. No DOM, no strings to show. Needs dates.js and scan/model.js.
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

  /** { last } when the typed page number lies well past the last known notebook page, else null (no number or no known pages says nothing). */
  function pageOff(state) {
    var number = L.scan.model.paperNumberOf(state).value;
    var known = state.knownPages || [];
    if (number === null || !known.length) return null;
    var last = Math.max.apply(null, known);
    return number > last + PAGE_JUMP ? { last: last } : null;
  }

  L.scan.where = { farOf: farOf, pageOff: pageOff };
})();
