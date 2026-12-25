/*
 * The collection page: one named page opened from the Notes index. Its entries are drawn with the log's own read-only rows (the same bullet,
 * important star and inked words), under the name of the page. Entries come onto it by a scan. It is a page of the notebook like any other: it
 * turns by swipe and keys (the Journal host, js/journal/main.js). It draws into the root it is given and keeps its own state. Needs view.js, sync/sheet.js, note/ and
 * collections/copy.js, collections/model.js, collections/scans.js, collections/chooser.js, index/photo.js (the scan viewer), api.js, nav/router.js and ink/decorate.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.collections = L.collections || {};

  var state = { collection: null, status: 'loading', entries: [], photos: [] };
  var root = null;
  var back = null;

  /** What a row can open: a note opens the note sheet, an entry whose sync failed the retry sheet. The list is read again after a save. */
  var actions = { openNote: openNote, openSync: openSync };

  /** The page header: the name of the collection with the notebook pages it is written on ("p. 12", "pp. 12, 15") and the way back to the index. */
  function head() {
    var copy = L.collections.copy;
    var numbers = L.collections.model.numbersOf(state.collection);
    return h('div', { class: 'paper-head collection-head' },
      h('h1', { class: 'hand-title', 'data-testid': 'collection-title' }, state.collection.name),
      numbers.length === 0 ? null : h('span', { class: 'collection-page-mark', 'data-testid': 'collection-page-mark' }, copy.pageMarks(numbers)),
      h('button', { class: 'paper-link collection-back', type: 'button', 'data-action': 'collection-back', 'aria-label': copy.backLabel, onclick: back }, copy.back));
  }

  /** The controls that manage the page: add a page, rename, give it a notebook page number, move it to another notebook, or delete it (after a confirm). Small paper links under the title. */
  function tools() {
    var copy = L.collections.copy;
    return h('div', { class: 'collection-tools' },
      h('button', { class: 'paper-link', type: 'button', 'data-action': 'collection-add-page', 'data-testid': 'collection-add-page', onclick: addPage }, copy.addPage),
      h('button', { class: 'paper-link', type: 'button', 'data-action': 'collection-rename', 'data-testid': 'collection-rename-open', onclick: rename }, copy.rename),
      h('button', { class: 'paper-link', type: 'button', 'data-action': 'collection-page', 'data-testid': 'collection-page-open', onclick: function () { askPage(1); } }, copy.pageAction),
      moveLink(),
      h('button', { class: 'paper-link', type: 'button', 'data-action': 'collection-delete', 'data-testid': 'collection-delete-open', onclick: confirmRemove }, copy.delete));
  }

  /** The Move to notebook link: hidden until the notebooks are read and there is another one. A pick files the collection, its extra pages and its photos there, then returns to the notebook. */
  function moveLink() {
    var copy = L.collections.copy;
    var notebooks = [];
    var node = h('button', {
      class: 'paper-link', type: 'button', 'data-action': 'collection-move', 'data-testid': 'collection-move-open',
      onclick: function () {
        L.notebook.chooser.open({
          title: copy.moveTitle, notebooks: notebooks, selectedId: null, failed: copy.moveFailed,
          onPick: function (notebook) { return L.api.setCollectionNotebook(state.collection.id, notebook.id).then(function () { back(); }); }
        });
      }
    }, copy.move);
    node.hidden = true;
    L.notebook.chooser.offer(state.collection.notebookId || null, 1, function (list) {
      notebooks = list;
      node.hidden = false;
    });
    return node;
  }

  /** One chip per physical page when the collection has more than one: its number, a tap edits it. Null for a single page. */
  function pageChips() {
    var copy = L.collections.copy;
    var pages = L.collections.model.pagesOf(state.collection);
    if (pages.length < 2) return null;
    return h('div', { class: 'collection-pages', role: 'group', 'aria-label': copy.pagesLabel, 'data-testid': 'collection-pages' }, pages.map(function (entry) {
      return h('button', { class: 'paper-link collection-page-chip', type: 'button', 'data-testid': 'collection-page-chip', 'data-page': String(entry.page), onclick: function () { askPage(entry.page); } }, copy.pageChip(entry.page, entry.number));
    }));
  }

  /** Asks for the notebook page number of one page, then shows it next to the title. */
  function askPage(pageNo) {
    L.collections.chooser.askPage(state.collection, function (saved) {
      state.collection = saved;
      draw();
    }, pageNo);
  }

  /** Opens the Add page sheet: scan a page into this collection (the scan camera and tray of the log), or add one by number. */
  function addPage() {
    var target = { id: state.collection.id, name: state.collection.name };
    L.collections.chooser.askAddPage(state.collection, {
      onScan: function () { BujoNav.router.scan({ addTo: target }); },
      onAdded: function (collection) {
        state.collection = collection;
        draw();
      }
    });
  }

  /** Asks for a new name, then shows it as the title. */
  function rename() {
    L.collections.chooser.askRename(state.collection, function (renamed) {
      state.collection = renamed;
      draw();
    });
  }

  /** Asks to confirm, then deletes the page with its entries and photos (nothing returns to the log) and goes back to the index. */
  function confirmRemove() {
    L.collections.chooser.confirmDelete(state.collection, function () {
      return L.api.deleteCollection(state.collection.id).then(function () {
        L.collections.chooser.close();
        back();
      });
    });
  }

  /** The rows of the page, one card each (the log's own card), or a quiet line when it is empty. */
  function rows() {
    var today = L.dates.todayIso();
    if (!state.entries.length) return h('p', { class: 'paper-state', 'data-state': 'empty', role: 'status' }, L.collections.copy.empty);
    return state.entries.map(function (entry) { return L.view.entryCard({ entry: entry, children: [] }, actions, today); });
  }

  /** The loading and error notes, or the rows. */
  function body() {
    if (state.status === 'ready') return h('section', { class: 'paper-day-group', 'data-testid': 'collection-page' }, tools(), pageChips(), L.collections.scans.view(state.collection, state.photos), rows());
    var copy = L.collections.copy;
    var failed = state.status === 'error';
    var note = h('p', { class: 'paper-state', 'data-state': state.status, role: failed ? 'alert' : 'status' }, failed ? copy.loadFailed : copy.loading);
    return failed ? h('div', null, note, h('button', { class: 'paper-link', type: 'button', 'data-action': 'retry', onclick: reload }, copy.retry)) : note;
  }

  /** Draws the whole page from the state, then inks its cards. The page is small, so nothing is patched in place. */
  function draw() {
    if (!state.collection) return;
    root.replaceChildren(head(), h('div', { class: 'paper-page' }, body()));
    L.ink.decorate.list(root);
  }

  /** Opens the note sheet of a note row. The page is read again after a save. */
  function openNote(entry) {
    L.note.read.open({ values: L.note.model.fromEntry(entry), onSaved: reload });
  }

  /** Opens the retry sheet of an entry whose sync failed. The page is read again after a retry. */
  function openSync(entry) {
    L.sync.sheet.open({ entry: entry, onRetried: reload });
  }

  /** Reads the page from the server. */
  function reload() {
    return L.api.listCollection(state.collection.id).then(function (result) {
      state.entries = result.entries;
      state.photos = result.photos || [];
      state.collection = result.collection;
      state.status = 'ready';
      draw();
    }, function () {
      state.status = 'error';
      draw();
    });
  }

  /** Opens a collection into the root: loading first, then its entries. onBack runs from the way back. */
  function open(into, collection, onBack) {
    root = into;
    back = onBack;
    state = { collection: collection, status: 'loading', entries: [], photos: [] };
    draw();
    return reload();
  }

  /** Leaves the page: nothing of it is drawn or refreshed any more. */
  function close() {
    state.collection = null;
  }

  /** True while a collection is open. */
  function isOpen() {
    return state.collection !== null;
  }

  /** The id of the collection on screen, or null when none is open. */
  function currentId() {
    return state.collection ? state.collection.id : null;
  }

  L.collections.page = { open: open, close: close, isOpen: isOpen, currentId: currentId };
})();
