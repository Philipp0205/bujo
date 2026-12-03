/*
 * Pure model of the one migration step: which entries it asks about, and the tally it ends with. No DOM, no fetch, no words.
 * Only an open task of the daily log from a day before today is asked about (whether or not it is on paper yet): not done, notes,
 * events, moved, scheduled or dropped marks, traces, the monthly calendar, month tasks or future items. Needs days.js.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.migrate = L.migrate || {};

  /** From this many earlier moves on, the review suggests Monthly, Future or Drop. */
  var HINT_FROM = 3;

  /** True for an entry the review asks about. */
  function reviewable(entry, today) {
    return !entry.isTrace && entry.type === 'task' && L.days.horizonOf(entry) === 'day' && entry.date < today;
  }

  /** The open tasks of earlier days, oldest day first and in page order within a day. */
  function open(entries, today) {
    return entries.filter(function (entry) { return reviewable(entry, today); }).sort(function (a, b) {
      return a.date < b.date ? -1 : a.date > b.date ? 1 : L.days.compare(a, b);
    });
  }

  /** The tally of a review: how many went to the daily log, a monthly log, the future log, a collection, and how many were dropped. */
  function tally(decisions) {
    var count = { daily: 0, monthly: 0, future: 0, collection: 0, dropped: 0 };
    decisions.forEach(function (decision) { count[decision] += 1; });
    return count;
  }

  /** What the review says about earlier moves of a task: how often it was migrated, and whether to suggest a better place (from the third time). */
  function movedBefore(entry) {
    var count = entry.migrations || 0;
    return { count: count, hint: count >= HINT_FROM };
  }

  L.migrate.model = { reviewable: reviewable, open: open, tally: tally, movedBefore: movedBefore, HINT_FROM: HINT_FROM };
})();
