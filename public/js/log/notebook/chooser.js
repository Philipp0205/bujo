/*
 * The notebook chooser: a paper overlay (the look of the collection chooser) that lists notebooks and calls back with the one tapped.
 * It serves the note sheet and the collection page. A tap on the veil or on Cancel closes it with no pick. It never reads or saves
 * anything itself: the caller loads the list and does the move in onPick.
 * Needs ak-dom.js, dates.js, copy.js (L.copy.notebookChoice) and the collection chooser styles (css/collections.css).
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.notebook = L.notebook || {};

  var overlay = null;

  /** Closes the chooser, if one is open. */
  function close() {
    if (overlay) overlay.remove();
    overlay = null;
  }

  /** The small line under a notebook's name: which one is active, or when it ended, so two notebooks with alike names can be told apart. */
  function context(notebook) {
    var copy = L.copy.notebookChoice;
    return notebook.active ? copy.active : copy.ended(L.dates.dayHeading(notebook.endedOn));
  }

  /** One notebook as a button: its name and its context line. The selected one is marked pressed. */
  function choice(notebook, selectedId, pick) {
    return h('button', {
      class: 'collection-choice', type: 'button', 'data-testid': 'notebook-choice', 'data-notebook-id': notebook.id,
      'aria-pressed': notebook.id === selectedId ? 'true' : 'false', onclick: function () { pick(notebook); }
    }, h('span', { class: 'collection-choice-name' }, notebook.name), h('span', { class: 'collection-choice-count' }, context(notebook)));
  }

  /**
   * Opens the chooser. spec: title, notebooks (the list to show), selectedId (marked, or null), failed (the words when onPick rejects),
   * onPick(notebook) (may answer a promise: the chooser closes when it settles well, and says `failed` when it rejects).
   */
  function open(spec) {
    close();
    var note = h('p', { class: 'collection-note', role: 'alert', 'data-testid': 'notebook-choice-note' });
    function pick(notebook) {
      note.textContent = '';
      Promise.resolve(spec.onPick(notebook)).then(close, function () { note.textContent = spec.failed; });
    }
    var cancel = h('button', { class: 'collection-leave', type: 'button', 'data-action': 'notebook-cancel', 'data-testid': 'notebook-cancel', onclick: close }, L.copy.notebookChoice.cancel);
    var card = h('div', { class: 'move-chooser collection-chooser', role: 'dialog', 'aria-label': spec.title, 'data-testid': 'notebook-chooser' },
      h('p', { class: 'collection-title' }, spec.title),
      spec.notebooks.map(function (notebook) { return choice(notebook, spec.selectedId, pick); }),
      cancel, note);
    overlay = h('div', {
      class: 'move-overlay collection-overlay', 'data-testid': 'notebook-choice-overlay',
      onclick: function (event) { if (event.target === overlay) close(); }
    }, card);
    document.body.appendChild(overlay);
  }

  /**
   * Reads the notebooks and hands the caller the ones it may offer (every one but excludeId) when there are at least `least` of them,
   * so the Move link stays hidden when there is nowhere to go. A failed read leaves it hidden. got(list, all) runs only then.
   */
  function offer(excludeId, least, got) {
    L.api.listNotebooks().then(function (all) {
      var list = all.filter(function (notebook) { return notebook.id !== excludeId; });
      if (list.length >= least) got(list, all);
    }, function () { /* no list: no Move link */ });
  }

  L.notebook.chooser = { open: open, close: close, offer: offer };
})();
