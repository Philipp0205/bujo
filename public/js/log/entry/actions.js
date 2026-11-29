/*
 * The extra rows of the type picker: the `entryActions` of the enabled plugins whose `when` passes for the entry, lowest order first
 * (registration order breaks a tie). No DOM. Needs plugins/registry.js.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.entry = L.entry || {};

  /** The enabled plugins' entry actions that apply to this entry, sorted by order. */
  function list(entry) {
    return window.BujoPlugins.registry.contributions('entryActions')
      .filter(function (item) { return !item.when || item.when(entry); })
      .map(function (item, at) { return { item: item, at: at }; })
      .sort(function (a, b) { return a.item.order - b.item.order || a.at - b.at; })
      .map(function (pair) { return pair.item; });
  }

  L.entry.actions = { list: list };
})();
