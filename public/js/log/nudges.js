/*
 * The log nudges dispatcher: the log asks it at two moments (the log opened, a scan applied) and it calls the matching hook of
 * every enabled logNudges contribution, in order. A throwing hook is reported to the console and never stops the log or the
 * other hooks. No DOM of its own. Needs plugins/registry.js.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};

  /** The enabled nudge items, sorted by their order number. */
  function items() {
    return window.BujoPlugins.registry.contributions('logNudges').sort(function (a, b) { return a.order - b.order; });
  }

  /** Calls one hook of every enabled item with the given arguments; a hook that throws is skipped. */
  function call(hook, args) {
    items().forEach(function (item) {
      if (typeof item[hook] !== 'function') return;
      try { item[hook].apply(item, args); } catch (e) { console.error('Nudge ' + item.id + ' failed', e); }
    });
  }

  /** The log opened: lets each nudge show itself. */
  function open(ctx) { call('onOpen', [ctx]); }

  /** A scan was applied: lets each nudge react to the result. */
  function applied(result, ctx) { call('onApplied', [result, ctx]); }

  L.nudges = { open: open, applied: applied };
})();
