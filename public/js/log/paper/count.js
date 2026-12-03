/*
 * The count behind the "Migrate" header button: the size of the unified list, which is the open daily tasks of earlier days plus the entries
 * not on paper yet, each id once. It reads the server's own lists (never Nextcloud), keeps the number, and updates the button in place, so the
 * log needs no redraw. read() is the one place that fetches both lists; the sheet uses it too.
 * Needs api.js, paper/model.js, migrate/model.js and migrate/button.js.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.paper = L.paper || {};

  var total = 0;
  var latest = 0;
  var root = null;

  /** Puts the number on the header button, if the header is on screen (the select bar replaces it while selecting). */
  function show(count) {
    var node = root ? root.querySelector('[data-testid="migrate-open"]') : null;
    if (node) L.migrate.button.setCount(node, count);
  }

  /** Keeps a number and shows it on the header. */
  function set(count) {
    total = count;
    show(count);
  }

  /** Reads both lists of the unified list: { review, off }, the open daily tasks before today and the entries not on paper in the paper range. */
  function read(today) {
    var range = L.paper.model.range(today);
    return Promise.all([L.api.listOpenBefore(today), L.api.listNotOnPaper(range.from, range.to)]).then(function (lists) {
      return { review: lists[0], off: lists[1] };
    });
  }

  /** Reads the number again. Only the newest read counts, so a slow answer never overwrites a newer one. A failed read keeps the old number. */
  function refresh(today) {
    var mine = ++latest;
    return read(today).then(function (lists) {
      if (mine === latest) set(L.migrate.model.union(lists.review, lists.off, today).length);
    }, function () {});
  }

  /** Tells the module where the header lives. */
  function init(page) {
    root = page;
  }

  L.paper.count = { init: init, get: function () { return total; }, set: set, read: read, refresh: refresh };
})();
