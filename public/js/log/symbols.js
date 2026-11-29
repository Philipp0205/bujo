/*
 * Lookups over the `symbols` contributions of the enabled plugins: the bullets in order, one by kind, the kinds a person writes and the kinds
 * the scan review offers. No DOM. Needs plugins/registry.js, read when asked (so a page may load this file before the plugins register).
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};

  /** The enabled symbols, lowest order first (registration order breaks a tie). */
  function all() {
    return window.BujoPlugins.registry.contributions('symbols')
      .map(function (item, at) { return { item: item, at: at }; })
      .sort(function (a, b) { return a.item.order - b.item.order || a.at - b.at; })
      .map(function (pair) { return pair.item; });
  }

  /** The symbol of a bullet kind, or null when no enabled plugin has one. */
  function byKind(kind) {
    return all().filter(function (item) { return item.kind === kind; })[0] || null;
  }

  /** The kinds of the symbols that pass a flag, in order. */
  function kindsWhere(flag) {
    return all().filter(function (item) { return item[flag]; }).map(function (item) { return item.kind; });
  }

  /** The kinds a person writes where a type is picked. */
  function writable() { return kindsWhere('writable'); }

  /** The kinds the scan review offers. */
  function scanKinds() { return kindsWhere('scan'); }

  L.symbols = { all: all, byKind: byKind, writable: writable, scanKinds: scanKinds };
})();
