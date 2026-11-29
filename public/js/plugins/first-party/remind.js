/*
 * First-party built-in plugin "bujo.remind": contributes the monthly future-log nudge as a logNudges item that runs when the log
 * opens. Switched off, that nudge never shows. The monthly-log nudge inside the migration review is not part of this plugin.
 * The nudge code is looked up when the hook runs, so a page without log/remind/future.js can load this file.
 * Needs plugins/registry.js.
 */
(function () {
  'use strict';

  var P = window.BujoPlugins;

  /** Shows the future-log nudge once a month; its open button switches the log to the Future view. */
  function onOpen(ctx) {
    var L = window.BujoLog;
    if (!L || !L.remind || !L.remind.future) return;
    L.remind.future.maybeShow({ today: ctx.today, onOpenFuture: function () { ctx.openView('future'); } });
  }

  P.registry.register({
    manifest: {
      id: 'bujo.remind',
      name: P.copy.remind.name,
      version: 1,
      description: P.copy.remind.description,
      permissions: [],
      contributes: { logNudges: [{ id: 'bujo.remind.future', order: 20, onOpen: onOpen }] }
    }
  });
})();
