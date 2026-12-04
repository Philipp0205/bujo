/*
 * The Search pane of the Journal: a field, and under it the entries and free notes whose text holds what was typed, read from GET /api/search
 * after a short pause. A tap on a result opens its day, month page, collection or note through the Journal host. The field keeps its text
 * while the person looks at a result and comes back. Needs log/api.js, log/offline.js, log/note/*, journal/search/* and journal/main.js.
 */
(function () {
  'use strict';

  var J = window.BujoJournal = window.BujoJournal || {};
  var L = window.BujoLog;
  var h = AppKit.h;
  var root = document.getElementById('search');
  var PAUSE_MS = 250;

  var state = { status: 'hint', results: [], onOpen: open };
  var input = null;
  var results = null;
  var timer = null;
  var latest = 0;

  /** Draws the results area from the state. */
  function paint() {
    results.replaceChildren(J.searchView.body(state));
  }

  /** Opens what a result stands for: a note on its sheet, a collection on its page, else a day or month in the log pane. */
  function open(result) {
    var target = J.searchModel.targetOf(result);
    if (target.note) L.note.sheet.open({ mode: 'saved', values: L.note.model.fromEntry(target.note), onSaved: ask });
    else if (target.collection) J.main.showCollection(target.collection);
    else J.main.openPlace(target);
  }

  /** Asks the server for the typed text. Only the newest answer counts. */
  function ask() {
    var text = J.searchModel.queryOf(input.value);
    var mine = ++latest;
    state.status = text ? 'loading' : 'hint';
    paint();
    if (!text) return;
    L.api.search(text).then(function (found) {
      if (mine !== latest) return;
      state.results = found;
      state.status = 'ready';
      paint();
    }, function (error) {
      if (mine !== latest) return;
      state.status = L.offline.isNetworkMiss(error, navigator.onLine) ? 'offline' : 'error';
      paint();
    });
  }

  /** The field changed: ask after a short pause, so a word is not asked letter by letter. */
  function typed() {
    window.clearTimeout(timer);
    timer = window.setTimeout(ask, PAUSE_MS);
  }

  /** Builds the pane once: the title, the switcher row, the field and the results area. */
  function build() {
    input = J.searchView.field(typed);
    results = h('div', { class: 'search-slot' });
    root.replaceChildren(J.searchView.head(), J.main.switcher('search'), h('div', { class: 'paper-page', 'data-testid': 'search-page' }, input, results));
    paint();
    L.ink.decorate.list(root);
  }

  /** The Journal shows the pane: built the first time, with the field ready for typing. */
  function show() {
    if (!input) build();
    input.focus();
  }

  J.search = { show: show };
})();
