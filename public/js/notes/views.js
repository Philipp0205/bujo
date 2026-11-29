/*
 * The Notes host's lookup of notebook views: the entry rows the notebook screen draws, and opening, closing and asking the open view,
 * for whichever enabled plugins contribute a 'notebook' view. With none enabled there is no row and nothing to open. Needs
 * plugins/views.js.
 */
(function () {
  'use strict';

  var B = window.BujoNotes = window.BujoNotes || {};

  /** The entry rows of the enabled notebook views, in order. onOpen(view) runs with the view whose row was tapped. */
  function entries(count, onOpen) {
    return window.BujoPlugins.views.notebook().map(function (view) {
      return view.entry(count, function () { onOpen(view); });
    });
  }

  /** Opens one view in place of the notebook screen. */
  function open(view, root, handlers) {
    view.open(root, handlers);
  }

  /** Closes every enabled notebook view (closing one that is not open does nothing). */
  function close() {
    window.BujoPlugins.views.notebook().forEach(function (view) { view.close(); });
  }

  /** True while any enabled notebook view is drawn in place of the notebook screen. */
  function isOpen() {
    return window.BujoPlugins.views.notebook().some(function (view) { return view.isOpen(); });
  }

  B.views = { entries: entries, open: open, close: close, isOpen: isOpen };

  /** Whether the bujo.notes plugin is on: the notes grid of a notebook is drawn only then. */
  B.notesOn = function () {
    return window.BujoPlugins.registry.isEnabled('bujo.notes');
  };
})();
