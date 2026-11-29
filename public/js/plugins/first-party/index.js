/*
 * First-party built-in plugin "bujo.index": contributes the page list of a notebook as a 'notebook' view. Switched off, a notebook has
 * no "page list" row and nothing opens it; the rest of the Notes tab is unchanged. The screen and the row are looked up when the core
 * asks, so a page without index/screen.js or notes/view.js can load this file. Needs plugins/registry.js.
 */
(function () {
  'use strict';

  var P = window.BujoPlugins;

  /** The page list row of a notebook, or nothing on a page that does not carry the notes view code. */
  function entry(count, onOpen) {
    var B = window.BujoNotes;
    return B && B.view ? B.view.indexEntry(count, onOpen) : null;
  }

  /** Draws the page list into the root, when the index screen is on this page. */
  function open(root, handlers) {
    var I = window.BujoIndex;
    if (I && I.screen) I.screen.open(root, handlers);
  }

  /** Stops drawing the page list. */
  function close() {
    var I = window.BujoIndex;
    if (I && I.screen) I.screen.close();
  }

  /** Whether the page list is drawn in place of the notebook screen. */
  function isOpen() {
    var I = window.BujoIndex;
    return !!(I && I.screen && I.screen.isOpen());
  }

  P.registry.register({
    manifest: {
      id: 'bujo.index',
      name: P.copy.index.name,
      version: 1,
      description: P.copy.index.description,
      permissions: [],
      contributes: { views: [{ id: 'bujo.index.page-list', slot: 'notebook', order: 10, entry: entry, open: open, close: close, isOpen: isOpen }] }
    }
  });
})();
