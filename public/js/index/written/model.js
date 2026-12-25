/*
 * Pure model of the handwritten index: the page numbers an entry names, which of them the app knows (a scanned page or a collection),
 * and the view (Index or Pages) the phone remembers. No DOM, no fetch. Needs index/home/model.js for the row targets.
 */
(function () {
  'use strict';

  var I = window.BujoIndex = window.BujoIndex || {};
  var VIEW_KEY = 'bujo.index.view';
  var VIEWS = ['index', 'pages'];
  var RANGE_MAX = 60;

  /** The page numbers a text names, in the order written: "12" is [12], "14-15" is [14, 15], "20, 23" is [20, 23]. */
  function numbersOf(pages) {
    var out = [];
    String(pages || '').split(',').forEach(function (part) {
      var ends = part.split('-').map(function (text) { return parseInt(text, 10); });
      if (isNaN(ends[0])) return;
      var last = ends.length > 1 && !isNaN(ends[1]) && ends[1] >= ends[0] && ends[1] - ends[0] < RANGE_MAX ? ends[1] : ends[0];
      for (var number = ends[0]; number <= last; number++) out.push(number);
    });
    return out;
  }

  /** Which row of GET /api/index/home covers each page number the app knows: { 12: row, ... }. */
  function lookup(home) {
    var rows = [home.future].concat(home.months, home.days, home.collections);
    var map = {};
    rows.forEach(function (row) {
      if (!row) return;
      row.numbers.forEach(function (number) { if (!map[number]) map[number] = row; });
    });
    return map;
  }

  /** Where a tap on an entry goes: { row, number } of the first named page the app knows, or null when none is known. */
  function openTarget(entry, known) {
    var numbers = numbersOf(entry.pages);
    for (var i = 0; i < numbers.length; i++) {
      if (known[numbers[i]]) return { row: known[numbers[i]], number: numbers[i] };
    }
    return null;
  }

  /** The view the phone remembers ('index' when none, or an unknown word). The storage is localStorage unless one is given. */
  function readView(storage) {
    try {
      var value = (storage || window.localStorage).getItem(VIEW_KEY);
      return VIEWS.indexOf(value) >= 0 ? value : 'index';
    } catch (error) {
      return 'index';
    }
  }

  /** Remembers the view on the phone. A phone that cannot store it just forgets. */
  function writeView(view, storage) {
    try { (storage || window.localStorage).setItem(VIEW_KEY, view); } catch (error) { /* forgotten */ }
  }

  I.writtenModel = { numbersOf: numbersOf, lookup: lookup, openTarget: openTarget, readView: readView, writeView: writeView, VIEWS: VIEWS };
})();
