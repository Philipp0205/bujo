/*
 * The row gestures of the plugins: the drag of the first enabled `entryGestures` item of kind 'drag', or null when no plugin gives one
 * (bujo.reorder switched off). Read when asked, so a switch in Settings takes effect without a reload. No DOM. Needs plugins/registry.js.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.gesture = L.gesture || {};

  /** The drag object of the first enabled drag gesture, or null. */
  function drag() {
    var items = window.BujoPlugins.registry.contributions('entryGestures').filter(function (item) { return item.kind === 'drag'; });
    return items.length ? items[0].drag : null;
  }

  L.gesture.gestures = { drag: drag };
})();
