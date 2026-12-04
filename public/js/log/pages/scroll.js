/*
 * Keeps the place in a long page across a redraw. The log draws its whole page again after every change. The sheet (#log) is the scroller,
 * so its scroll offset is read before the redraw and put back after it (not after a page turn or a view switch, which start at the top).
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.pages = L.pages || {};

  /** The scroll offset and the day of the page on screen, read before it is replaced. Null when there is no page body yet. */
  function capture(root) {
    var body = root.querySelector('.page-body');
    return body ? { date: body.getAttribute('data-date'), top: root.scrollTop } : null;
  }

  /** Puts the offset back on the sheet when the new page shows the same day and no turn happened; any other page starts at the top. */
  function restore(root, seen, turned) {
    var body = root.querySelector('.page-body');
    var same = !!seen && !!body && !turned && body.getAttribute('data-date') === seen.date;
    root.scrollTop = same ? seen.top : 0;
  }

  L.pages.scroll = { capture: capture, restore: restore };
})();
