/*
 * The count behind the Inbox header button: how many entries of the last two weeks, the coming days and the coming months are not on paper.
 * It reads the server's own list (never Nextcloud), keeps the number, and updates the button in place, so the log needs no redraw.
 * Needs api.js, paper/recent.js, paper/model.js and paper/view.js.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.paper = L.paper || {};

  var total = 0;
  var latest = 0;
  var root = null;

  /** The header on screen, if any. */
  function head() {
    return root ? root.querySelector('.paper-head') : null;
  }

  /** Puts the number on the Inbox button of the header, in place. */
  function show(count) {
    var bar = head();
    var node = bar && bar.querySelector('[data-testid="inbox-open"]');
    if (node) L.paper.view.setCount(node, count);
  }

  /** Keeps a number and shows it on the header. */
  function set(count) {
    total = count;
    show(count);
  }

  /** Reads the number again. Only the newest read counts, so a slow answer never overwrites a newer one. A failed read keeps the old number. */
  function refresh(today) {
    var mine = ++latest;
    var range = L.paper.model.range(today);
    return L.api.listNotOnPaper(range.from, range.to).then(function (entries) {
      if (mine === latest) set(entries.length);
    }, function () {});
  }

  /** Tells the module where the header lives. */
  function init(page) {
    root = page;
  }

  L.paper.count = { init: init, get: function () { return total; }, set: set, refresh: refresh };
})();
