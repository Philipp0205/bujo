/*
 * Pure model of the index home: the words of a row, where a tap on it goes, and the three sections in notebook order. No DOM, no fetch.
 * A row is as GET /api/index/home answers it. Needs index/copy.js, index/model.js and index/home/copy.js.
 */
(function () {
  'use strict';

  var I = window.BujoIndex = window.BujoIndex || {};

  /** The pages a row covers as words: "" with none, "p. 18" for one, "p. 4-5" from the first to the last of a spread. */
  function pageMark(numbers) {
    var copy = I.homeCopy;
    if (!numbers.length) return '';
    var first = Math.min.apply(null, numbers);
    var last = Math.max.apply(null, numbers);
    return first === last ? copy.page(first) : copy.pages(first, last);
  }

  /** The name of a row: "Future log", "December 2026", "Mon 21.12" or a collection's name. */
  function labelOf(row) {
    if (row.kind === 'future') return I.homeCopy.futureLog;
    return I.model.labelOf({ kind: row.kind, ref: row.ref, page: 1, label: row.label });
  }

  /** Where a tap goes (the same places as the page list): { collection }, or the log view to open. */
  function targetOf(row) {
    return I.model.targetOf({ kind: row.kind, ref: row.ref, page: 1 });
  }

  /** "1 open" for a day with open tasks, else "". */
  function openText(row) {
    return row.open > 0 ? I.homeCopy.open(row.open) : '';
  }

  /** True for the row of the given day. */
  function isToday(row, today) {
    return row.kind === 'day' && row.ref === today;
  }

  /** The pages of several rows together as one mark, "p. 4-6". */
  function joinedMark(rows) {
    return pageMark([].concat.apply([], rows.map(function (item) { return item.numbers; })));
  }

  /** The month row a tap on Monthly log opens: the month of today, else the first one. */
  function currentMonth(home, today) {
    return home.months.filter(function (item) { return item.ref === today.slice(0, 7); })[0] || home.months[0];
  }

  /**
   * The four core collections of the notebook in order: Index (page 1, no target: it is this page), Future log, Monthly log and Daily log.
   * Each is { key, label, mark, target }, a tap goes to target (null stays on the index).
   */
  function coreRows(home, today) {
    var copy = I.homeCopy.core;
    var month = currentMonth(home, today);
    return [
      { key: 'index', label: copy.index, mark: I.homeCopy.page(1), target: null },
      { key: 'future', label: copy.future, mark: pageMark(home.future.numbers), target: targetOf(home.future) },
      { key: 'monthly', label: copy.monthly, mark: joinedMark(home.months), target: month ? targetOf(month) : null },
      { key: 'daily', label: copy.daily, mark: joinedMark(home.days), target: targetOf({ kind: 'day', ref: today }) }
    ];
  }

  /** The sections of the index in order: the future log with the monthly logs, the daily logs, the custom collections. */
  function sections(home) {
    var copy = I.homeCopy.sections;
    return [
      { key: 'future', title: copy.future, rows: [home.future].concat(home.months) },
      { key: 'daily', title: copy.daily, rows: home.days },
      { key: 'collections', title: copy.collections, rows: home.collections }
    ];
  }

  I.homeModel = { pageMark: pageMark, labelOf: labelOf, targetOf: targetOf, openText: openText, isToday: isToday, coreRows: coreRows, sections: sections };
})();
