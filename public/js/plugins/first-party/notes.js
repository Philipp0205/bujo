/*
 * First-party built-in plugin "bujo.notes": contributes the New note start button of a notebook, and owns the notes grid there (the
 * notebook screen draws it only while this plugin is on). Notes reached from elsewhere (the log, a collection, the scan review) are
 * unchanged. The note sheet is looked up when the button runs, so a page without log/note/* can load this file. Needs plugins/registry.js.
 */
(function () {
  'use strict';

  var P = window.BujoPlugins;

  /** Opens the sheet for a note written by hand: no scan, several lines, on today; the notebook is read again after a save. */
  function run(ctx) {
    var L = window.BujoLog;
    L.note.sheet.open({ mode: 'new', values: L.note.model.blank(L.dates.todayIso()), onSaved: ctx.refresh });
  }

  P.registry.register({
    manifest: {
      id: 'bujo.notes',
      name: P.copy.notes.name,
      version: 1,
      description: P.copy.notes.description,
      permissions: [],
      contributes: { notebookActions: [{ id: 'bujo.notes.new-note', order: 10, label: P.copy.notes.newNote, testid: 'new-note', run: run }] }
    }
  });
})();
