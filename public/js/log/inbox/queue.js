/*
 * Pure model of the Inbox's offline queue: the lines typed while the server could not be reached, kept in order until they are sent.
 * Each item has a client-made UUID, which the server takes as the entry id (POST /api/entries is idempotent on it), so a retry, also
 * after a reload in the middle of a send, never adds a line twice. No DOM, no fetch, no words. The storage is passed in (localStorage).
 * Needs nothing.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.inbox = L.inbox || {};

  var KEY = 'bujo-inbox-queue';
  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  /** A queued line sorts after the synced lines of its day, as the server puts a new entry at the end. */
  var LAST = 1e9;

  /** True when the value is a UUID, the shape of an entry id. */
  function isUuid(id) {
    return typeof id === 'string' && UUID.test(id);
  }

  /** The queued item for the values of a new inbox entry ({ date, type, title }), with its client id and the moment it was queued. */
  function newItem(values, id, now) {
    return { id: id, date: values.date, type: values.type, title: String(values.title).trim(), queuedAt: now };
  }

  /** The queue with the item added at the end. An id that is already queued is not added again. */
  function add(items, item) {
    return items.some(function (queued) { return queued.id === item.id; }) ? items : items.concat([item]);
  }

  /** The queue without the item of this id (it was sent). */
  function remove(items, id) {
    return items.filter(function (item) { return item.id !== id; });
  }

  /** True for a stored row that can still be sent. */
  function valid(item) {
    return !!item && isUuid(item.id) && typeof item.date === 'string' && typeof item.type === 'string' && typeof item.title === 'string' && item.title.trim() !== '';
  }

  /** The queue held in storage; an empty one when nothing is stored, the value is broken or storage is blocked. */
  function load(storage) {
    try {
      var rows = JSON.parse(storage.getItem(KEY) || '[]');
      return Array.isArray(rows) ? rows.filter(valid) : [];
    } catch (ignored) {
      return [];
    }
  }

  /** Writes the queue to storage. A blocked or full storage is ignored: the queue still lives in memory for this page. */
  function save(storage, items) {
    try {
      storage.setItem(KEY, JSON.stringify(items));
    } catch (ignored) { /* storage blocked */ }
  }

  /** The queued items as entries the Inbox list can draw: pending tasks, after the synced ones of their day. */
  function shown(items) {
    return items.map(function (item) {
      return {
        id: item.id, date: item.date, horizon: 'day', type: item.type, title: item.title, tags: [], time: null, body: null, indent: 0,
        position: LAST, createdAt: item.queuedAt, sync: 'local', onPaper: false, pending: true
      };
    });
  }

  /** The server's entries followed by the queued ones, leaving out a queued item the server already holds (it was sent but not removed yet). */
  function merge(entries, items) {
    var held = {};
    entries.forEach(function (entry) { held[entry.id] = true; });
    return entries.concat(shown(items.filter(function (item) { return !held[item.id]; })));
  }

  /** True when a failed send is worth queueing and sending again: no answer at all (offline, timeout), a request timeout or a server error. A refusal (4xx) is not. */
  function retryable(error) {
    var status = error && error.status;
    return !status || status === 408 || status >= 500;
  }

  L.inbox.queue = { KEY: KEY, isUuid: isUuid, newItem: newItem, add: add, remove: remove, load: load, save: save, shown: shown, merge: merge, retryable: retryable };
})();
