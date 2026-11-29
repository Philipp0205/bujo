/*
 * The choices of step 2 of the page type picker: the `scanKinds` of the enabled plugins, plus Daily, which the kernel always offers first
 * in the log (the daily log becomes a core plugin later). No DOM. Needs plugins/registry.js and scan/copy.js (read when asked).
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.scan = L.scan || {};

  var TYPES = ['log', 'collection'];

  /** The kernel's own Daily choice. Its label is a getter, read when the picker asks. */
  function daily() {
    return { id: 'kernel.daily', type: 'log', sub: 'daily', order: 0, get label() { return L.copy.scan.picker.sub.daily; } };
  }

  /** The enabled plugins' scan kinds of one type, sorted by order (registration order breaks a tie). */
  function contributed(type) {
    return window.BujoPlugins.registry.contributions('scanKinds')
      .filter(function (item) { return item.type === type; })
      .map(function (item, at) { return { item: item, at: at }; })
      .sort(function (a, b) { return a.item.order - b.item.order || a.at - b.at; })
      .map(function (pair) { return pair.item; });
  }

  /** The choices of step 2 for a type: [{ sub, label, ... }], Daily first in the log. */
  function subs(type) {
    var list = contributed(type);
    return type === 'log' ? [daily()].concat(list) : list;
  }

  /** The types that have at least one sub, log first. */
  function types() {
    return TYPES.filter(function (type) { return subs(type).length > 0; });
  }

  L.scan.kinds = { subs: subs, types: types };
})();
