/*
 * First-party core plugin "bujo.horizon": contributes the Future and Month views of the log as 'log' views. Always on: migrate and
 * schedule send entries to these views and scans of those pages land there. Also contributes the Monthly and Future choices of the scan
 * page type picker (`scanKinds`). The screens and labels are looked up when the log asks,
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

  /** One 'log' view. Its label is a getter, read each time the log asks for its views: settings.html can register this plugin before
   * the log copy is loaded, so a label read once at registration would stay the bare view name. */
  function logView(name, order, body) {
    return { id: 'bujo.horizon.' + name, slot: 'log', view: name, order: order, get label() { return label(name); }, body: body };
  }

  /** One scan kind (a Monthly or Future choice of the scan type picker). Its label is a getter, read when the picker is drawn: a page
   * without the scan copy can load this file. */
  function scanKind(sub, order) {
    function copy() { var L = window.BujoLog; return L && L.copy && L.copy.scan ? L.copy.scan.picker.sub : null; }
    return { id: 'bujo.horizon.' + sub, type: 'log', sub: sub, order: order, get label() { return copy() ? copy()[sub] : sub; } };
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
          logView('future', 10, futureBody),
          logView('month', 20, monthBody)
        ],
        scanKinds: [scanKind('monthly', 20), scanKind('future', 30)]
      }
    }
  });
})();
