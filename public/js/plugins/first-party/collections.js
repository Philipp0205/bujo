/*
 * First-party core plugin "bujo.collections": contributes the New collection start button of a notebook (`notebookActions`).
 * Always on, not switchable: entries filed into a collection (by filing from a scan, and by collection page scans) live only on that
 * collection's page, so switching collections off would hide those entries and strand them. The plugin owns collections/ by folder (the
 * page, chooser, target and filing code stay there). The label and the chooser are looked up when the button is drawn or runs, so a page
 * without collections/* can load this file. Needs plugins/registry.js.
 */
(function () {
  'use strict';

  var P = window.BujoPlugins;

  /** Asks for a name, then opens the new (empty) collection page through the host (ctx.openCollection). */
  function run(ctx) {
    window.BujoLog.collections.chooser.askName(ctx.openCollection);
  }

  /** The label from the collections copy, or the plain name on a page that does not carry that copy. */
  function label() {
    var L = window.BujoLog;
    return L && L.collections && L.collections.copy ? L.collections.copy.newCollection : P.copy.collections.name;
  }

  /** The New collection button. Its label is a getter, read each time the row is drawn: settings.html can register this plugin before
   * collections/copy.js is loaded, so a label read once at registration would stay a placeholder. */
  function newCollection() {
    return { id: 'bujo.collections.new-collection', order: 20, get label() { return label(); }, testid: 'new-collection', run: run };
  }

  P.registry.register({
    manifest: {
      id: 'bujo.collections',
      name: P.copy.collections.name,
      version: 1,
      description: P.copy.collections.description,
      permissions: [],
      core: true,
      contributes: { notebookActions: [newCollection()] }
    }
  });
})();
