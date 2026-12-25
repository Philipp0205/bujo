/*
 * Pure model of the page order of a notebook: every page the app can show, in the order the pages sit in the paper notebook, and the step from
 * one page to the next or the previous. No DOM, no fetch, no strings to show. Needs dates.js, days.js and pages/model.js.
 * A page is { kind: 'index' | 'future' | 'month' | 'day' | 'collection', ref, number, label?, days? }; number is 0 while the page is not on paper yet.
 * Days that share one page number are one page: the earliest leads it and `days` lists them all (date order).
 * The index is first. Numbered pages follow by page number (a tie goes future, month, day, collection, then ref). Pages with no number come
 * after them, future first, then months, days (by date, today among them) and collections. Only pages the app can open are kept: a month
 * outside the six the Month view reads and a day outside what the log can load are left out.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.pages = L.pages || {};

  var RANK = { future: 0, month: 1, day: 2, collection: 3 };
  var MONTHS_SHOWN = 6;

  /** The unique key of a page: its kind and ref. */
  function keyOf(page) {
    return page.kind + ':' + page.ref;
  }

  /** The page of a home row: it sits at the first of its numbers (0 when it has none). */
  function pageOf(row, at) {
    var numbers = (row.numbers || []).filter(function (n) { return n > 0; });
    return { kind: row.kind, ref: row.ref, number: numbers.length ? Math.min.apply(null, numbers) : 0, label: row.label, at: at };
  }

  /** The rows of the home, in one list: the future log, the months, the days and the collections. */
  function rowsOf(home) {
    return [home.future].concat(home.months || [], home.days || [], home.collections || []).filter(Boolean);
  }

  /** Whether the app can open a page: a month of the six the Month view reads, a day the log can load; the rest always. */
  function openable(page, today) {
    if (page.kind === 'month') return L.pages.model.shiftMonth(L.pages.model.monthOf(today), MONTHS_SHOWN - 1) >= page.ref && page.ref >= L.pages.model.monthOf(today);
    if (page.kind === 'day') return L.dates.reaches(today, page.ref);
    return true;
  }

  /** Orders two pages of the same group (both numbered, or both not): by number when numbered, then kind rank, then ref, then the order they came in. */
  function compare(a, b) {
    if (a.number !== b.number) return a.number - b.number;
    if (RANK[a.kind] !== RANK[b.kind]) return RANK[a.kind] - RANK[b.kind];
    if (a.kind === 'collection') return a.at - b.at;
    return a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0;
  }

  /** A page without its sort helper. A day page that holds several days (one paper page) keeps the list of them. */
  function plain(page) {
    var out = { kind: page.kind, ref: page.ref, number: page.number };
    if (page.label) out.label = page.label;
    if (page.days && page.days.length > 1) out.days = page.days;
    return out;
  }

  /**
   * One paper page that holds several days (the same page number on more than one day) is one page of the notebook: the earliest day leads it and
   * carries the list of days in `days`. Days with no number never share a page. Other kinds are left as they are.
   */
  function mergeShared(pages) {
    var leaders = {};
    var kept = pages.filter(function (page) {
      if (page.kind !== 'day' || page.number === 0) return true;
      var lead = leaders[page.number];
      if (lead) { lead.days.push(page.ref); return false; }
      page.days = [page.ref];
      leaders[page.number] = page;
      return true;
    });
    kept.forEach(function (page) {
      if (!page.days) return;
      page.days.sort();
      page.ref = page.days[0];
    });
    return kept;
  }

  /** The days the home does not list (days with entries in the log, and today) as pages with no number, each once. */
  function extraDays(listed, days, today) {
    var seen = {};
    listed.forEach(function (page) { if (page.kind === 'day') seen[page.ref] = true; });
    return days.concat([today]).filter(function (day) {
      if (seen[day]) return false;
      seen[day] = true;
      return true;
    }).map(function (day, at) { return { kind: 'day', ref: day, number: 0, at: at }; });
  }

  /** Every page of the notebook in paper order, the index first. home is GET /api/index/home, days the other days the log knows, today a day. */
  function build(home, days, today) {
    var listed = rowsOf(home).map(pageOf);
    var all = mergeShared(listed.concat(extraDays(listed, days || [], today)).filter(function (page) { return openable(page, today); }));
    var numbered = all.filter(function (page) { return page.number > 0; }).sort(compare);
    var loose = all.filter(function (page) { return page.number === 0; }).sort(compare);
    return [{ kind: 'index', ref: 'index', number: 1 }].concat(numbered.concat(loose).map(plain));
  }

  /** The position of a page in the order: the page itself, or for a day the page that holds it among its days. -1 when the notebook does not hold it. */
  function indexOf(pages, current) {
    return pages.findIndex(function (page) {
      if (keyOf(page) === keyOf(current)) return true;
      return page.kind === 'day' && current.kind === 'day' && (page.days || []).indexOf(current.ref) >= 0;
    });
  }

  /** The page before or after the current one ({ kind, ref }), or null at the first or last page, or when the notebook does not hold the current page. A day on a shared paper page steps from that page. */
  function step(pages, current, direction) {
    var at = indexOf(pages, current);
    if (at < 0) return null;
    return pages[at + (direction === 'next' ? 1 : -1)] || null;
  }

  /** The days of the paper page that holds a day, in date order: just the day when it shares its page with no other. */
  function daysOf(pages, date) {
    var at = indexOf(pages, { kind: 'day', ref: date });
    return at >= 0 && pages[at].days ? pages[at].days : [date];
  }

  L.pages.order = { build: build, step: step, keyOf: keyOf, daysOf: daysOf };
})();
