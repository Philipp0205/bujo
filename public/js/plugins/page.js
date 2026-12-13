/*
 * The Plugins page (/plugins): a title, a way back to Settings, then two sections of cards: Core plugins (what ships with the app)
 * and Community plugins (none yet, so a short empty note). Needs ak-dom.js, core.js and the plugins/ modules.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var P = window.BujoPlugins;
  var app = document.getElementById('app');

  /** Splits the registry into the two sections. Every registered plugin ships with the app, so none is a community one yet. */
  function groups() {
    return { core: P.registry.list(), community: [] };
  }

  /** One section: its heading and a two-column grid of cards, or the empty note when there are none. */
  function group(key, title, entries, empty) {
    var body = entries.length
      ? h('ul', { class: 'bj-plugin-grid', 'data-list': key }, entries.map(P.cards.card))
      : h('p', { class: 'bj-note bj-plugin-empty', 'data-empty': key }, empty);
    return h('section', { class: 'bj-section', 'data-section': key }, h('h2', { class: 'bj-group-title' }, title), body);
  }

  /** Draws the whole page. */
  function render() {
    var all = groups();
    app.replaceChildren(
      h('div', { class: 'bj-head' }, h('h1', { class: 'ak-large-title' }, P.copy.title),
        h('span', { class: 'bj-links' }, h('a', { class: 'bj-link', href: '/settings', 'data-nav-back': 'settings' }, P.copy.back))),
      group('core', P.copy.coreTitle, all.core, ''),
      group('community', P.copy.communityTitle, all.community, P.copy.communityEmpty));
  }

  AppKit.themeColor.start();
  AppKit.sw.register({ url: '/sw.js', scope: '/' });
  window.BujoNav.update.start();
  render();
})();
