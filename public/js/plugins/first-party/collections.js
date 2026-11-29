/*
 * First-party core plugin "bujo.collections": contributes the New collection start button of a notebook (`notebookActions`) and the
 * collection row of the type picker (`entryActions`).
 * Always on, not switchable: entries filed into a collection (by > migrate, which offers a collection, by filing from a scan, and by
 * collection page scans) live only on that collection's page, so switching collections off would hide those entries and the >
 * target, and strand them. Hiding the targets would still leave already-filed entries unreachable. The plugin owns collections/ by
 * folder (the page, chooser, target and filing code stay there; scan kinds move later). The label and the chooser are looked up when
 * the row is drawn or the button runs, so a page without collections/* can load this file. Needs plugins/registry.js.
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

  /** The collection row of the type picker. Label and hint are getters, read when the row is drawn, for the same reason as above. */
  function pickerRow() {
    function copy() { var L = window.BujoLog; return L && L.collections && L.collections.copy; }
    return {
      id: 'bujo.collections.picker-row', order: 10, testid: 'collection-toggle',
      get label() { return copy() ? copy().pickerLabel : P.copy.collections.name; },
      hint: function (entry) { return entry.collectionId ? copy().hintMove : copy().hintFile; },
      run: function (ctx) {
        ctx.close();
        window.BujoLog.collections.chooser.open({ entry: ctx.entry, onSaved: function (body) { ctx.save(body); } });
      }
    };
  }

  P.registry.register({
    manifest: {
      id: 'bujo.collections',
      name: P.copy.collections.name,
      version: 1,
      description: P.copy.collections.description,
      permissions: [],
      core: true,
      contributes: { notebookActions: [newCollection()], entryActions: [pickerRow()] }
    }
  });
})();
