/*
 * The note a standalone page shows when its view plugin is switched off: one short paper line and a link to Settings, in place of
 * booting the page. Needs ak-dom.js and plugins/copy.js.
 */
(function () {
  'use strict';

  var P = window.BujoPlugins = window.BujoPlugins || {};

  /** Draws the switched-off note for a page into its root. */
  function show(root, title) {
    var copy = P.copy.pageOff;
    root.replaceChildren(AppKit.h('div', { class: 'bj-head' }, AppKit.h('h1', { class: 'ak-large-title' }, title)),
      AppKit.h('div', { class: 'bj-state bj-off', 'data-testid': 'page-off' },
      AppKit.h('p', { class: 'bj-note' }, copy.text(title)),
      AppKit.h('a', { class: 'bj-link', href: '/settings', 'data-nav': 'settings' }, copy.link)));
  }

  P.offPage = { show: show };
})();
