/*
 * The notebook frame of the log: the cover edges, the strips of page edges and the page shadow around the sheet, and the ribbon of today.
 * They are drawings only (aria-hidden, no touches). nodes({ ribbon }) gives the nodes the log puts in front of its page. Needs ak-dom.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};

  /** One strip of the frame, named for its test id. */
  function strip(name) {
    return h('div', { class: 'frame-' + name, 'data-testid': 'frame-' + name, 'aria-hidden': 'true' });
  }

  /** The frame: a cover edge and a strip of page edges on each side, and the shadow the page casts. It stays fixed while the sheet scrolls. */
  function frame() {
    return h('div', { class: 'notebook-frame', 'data-testid': 'notebook-frame', 'aria-hidden': 'true' },
      strip('cover-left'), strip('edges-left'), strip('cover-right'), strip('edges-right'), h('div', { class: 'frame-page', 'data-testid': 'frame-page' }));
  }

  /** The ribbon bookmark that hangs from the top of today's page. */
  function ribbon() {
    return h('div', { class: 'notebook-ribbon', 'data-testid': 'notebook-ribbon', 'aria-hidden': 'true' });
  }

  /** The frame, and the ribbon when the page on screen is today's. */
  function nodes(options) {
    return [frame(), options.ribbon ? ribbon() : null].filter(Boolean);
  }

  L.frame = { nodes: nodes };
})();
