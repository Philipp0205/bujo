/*
 * The page order of the notebook on screen, kept for the swipe, the arrows and the keys. The home read (GET /api/index/home: every page of the
 * active notebook with its number, in one call) and the days the log knows are turned into the paper order (pages/order.js) once, not per turn.
 * No DOM. Needs api.js and pages/order.js. load(today) never rejects: a failed read keeps the order it had. version() changes whenever the
 * order does, so a screen can tell its arrows are out of date.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.pages = L.pages || {};

  var held = { home: null, days: [], today: '', pages: [], signature: '', version: 0 };

  /** Builds the order again from what is held, and counts a change. */
  function rebuild() {
    if (!held.home) return;
    held.pages = L.pages.order.build(held.home, held.days, held.today);
    var signature = held.pages.map(function (page) { return L.pages.order.keyOf(page) + ':' + (page.days || []).join(','); }).join('|');
    if (signature !== held.signature) held.version += 1;
    held.signature = signature;
  }

  /** Keeps a home read (and the day it was read for) and rebuilds the order. The index calls this with what it read, so a turn needs no read of its own. */
  function take(home, today) {
    held.home = home;
    held.today = today;
    rebuild();
  }

  /** Keeps the days that have entries in the log (a day not on paper yet is still a page), and rebuilds the order when they changed. */
  function noteDays(days) {
    if (JSON.stringify(days) === JSON.stringify(held.days)) return;
    held.days = days.slice();
    rebuild();
  }

  /** Reads the home of the active notebook. Always resolves. */
  function load(today) {
    return L.api.indexHome(today).then(function (home) { take(home, today); }, function () {});
  }

  /** The page before or after a page ({ kind, ref }), or null at the ends and while no order is known. */
  function step(current, direction) {
    return L.pages.order.step(held.pages, current, direction);
  }

  /** The days the order holds (every day of a shared paper page too), so a page of a day with no entries still counts as a page. */
  function dayRefs() {
    return held.pages.filter(function (page) { return page.kind === 'day'; }).reduce(function (refs, page) { return refs.concat(page.days || [page.ref]); }, []);
  }

  /** The days of the paper page that holds a day, in date order (just the day when it shares its page with no other). */
  function daysOf(date) {
    return L.pages.order.daysOf(held.pages, date);
  }

  L.pages.walk = {
    take: take, noteDays: noteDays, load: load, step: step, dayRefs: dayRefs, daysOf: daysOf,
    version: function () { return held.version; }
  };
})();
