/*
 * The buttons after Copy in the select bar: the `selectActions` of the enabled plugins, lowest order first (registration order breaks a
 * tie). No DOM. Needs plugins/registry.js.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.select = L.select || {};

  /** The enabled plugins' select actions as one list sorted by order. */
  function list() {
    return window.BujoPlugins.registry.contributions('selectActions')
      .map(function (item, at) { return { item: item, at: at }; })
      .sort(function (a, b) { return a.item.order - b.item.order || a.at - b.at; })
      .map(function (pair) { return pair.item; });
  }

  L.select.actions = { list: list };
})();
