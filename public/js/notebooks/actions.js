/*
 * The start buttons of an open notebook: the kernel actions (none now) plus the `notebookActions` of the enabled plugins, lowest order first
 * (registration order breaks a tie). No DOM. Needs plugins/registry.js.
 */
(function () {
  'use strict';

  var N = window.BujoNotebooks = window.BujoNotebooks || {};

  /** The kernel actions and the enabled plugins' actions as one list sorted by order. */
  function list(kernel) {
    var contributed = window.BujoPlugins.registry.contributions('notebookActions');
    return kernel.concat(contributed)
      .map(function (item, at) { return { item: item, at: at }; })
      .sort(function (a, b) { return a.item.order - b.item.order || a.at - b.at; })
      .map(function (pair) { return pair.item; });
  }

  N.actions = { list: list };
})();
