/*
 * Render function of the not-on-paper mark: the small page mark after a title that is not on paper yet. It builds a node, it never fetches. Needs ak-dom.js, copy.js and glyph.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.paper = L.paper || {};

  /** The small page mark after a title that is not on paper yet. It sits inside the title's inked words (log view.js), so it flows with them. */
  function rowMark() {
    return h('span', { class: 'paper-off', 'data-testid': 'not-on-paper-mark', role: 'img', 'aria-label': L.copy.paper.mark, title: L.copy.paper.mark },
      L.glyph.use('g-unwritten', { width: 16, height: 16, viewBox: '0 0 16 16' }));
  }

  L.paper.view = { rowMark: rowMark };
})();
