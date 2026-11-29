/*
 * First-party core plugin "bujo.horizon": contributes the Future and Month views of the log as 'log' views. Always on: migrate and
 * schedule send entries to these views and scans of those pages land there. The screens and labels are looked up when the log asks,
 * so a page without the log code can load this file. Needs plugins/registry.js.
 */
(function () {
  'use strict';

  var P = window.BujoPlugins;

  /** The label of a view from the log copy, or the view name on a page that does not carry the log copy. */
  function label(name) {
    var L = window.BujoLog;
    return L && L.copy && L.copy.horizon ? L.copy.horizon.views[name] : name;
  }

  /** The screen of the horizon views, or null on a page that does not carry it. */
  function screen() {
    var L = window.BujoLog;
    return L && L.horizon && L.horizon.screen ? L.horizon.screen : null;
  }

  /** The body of the Future view. */
  function futureBody(ctx) {
    var s = screen();
    return s ? s.futureBody(ctx) : null;
  }

  /** The body of the Month view. */
  function monthBody(ctx) {
    var s = screen();
    return s ? s.monthBody(ctx) : null;
  }

  P.registry.register({
    manifest: {
      id: 'bujo.horizon',
      name: P.copy.horizon.name,
      version: 1,
      description: P.copy.horizon.description,
      permissions: [],
      core: true,
      contributes: {
        views: [
          { id: 'bujo.horizon.future', slot: 'log', view: 'future', order: 10, label: label('future'), body: futureBody },
          { id: 'bujo.horizon.month', slot: 'log', view: 'month', order: 20, label: label('month'), body: monthBody }
        ]
      }
    }
  });
})();
