/*
 * Calls of the handwritten index: read the lines, add, edit and delete one, and add the lines of a reviewed scan (see src/routes/index-entries.ts).
 * Needs core.js (Bujo.request). Every function resolves with the parsed data and rejects with an Error that is safe to show.
 */
(function () {
  'use strict';

  var I = window.BujoIndex = window.BujoIndex || {};
  var BASE = '/api/index/entries';

  function call(method, path, body) {
    return Bujo.request(method, path, body, { guarded: true });
  }

  /** The lines of the active notebook's index in the order written: { notebook, entries }. */
  function list() {
    return call('GET', BASE);
  }

  /** Adds a line at the end. Resolves with the entry. */
  function add(topic, pages) {
    return call('POST', BASE, { topic: topic, pages: pages }).then(function (body) { return body.entry; });
  }

  /** Changes the topic and pages of a line. Resolves with the entry. */
  function update(id, topic, pages) {
    return call('PATCH', BASE + '/' + encodeURIComponent(id), { topic: topic, pages: pages }).then(function (body) { return body.entry; });
  }

  /** Deletes a line. */
  function remove(id) {
    return call('DELETE', BASE + '/' + encodeURIComponent(id));
  }

  /** Adds the lines of a reviewed index page scan: [{ topic, pages }]. A topic that is there already takes the new pages. Resolves with the whole index. */
  function merge(lines) {
    return call('POST', BASE + '/scan', { lines: lines }).then(function (body) { return body.entries; });
  }

  I.writtenApi = { list: list, add: add, update: update, remove: remove, merge: merge };
})();
