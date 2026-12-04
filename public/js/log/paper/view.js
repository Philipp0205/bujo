/*
 * Render functions of the Inbox entry points: the small page mark after a title that is not on paper yet, and the header button with
 * the count. They build nodes and call back, they never fetch. Needs ak-dom.js, copy.js and glyph.js.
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

  /** The header button that opens the Inbox: always there, with the count while something is left to write down. */
  function control(count, onOpen) {
    var button = h('button', { class: 'paper-todo', type: 'button', 'data-testid': 'inbox-open', onclick: onOpen });
    setCount(button, count);
    return button;
  }

  /** Shows the count on a button that exists. */
  function setCount(button, count) {
    button.textContent = count ? L.copy.paper.open + ' ' + count : L.copy.paper.open;
    button.setAttribute('aria-label', L.copy.paper.openLabel(count));
    button.setAttribute('data-count', String(count));
  }

  L.paper.view = { rowMark: rowMark, control: control, setCount: setCount };
})();
