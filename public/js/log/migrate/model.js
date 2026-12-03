/*
 * Pure model of the unified migrate list: which entries it holds, how they group, what a row remembers, and the numbers the end summary shows.
 * No DOM, no fetch, no words. Needs days.js and paper/model.js.
 *
 * The list is the open daily tasks of days before today (any age, whether or not they are on paper yet) plus every entry that is not on
 * paper yet, each id once. Only a task gets destination choices; every other not-on-paper entry can only be written down.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.migrate = L.migrate || {};

  /** From this many earlier moves on, the review suggests Monthly, Future or Drop. */
  var HINT_FROM = 3;
  var PAGE_MAX = 9999;

  /** True for an open daily task of a day before today: the entries the migration review has always asked about. */
  function reviewable(entry, today) {
    return !entry.isTrace && entry.type === 'task' && L.days.horizonOf(entry) === 'day' && entry.date < today;
  }

  /** True for an entry that can be moved: a task. Every other type is only written down. */
  function choosable(entry) {
    return !entry.isTrace && entry.type === 'task';
  }

  /** A fresh row: the entry, whether it is not on paper yet, and what the person did with it so far (nothing). */
  function newRow(entry, off) {
    return { entry: entry, off: off, decision: null, written: false, page: null, saved: null, text: '', invalid: false, busy: false };
  }

  /** The open tasks of earlier days, oldest day first and in page order within a day. */
  function open(entries, today) {
    return entries.filter(function (entry) { return reviewable(entry, today); }).sort(function (a, b) {
      return a.date < b.date ? -1 : a.date > b.date ? 1 : L.days.compare(a, b);
    });
  }

  /** The union of the review set and the not-on-paper entries, each id once, as rows. A task in both is one row that wears the page mark. */
  function union(review, notOnPaper, today) {
    var off = {};
    notOnPaper.forEach(function (entry) { off[entry.id] = true; });
    var seen = {};
    return open(review, today).concat(notOnPaper).filter(function (entry) {
      if (seen[entry.id]) return false;
      seen[entry.id] = true;
      return true;
    }).map(function (entry) { return newRow(entry, !!off[entry.id]); });
  }

  /** The rows in groups, oldest day first: [{ date, month, rows }]. A month group is dated by its month's last day. */
  function groups(rows) {
    var byId = {};
    rows.forEach(function (row) { byId[row.entry.id] = row; });
    var entries = rows.map(function (row) { return row.entry; });
    return L.paper.model.groups(entries).map(function (group) {
      return { date: group.date, month: group.month, rows: group.entries.map(function (entry) { return byId[entry.id]; }) };
    });
  }

  /** What the review says about earlier moves of a task: how often it was migrated, and whether to suggest a better place (from the third time). */
  function movedBefore(entry) {
    var count = entry.migrations || 0;
    return { count: count, hint: count >= HINT_FROM };
  }

  /** True while a task row still waits for a decision: no destination chosen and not written down. */
  function waiting(row) {
    return choosable(row.entry) && !row.decision && !row.written;
  }

  /** True when the row shows its Page field: a decided row that is not dropped, or a row written down. */
  function showsPage(row) {
    return row.written || (!!row.decision && row.decision !== 'dropped');
  }

  /** The notebook page the entry sits on now: { kind, ref } for a day, a month log or a future log, or null (a collection has no place here). */
  function placeOf(entry) {
    if (entry.collectionId) return null;
    var horizon = L.days.horizonOf(entry);
    if (L.days.hasDay(horizon)) return { kind: 'day', ref: entry.date };
    return { kind: horizon === 'future' ? 'future' : 'month', ref: entry.date.slice(0, 7) };
  }

  /** The text of a Page field as a number: { ok: true, value } (value null when empty) or { ok: false } when it is not a whole number from 1 to 9999. */
  function parsePage(text) {
    var trimmed = String(text).trim();
    if (!trimmed) return { ok: true, value: null };
    var value = /^\d{1,4}$/.test(trimmed) ? Number(trimmed) : 0;
    return value >= 1 && value <= PAGE_MAX ? { ok: true, value: value } : { ok: false };
  }

  /** The distinct page numbers of the rows, ascending. A dropped row has none. */
  function pages(rows) {
    var seen = {};
    rows.forEach(function (row) { if (row.page && showsPage(row)) seen[row.page] = true; });
    return Object.keys(seen).map(Number).sort(function (a, b) { return a - b; });
  }

  /** The decisions made so far, one word per decided row. */
  function decisions(rows) {
    return rows.filter(function (row) { return row.decision; }).map(function (row) { return row.decision; });
  }

  /** How many rows were written down. */
  function writtenCount(rows) {
    return rows.filter(function (row) { return row.written; }).length;
  }

  /** True when the person decided or wrote anything, so the review ends with a summary. */
  function didAnything(rows) {
    return rows.some(function (row) { return row.decision || row.written; });
  }

  /** The tally of a review: how many went to the daily log, a monthly log, the future log, a collection, how many were dropped, and how many were written down. */
  function tally(decided, written) {
    var count = { daily: 0, monthly: 0, future: 0, collection: 0, dropped: 0, written: written || 0 };
    decided.forEach(function (decision) { count[decision] += 1; });
    return count;
  }

  /** The not-on-paper entries still to copy: not written down and not dropped in this review. */
  function copyable(rows) {
    return rows.filter(function (row) { return row.off && !row.written && row.decision !== 'dropped'; }).map(function (row) { return row.entry; });
  }

  L.migrate.model = {
    reviewable: reviewable, open: open, choosable: choosable, newRow: newRow, union: union, groups: groups, movedBefore: movedBefore, waiting: waiting,
    showsPage: showsPage, placeOf: placeOf, parsePage: parsePage, pages: pages, decisions: decisions, writtenCount: writtenCount,
    didAnything: didAnything, tally: tally, copyable: copyable, HINT_FROM: HINT_FROM
  };
})();
