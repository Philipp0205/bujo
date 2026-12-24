/*
 * The search of the index: a field and, under it, the entries and free notes whose text holds what was typed, read from GET /api/search after
 * a short pause. create(handlers) gives { field, results }: the host puts both on the page. While a text is typed the host hides the index
 * sections (handlers.onMode(true)) and shows them again when the field is cleared. A free note opens its sheet here; any other result is
 * handed to handlers.onOpen(target) (a place of the log, or { collection }). Needs log/api.js, log/offline.js, log/note/* and index/search/*.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var I = window.BujoIndex = window.BujoIndex || {};
  var L = window.BujoLog;
  var PAUSE_MS = 250;

  /** Makes a search: its field, its results area and its state. */
  function create(handlers) {
    var state = { status: 'loading', results: [], onOpen: open };
    var results = h('div', { class: 'search-slot', 'data-testid': 'search-slot' });
    var input = null;
    var timer = null;
    var latest = 0;

    /** Draws the results area from the state. */
    function paint() {
      results.replaceChildren(I.searchView.body(state));
    }

    /** Opens what a result stands for: a note on its sheet (read again after a save), anything else through the host. */
    function open(result) {
      var target = I.searchModel.targetOf(result);
      if (target.note) L.note.read.open({ values: L.note.model.fromEntry(target.note), onSaved: ask });
      else handlers.onOpen(target);
    }

    /** Asks the server for the typed text. Only the newest answer counts. A blank field shows the index again. */
    function ask() {
      var text = I.searchModel.queryOf(input.value);
      var mine = ++latest;
      handlers.onMode(!!text);
      if (!text) { results.replaceChildren(); return; }
      state.status = 'loading';
      paint();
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

    /** The field changed: the index goes at once, the answer is asked after a short pause, so a word is not asked letter by letter. */
    function typed(value) {
      handlers.onMode(!!I.searchModel.queryOf(value));
      window.clearTimeout(timer);
      timer = window.setTimeout(ask, PAUSE_MS);
    }

    input = I.searchView.field(typed);
    return { field: input, results: results };
  }

  I.search = { create: create };
})();
