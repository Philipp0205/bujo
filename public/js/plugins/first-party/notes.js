/*
 * First-party built-in plugin "bujo.notes": contributes the New note start button of a notebook (`notebookActions`), the File into
 * note row of the type picker (`entryActions`) and the collection choices of the scan page type picker (`scanKinds`), and owns the
 * notes grid of a notebook (the notebook screen draws it only while this plugin is on). Switched off, File into note is gone too, and a
 * scanned page that looks like a note opens as a Log page; nothing is stranded, it only removes a way in. Other ways to notes (a
 * collection, a rescan of a saved note) are unchanged. The note sheet is looked up when the button runs, so a page without
 * log/note/* can load this file. Needs plugins/registry.js.
 */
(function () {
  'use strict';

  var P = window.BujoPlugins;

  /** Opens the sheet for a note written by hand: no scan, several lines, on today; the notebook is read again after a save. */
  function run(ctx) {
    var L = window.BujoLog;
    L.note.sheet.open({ mode: 'new', values: L.note.model.blank(L.dates.todayIso()), onSaved: ctx.refresh });
  }

  /** True for an entry of the task family, the only ones that can be filed into a note as a line. */
  function fileable(entry) {
    var L = window.BujoLog;
    return ['task', 'done', 'migrated', 'scheduled'].indexOf(entry.type) >= 0 && !L.note.model.isNote(entry);
  }

  /** The File into note row of the type picker. Label and hint are getters, read when the row is drawn: a page without the log copy can load this file. */
  function intoNote() {
    function copy() { var L = window.BujoLog; return L && L.copy && L.copy.into; }
    return {
      id: 'bujo.notes.into-note', order: 20, testid: 'into-note-toggle',
      get label() { return copy() ? copy().pickerLabel : P.copy.notes.name; },
      hint: function () { return copy().pickerHint; },
      when: fileable,
      run: function (ctx) { ctx.close(); window.BujoLog.note.into.open(ctx.entry); }
    };
  }

  /** One collection choice of the scan type picker (list, tracker, project, misc). The label is a getter, read when the picker is drawn:
   * a page without the scan copy can load this file. */
  function scanKind(sub, order) {
    function copy() { var L = window.BujoLog; return L && L.copy && L.copy.scan ? L.copy.scan.picker.sub : null; }
    return { id: 'bujo.notes.' + sub, type: 'collection', sub: sub, order: order, get label() { return copy() ? copy()[sub] : sub; } };
  }

  P.registry.register({
    manifest: {
      id: 'bujo.notes',
      name: P.copy.notes.name,
      version: 1,
      description: P.copy.notes.description,
      permissions: [],
      contributes: {
        notebookActions: [{ id: 'bujo.notes.new-note', order: 10, label: P.copy.notes.newNote, testid: 'new-note', run: run }],
        entryActions: [intoNote()],
        scanKinds: [scanKind('list', 10), scanKind('tracker', 20), scanKind('project', 30), scanKind('misc', 40)]
      }
    }
  });
})();
