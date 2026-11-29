/*
 * Lookups over the `views` contributions of the enabled plugins: the notebook views (in order) and the page view of a path.
 * No DOM. Needs plugins/registry.js.
 */
(function () {
  'use strict';

  var P = window.BujoPlugins = window.BujoPlugins || {};

  /** The enabled views of one slot, in registration order. */
  function ofSlot(slot) {
    return P.registry.contributions('views').filter(function (item) { return item.slot === slot; });
  }

  /** The enabled 'notebook' views, lowest order first (registration order breaks a tie). */
  function notebook() {
    return ofSlot('notebook')
      .map(function (item, at) { return { item: item, at: at }; })
      .sort(function (a, b) { return a.item.order - b.item.order || a.at - b.at; })
      .map(function (pair) { return pair.item; });
  }

  /** The enabled 'page' view served at this path, or null when there is none (its plugin is off). */
  function page(path) {
    return ofSlot('page').filter(function (item) { return item.path === path; })[0] || null;
  }

  /** The enabled 'log' views (Future, Month), lowest order first. */
  function log() {
    return ofSlot('log').slice().sort(function (a, b) { return a.order - b.order; });
  }

  P.views = { notebook: notebook, page: page, log: log };
})();
