/*
 * First-party plugin: drag to reorder in the daily log. It contributes the `entryGestures` drag that hold.js starts after a held press.
 * Switched off, a held row is never grabbed; the long press still starts select mode. The drag itself stays in log/gesture/drag.js, looked
 * up when it is used, so a page without the log can load this file. Needs plugins/registry.js.
 */
(function () {
  'use strict';

  var P = window.BujoPlugins;

  /** The log's drag, read at call time (undefined on a page without it). */
  function target() { return window.BujoLog && window.BujoLog.gesture.drag; }

  /** A drag whose six functions forward to log/gesture/drag.js. */
  function forwardingDrag() {
    var names = ['init', 'start', 'move', 'end', 'cancel', 'defer'];
    var drag = {};
    names.forEach(function (name) {
      drag[name] = function () {
        var real = target();
        return real ? real[name].apply(real, arguments) : false;
      };
    });
    return drag;
  }

  P.registry.register({
    manifest: {
      id: 'bujo.reorder',
      name: P.copy.reorder.name,
      version: 1,
      description: P.copy.reorder.description,
      permissions: [],
      contributes: { entryGestures: [{ id: 'bujo.reorder.drag', kind: 'drag', drag: forwardingDrag() }] }
    }
  });
})();
