/*
 * The earlier-moves block of a review row: under a task carried over from an earlier day, "Moved n times before" and, from the third move,
 * the hint that Monthly, Future or Drop may fit better. Needs ak-dom.js, scan/copy.js and scan/moved.js. Its look is in log-scan.css.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.scan = L.scan || {};

  /** The block of one row. Returns its node and show(), which sets the lines from the row's item (the node is hidden when there is nothing to say). */
  function build(item) {
    var copy = L.copy.scan.review;
    var count = h('p', { class: 'scan-moved', 'data-testid': 'scan-moved' });
    var hint = h('p', { class: 'scan-moved', 'data-testid': 'scan-moved-hint' }, copy.movedHint);
    var node = h('div', { class: 'scan-moved-block' }, count, hint);

    function show() {
      var before = L.scan.moved.movedBefore(item);
      node.hidden = before.count === 0;
      count.textContent = before.count ? copy.movedBefore(before.count) : '';
      hint.hidden = !before.hint;
    }
    return { node: node, show: show };
  }

  L.scan.movedView = { build: build };
})();
