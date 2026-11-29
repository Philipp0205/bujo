/*
 * The Move to notebook controls of the free-note sheet. A saved note moves at once (local only, PATCH notebookId) and the sheet closes;
 * the host reads its list again, so the note leaves the old notebook and shows in the new one. A scan review only remembers the pick in
 * options.values.notebookId, which the save sends, and says where the note will land. Both stay hidden when there is only one notebook.
 * Needs ak-dom.js, copy.js, api.js and notebook/chooser.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.note = L.note || {};

  /** The Move to notebook link, hidden until the list says there is somewhere to go. */
  function link(onclick) {
    var node = h('button', { class: 'paper-link note-move', type: 'button', 'data-action': 'move-note', 'data-testid': 'note-move', onclick: onclick }, L.copy.note.move);
    node.hidden = true;
    return node;
  }

  /** The saved note's link: a pick moves the note now, then closes the sheet and tells the host (options.onMoved, else onSaved). */
  function saved(options, close) {
    var values = options.values;
    var notebooks = [];
    var node = link(function () {
      L.notebook.chooser.open({
        title: L.copy.note.moveTitle, notebooks: notebooks, selectedId: null, failed: L.copy.note.moveFailed,
        onPick: function (notebook) {
          return L.api.update(values.id, { notebookId: notebook.id }).then(function () {
            close();
            (options.onMoved || options.onSaved)(values);
          });
        }
      });
    });
    L.notebook.chooser.offer(values.notebookId || null, 1, function (list) {
      notebooks = list;
      node.hidden = false;
    });
    return [node];
  }

  /** The notebook a review's note goes to: the one picked, else the active one (undefined while the list is not read). */
  function chosenOf(values, all) {
    return all.filter(function (notebook) { return values.notebookId ? notebook.id === values.notebookId : notebook.active; })[0];
  }

  /** The line of a review that says which notebook the note goes to. */
  function goesTo(line, values, all) {
    var chosen = chosenOf(values, all);
    line.textContent = chosen ? L.copy.note.goesTo(chosen.name) : '';
    line.hidden = !chosen;
  }

  /** The review's link and its "Goes to" line: a pick is kept in options.values.notebookId until the note is saved. */
  function review(options) {
    var values = options.values;
    var all = [];
    var line = h('p', { class: 'scan-kind-note note-goes-to', 'data-testid': 'note-goes-to', 'aria-live': 'polite' });
    line.hidden = true;
    var node = link(function () {
      L.notebook.chooser.open({
        title: L.copy.note.moveTitle, notebooks: all, selectedId: (chosenOf(values, all) || {}).id, failed: L.copy.note.moveFailed,
        onPick: function (notebook) {
          values.notebookId = notebook.id;
          goesTo(line, values, all);
        }
      });
    });
    L.notebook.chooser.offer(null, 2, function (list) {
      all = list;
      node.hidden = false;
      goesTo(line, values, all);
    });
    return [line, node];
  }

  /** The nodes for a sheet mode: the saved note's link, the review's link and line, nothing for a note typed by hand. */
  function controls(options, close) {
    if (options.mode === 'saved' && options.values.id !== null) return saved(options, close);
    return options.mode === 'review' ? review(options) : [];
  }

  L.note.notebook = { controls: controls };
})();
