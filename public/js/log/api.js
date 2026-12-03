/*
 * Calls to /api/entries. Needs core.js (Bujo.request). A 401 sends the person to sign in.
 * Every function resolves with the parsed data and rejects with an Error that is safe to show.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};

  function call(method, path, body) {
    return Bujo.request(method, path, body, { guarded: true });
  }

  /** The entries from one day to another, both included. */
  function list(from, to) {
    return call('GET', '/api/entries?from=' + from + '&to=' + to).then(function (body) {
      return body.entries;
    });
  }

  /** The entries of a range followed by the traces moves left on its pages (as pseudo entries, see move/traces.js): one list the cache can hold. */
  function listWithTraces(from, to) {
    return call('GET', '/api/entries?from=' + from + '&to=' + to + '&traces=1').then(function (body) {
      return body.entries.concat((body.traces || []).map(L.move.traces.fromServer));
    });
  }

  /** Every open daily task from a day before `day`, however old (the server has no day cap for this one). */
  function listOpenBefore(day) {
    return call('GET', '/api/entries?openBefore=' + day).then(function (body) {
      return body.entries;
    });
  }

  /** The entries from one day to another that are not on paper yet (the server filters), both days included. */
  function listNotOnPaper(from, to) {
    return call('GET', '/api/entries?from=' + from + '&to=' + to + '&onPaper=0').then(function (body) {
      return body.entries;
    });
  }

  /** Says the person wrote an entry on the paper page. Resolves with the entry, which is then on paper. */
  function markWritten(id) {
    return call('POST', '/api/entries/' + encodeURIComponent(id) + '/written').then(function (body) {
      return body.entry;
    });
  }

  /** Keeps the notebook page number of a place: kind is 'day', 'month' or 'future', ref a date or a month (YYYY-MM). Rejects with the server's text in message. */
  function savePaperPage(kind, ref, number) {
    return call('PUT', '/api/index/page', { kind: kind, ref: ref, number: number });
  }

  /** Every free note of any day, newest day first (the Notes screen). */
  function listNotes() {
    return call('GET', '/api/entries?kind=notes').then(function (body) {
      return body.entries;
    });
  }

  /** Every collection (a named page) with its entry count, in the order they were made. */
  function listCollections() {
    return call('GET', '/api/collections').then(function (body) {
      return body.collections;
    });
  }

  /** Every known notebook page (days, month logs, future logs, collections with a number), ascending by number. */
  function listIndex() {
    return call('GET', '/api/index').then(function (body) {
      return body.pages;
    });
  }

  /** Every physical notebook, the active one first: [{ id, name, pageCount, startedOn, endedOn, active }]. */
  function listNotebooks() {
    return call('GET', '/api/notebooks').then(function (body) {
      return body.notebooks;
    });
  }

  /** One notebook with its numbered pages, collections and free notes: { notebook, pages, collections, notes }. */
  function getNotebook(id) {
    return call('GET', '/api/notebooks/' + encodeURIComponent(id));
  }

  /** Starts a new notebook: the active one ends today. Resolves with the new notebook; rejects with the server's text in message. */
  function startNotebook(name, pageCount) {
    return call('POST', '/api/notebooks', { name: name, pageCount: pageCount }).then(function (body) {
      return body.notebook;
    });
  }

  /** A new collection with this name, and its first page number when one is given. Resolves with it (the one that exists already when the name is taken). */
  function createCollection(name, paperPage) {
    var body = { name: name };
    if (typeof paperPage === 'number') body.paperPage = paperPage;
    return call('POST', '/api/collections', body).then(function (res) {
      return res.collection;
    });
  }

  /** Renames a collection. Resolves with it; rejects with status 409 when another collection has the name. */
  function renameCollection(id, name) {
    return call('PATCH', '/api/collections/' + encodeURIComponent(id), { name: name }).then(function (body) {
      return body.collection;
    });
  }

  /** Sets (a whole number) or clears (null) the notebook page number of a collection. Resolves with it; rejects with the server's error text in message. */
  function setCollectionPage(id, page) {
    return call('PATCH', '/api/collections/' + encodeURIComponent(id), { paperPage: page }).then(function (body) {
      return body.collection;
    });
  }

  /** Files a collection (with its extra pages and its page photos) in another notebook. Local only. Resolves with it; rejects with the server's text in message. */
  function setCollectionNotebook(id, notebookId) {
    return call('PATCH', '/api/collections/' + encodeURIComponent(id), { notebookId: notebookId }).then(function (body) {
      return body.collection;
    });
  }

  /** Adds a physical page to a collection, with its notebook number or null. Resolves with { collection, page }; rejects with the server's error text in message. */
  function addCollectionPage(id, number) {
    return call('POST', '/api/collections/' + encodeURIComponent(id) + '/pages', { paperPage: number });
  }

  /** Sets or clears (null) the notebook number of one page of a collection. Resolves with the collection. */
  function setCollectionPageNumber(id, page, number) {
    return call('PATCH', '/api/collections/' + encodeURIComponent(id) + '/pages/' + encodeURIComponent(page), { paperPage: number }).then(function (body) {
      return body.collection;
    });
  }

  /** Deletes a collection with its entries and photos. Nothing goes back to a day. */
  function deleteCollection(id) {
    return call('DELETE', '/api/collections/' + encodeURIComponent(id));
  }

  /** One collection and the entries filed on it, in page order: { collection, entries }. */
  function listCollection(id) {
    return call('GET', '/api/entries?collection=' + encodeURIComponent(id));
  }

  function create(values) {
    return call('POST', '/api/entries', values).then(function (body) {
      return body.entry;
    });
  }

  function update(id, values) {
    return call('PATCH', '/api/entries/' + encodeURIComponent(id), values).then(function (body) {
      return body.entry;
    });
  }

  /** The tags in use, newest first: [{ tag, count, lastUsed }]. Feeds the autocomplete. */
  function listTags() {
    return call('GET', '/api/tags').then(function (body) {
      return body.tags;
    });
  }

  /** Removes an entry from the log (never from Nextcloud). Resolves with the entries left in its day. */
  function remove(id) {
    return call('DELETE', '/api/entries/' + encodeURIComponent(id)).then(function (body) {
      return body.entries;
    });
  }

  /** Swaps an entry with its neighbour in the day ('up' or 'down'). Resolves with the day in its new order. */
  function move(id, direction) {
    return call('POST', '/api/entries/' + encodeURIComponent(id) + '/move', { direction: direction }).then(function (body) {
      return body.entries;
    });
  }

  /** Puts the named entries of one day (slot { date, horizon }) in the order of ids, in the places they held. Resolves with the day in its new order. */
  function reorder(slot, ids) {
    return call('POST', '/api/entries/order', { date: slot.date, horizon: slot.horizon, ids: ids }).then(function (body) {
      return body.entries;
    });
  }

  /** Adds a task as a new last line of a free-form note and takes it off the log. Resolves with { note, entries } (the note, the task's old day). */
  function fileIntoNote(id, noteId) {
    return call('POST', '/api/entries/' + encodeURIComponent(id) + '/into-note', { noteId: noteId });
  }

  /** Asks the server to push an entry again after a failed sync. Resolves with the entry as it is now (pending). */
  function retrySync(id) {
    return call('POST', '/api/entries/' + encodeURIComponent(id) + '/sync').then(function (body) {
      return body.entry;
    });
  }

  /** Stores the scan photo (a JPEG Blob) with a note. Resolves with the entry, which then has hasPhoto. */
  function uploadPhoto(id, blob) {
    return Bujo.upload('/api/entries/' + encodeURIComponent(id) + '/photo', blob, { guarded: true }).then(function (body) {
      return body.entry;
    });
  }

  /** The address of a note's stored photo. The server answers it for the signed-in owner only. */
  function photoUrl(id) {
    return '/api/entries/' + encodeURIComponent(id) + '/photo';
  }

  /** Keeps the photo (a JPEG Blob) of a scanned page. place is { kind, ref, page } (kind day, month or future) or { collection, page } (page 1 when left out). Resolves with the new photo id. */
  function uploadPagePhoto(place, blob) {
    var query = place.collection ? 'collection=' + encodeURIComponent(place.collection) + '&page=' + encodeURIComponent(place.page || 1)
      : 'kind=' + encodeURIComponent(place.kind) + '&ref=' + encodeURIComponent(place.ref) + '&page=' + encodeURIComponent(place.page || 1);
    return Bujo.upload('/api/page-photos?' + query, blob, { guarded: true }).then(function (body) {
      return body.id;
    });
  }

  /** The address of a kept page photo. The server answers it for the signed-in owner only. */
  function pagePhotoUrl(id) {
    return '/api/page-photos/' + encodeURIComponent(id);
  }

  L.api = { uploadPagePhoto: uploadPagePhoto, pagePhotoUrl: pagePhotoUrl, list: list, listWithTraces: listWithTraces, listOpenBefore: listOpenBefore, listNotOnPaper: listNotOnPaper, markWritten: markWritten, savePaperPage: savePaperPage, listNotes: listNotes, listCollections: listCollections, listIndex: listIndex, listNotebooks: listNotebooks, getNotebook: getNotebook, startNotebook: startNotebook, createCollection: createCollection, renameCollection: renameCollection, setCollectionPage: setCollectionPage, setCollectionNotebook: setCollectionNotebook, addCollectionPage: addCollectionPage, setCollectionPageNumber: setCollectionPageNumber, deleteCollection: deleteCollection, listCollection: listCollection, listTags: listTags, create: create, update: update, remove: remove, fileIntoNote: fileIntoNote, move: move, reorder: reorder, retrySync: retrySync, uploadPhoto: uploadPhoto, photoUrl: photoUrl };
})();
