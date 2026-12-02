/*
 * The Plugins entry on the settings page: a title, one line of hint and a link to the Plugins page, where the switches live.
 * Needs ak-dom.js and plugins/copy.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var P = window.BujoPlugins;

  /** The settings section: a heading and a link row that opens /plugins. */
  function section() {
    return h('section', { class: 'bj-section', 'data-section': 'plugins' },
      h('h2', { class: 'bj-group-title' }, P.copy.title),
      h('div', { class: 'bj-card', 'data-card': 'plugins' },
        h('div', { class: 'bj-form' }, h('p', { class: 'bj-note' }, P.copy.settingsHint),
          h('a', { class: 'bj-link', href: '/plugins', 'data-action': 'open-plugins' }, P.copy.open))));
  }

  P.section = { section: section };
})();
