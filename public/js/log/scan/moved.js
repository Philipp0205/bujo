/*
 * Pure rules for tasks a scan carries over from earlier days: how often a carried task was migrated before (the review says so, and from the
 * third time hints at a better place), and where the carried tasks of an applied batch went (the summary after the apply). No DOM, no fetch,
 * no strings. A page is { status, type, state }, as in scan/batch.js. Needs scan/model.js (the page number field).
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.scan = L.scan || {};

  /** From this many earlier moves on, the review suggests Monthly, Future or Drop. */
  var HINT_FROM = 3;

  /** What the review says about earlier moves of a carried line: how often it was migrated, and whether to suggest a better place. */
  function movedBefore(item) {
    var count = !item.unmatched && item.movedFrom && item.movedFrom.migrations ? item.movedFrom.migrations : 0;
    return { count: count, hint: count >= HINT_FROM };
  }

  /** The kept lines of a review that move an open task of an earlier day onto this page. */
  function carriedOf(state) {
    return state.items.filter(function (item) { return item.include && item.movedFrom && !item.unmatched; });
  }

  /** The places the carried tasks of the applied log pages went to: [{ date, number, count }], one per page, in batch order. */
  function destinations(pages) {
    return pages.filter(function (page) { return page.status === 'applied' && page.type === 'log' && page.state; }).map(function (page) {
      return { date: page.state.date, number: L.scan.model.paperNumberOf(page.state).value, count: carriedOf(page.state).length };
    }).filter(function (place) { return place.count > 0; });
  }

  /** The notebook numbers of some places, each once, ascending (places without a number are left out). */
  function numbersOf(places) {
    var numbers = places.map(function (place) { return place.number; }).filter(function (number) { return number !== null; });
    return numbers.filter(function (number, at) { return numbers.indexOf(number) === at; }).sort(function (a, b) { return a - b; });
  }

  /** The pages a rescan can open: { pages: [{ date, number }], skipped }. A page is targeted by its notebook number (and its day, for a daily page); a place
   * with no number yet cannot be, so it is counted as skipped. The same page is listed once. */
  function targets(places) {
    var pages = [];
    places.forEach(function (place) {
      var known = place.number !== null && pages.some(function (page) { return page.date === place.date && page.number === place.number; });
      if (place.number !== null && !known) pages.push({ date: place.date, number: place.number });
    });
    return { pages: pages, skipped: places.filter(function (place) { return place.number === null; }).length };
  }

  L.scan.moved = { HINT_FROM: HINT_FROM, movedBefore: movedBefore, destinations: destinations, numbersOf: numbersOf, targets: targets };
})();
