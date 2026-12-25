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

  /** The Index row: the front page itself, page 1. A tap on it stays here. */
  function indexRow() {
    return { label: I.homeCopy.index, mark: I.homeCopy.page(1) };
  }

  /**
   * The sections after the Index row, one per core collection and then the custom collections. The Future log section has no rows: its own
   * row (head) is the heading, so the words appear once. The Monthly and Daily log sections list their pages, and stay when they are empty.
   */
  function sections(home) {
    var copy = I.homeCopy.sections;
    return [
      { key: 'future', title: copy.future, head: home.future, rows: [] },
      { key: 'monthly', title: copy.monthly, rows: home.months },
      { key: 'daily', title: copy.daily, rows: home.days },
      { key: 'collections', title: copy.collections, rows: home.collections }
    ];
  }

  I.homeModel = { pageMark: pageMark, labelOf: labelOf, targetOf: targetOf, openText: openText, isToday: isToday, indexRow: indexRow, sections: sections };
})();
