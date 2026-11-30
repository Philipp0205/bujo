/*
 * Notes render functions: the two ways to start (a note, a collection), the way into the page list of a notebook, the collection rows, the note title rows and the quiet states. They build nodes and call back,
 * they never fetch. Needs ak-dom.js, notes/copy.js, collections/copy.js, index/copy.js and log/paper/view.js (the page mark).
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var B = window.BujoNotes = window.BujoNotes || {};
  var L = window.BujoLog;

  /** One free note as a title row, in the look of a collection row; the page mark of a note not on paper sits at its end. Opens the note sheet. */
  function noteRow(item, onOpen) {
    return h('li', { class: 'collection-item' },
      h('button', {
        class: 'collection-row note-row', type: 'button', 'data-testid': 'note-row', 'data-id': item.id,
        'aria-label': B.copy.openLabel + ': ' + item.title, onclick: function () { onOpen(item.id); }
      }, h('span', { class: 'collection-row-name' }, item.title),
        item.unwritten ? h('span', { class: 'collection-row-meta' }, L.paper.view.rowMark()) : null));
  }

  /** The start buttons of a notebook, one per action ({ label, testid, run }), in the order given. */
  function actions(items) {
    return h('div', { class: 'notes-actions' }, items.map(function (item) {
      return h('button', { class: 'paper-link tab-button', type: 'button', 'data-action': item.testid, 'data-testid': item.testid, onclick: item.run }, item.label);
    }));
  }

  /** The way into the page list of the notebook: a quiet row with the count of listed pages (left out when the count is not known). */
  function indexEntry(count, onOpen) {
    var copy = window.BujoIndex.copy;
    return h('div', { class: 'notes-index-entry' },
      h('button', {
        class: 'collection-row', type: 'button', 'data-action': 'open-page-list', 'data-testid': 'open-page-list',
        'aria-label': count === null ? copy.entry : copy.entryLabel(count), onclick: onOpen
      }, h('span', { class: 'collection-row-name' }, copy.entry),
        count === null ? null : h('span', { class: 'collection-row-meta' }, h('span', { class: 'collection-row-count', 'data-testid': 'index-count' }, copy.entryCount(count)))));
  }

  /** A small italic heading over a section of the index. */
  function heading(text) {
    return h('h2', { class: 'notes-heading' }, text);
  }

  /** One collection as a row: the name, and how many entries it holds. A tap opens its page. */
  function collectionRow(collection, onOpen) {
    var copy = L.collections.copy;
    var numbers = L.collections.model.numbersOf(collection);
    return h('li', { class: 'collection-item' },
      h('button', {
        class: 'collection-row', type: 'button', 'data-testid': 'collection-row', 'data-id': collection.id,
        'aria-label': copy.openLabel + ': ' + collection.name, onclick: function () { onOpen(collection); }
      }, h('span', { class: 'collection-row-name' }, collection.name),
        h('span', { class: 'collection-row-meta' },
          h('span', { class: 'collection-row-count' }, copy.count(collection.count)),
          numbers.length === 0 ? null : h('span', { class: 'collection-row-page', 'data-testid': 'collection-row-page' }, copy.pageMarks(numbers)))));
  }

  /** The Collections section of the index: its heading and one row per collection. Null when there are none. */
  function collectionList(collections, onOpen) {
    if (!collections.length) return null;
    return h('section', { class: 'notes-section', 'data-testid': 'collection-index' },
      heading(L.collections.copy.indexHeading),
      h('ul', { class: 'collection-list' }, collections.map(function (collection) { return collectionRow(collection, onOpen); })));
  }

  /** The free notes as title rows, with no heading and no photos; they follow the collection rows. Null when there are no notes. */
  function noteList(cards, onOpen) {
    if (!cards.length) return null;
    return h('ul', { class: 'collection-list note-list', 'data-testid': 'note-list' }, cards.map(function (item) { return noteRow(item, onOpen); }));
  }

  /** A quiet line for loading, for an empty list, for no connection and no cached list, and for a failed load with a retry button. */
  function stateNote(kind, onRetry) {
    var copy = B.copy;
    var texts = { error: copy.loadFailed, offline: copy.offlineEmpty };
    var note = h('p', { class: 'paper-state', 'data-state': kind, role: kind === 'error' ? 'alert' : 'status' }, texts[kind] || copy.loading);
    if (kind !== 'error') return note;
    return h('div', null, note,
      h('button', { class: 'paper-link', type: 'button', 'data-action': 'retry', onclick: onRetry }, copy.retry));
  }

  /** The quiet line above the list while the device is offline (the notes shown are the last ones read). */
  function offlineHint() {
    return h('p', { class: 'paper-hint', 'data-testid': 'offline-hint', role: 'status' }, B.copy.offlineHint);
  }

  B.view = { noteList: noteList, collectionList: collectionList, actions: actions, indexEntry: indexEntry, stateNote: stateNote, offlineHint: offlineHint };
})();
