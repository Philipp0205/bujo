/*
 * The Inbox's offline queue at work: sends a typed line, keeps it on this device when the server cannot be reached or fails, and sends
 * the queue again later. A line goes to POST /api/entries with its client id, so a repeat of the same line is answered with the stored
 * entry and never adds a second one, also when the page was reloaded in the middle of a send. The queue lives in localStorage and a line
 * leaves it only once the server has it. Order is kept: while lines are queued a new line joins the end and the queue is sent in order.
 * Needs log/api.js and inbox/queue.js. No DOM, no words.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.inbox = L.inbox || {};

  /** A request that has not answered by then counts as a missed connection. It may still arrive, which the client id makes harmless. */
  var TIMEOUT_MS = 10000;
  var items = null;
  var flushing = null;

  /** The queued items, read from storage the first time. */
  function queued() {
    if (!items) items = L.inbox.queue.load(window.localStorage);
    return items;
  }

  function store(next) {
    items = next;
    L.inbox.queue.save(window.localStorage, items);
  }

  /** A fresh client id for a line. */
  function newId() {
    return window.crypto.randomUUID();
  }

  /** The request of a queued item: its values with the client id, and a timeout that rejects like a missed connection. */
  function post(item) {
    var request = L.api.create({ id: item.id, date: item.date, type: item.type, title: item.title });
    var timeout = new Promise(function (resolve, reject) { window.setTimeout(function () { reject(new Error('timeout')); }, TIMEOUT_MS); });
    return Promise.race([request, timeout]);
  }

  /** Sends the queued items one after the other, oldest first. An item leaves the queue when the server has it. The run stops at a failure
   * that is worth retrying (the rest waits), and drops an item the server refused so it cannot block the others. Resolves with { sent, refused }. */
  function run() {
    var result = { sent: [], refused: [] };
    function next() {
      var item = queued()[0];
      if (!item) return Promise.resolve(result);
      return post(item).then(function (entry) {
        store(L.inbox.queue.remove(queued(), item.id));
        result.sent.push(entry);
        return next();
      }, function (error) {
        if (L.inbox.queue.retryable(error)) return result;
        store(L.inbox.queue.remove(queued(), item.id));
        result.refused.push(item);
        return next();
      });
    }
    return next();
  }

  /** Sends what is queued, one run at a time: a second call while a run is going gets the same run. */
  function flush() {
    if (!flushing) flushing = run().then(function (result) { flushing = null; return result; }, function (error) { flushing = null; throw error; });
    return flushing;
  }

  /**
   * Adds a typed line. With nothing queued it is sent at once; if that fails in a way worth retrying (offline, timeout, 5xx) it is queued.
   * With lines queued it joins their end and the queue is sent. Resolves with { entry } when the server has it, or { queued } when it waits.
   * Rejects with the server's refusal (a 4xx), which is never queued.
   */
  function add(values) {
    var item = L.inbox.queue.newItem(values, newId(), Date.now());
    if (queued().length) return waitInQueue(item);
    return post(item).then(function (entry) { return { entry: entry }; }, function (error) {
      if (!L.inbox.queue.retryable(error)) throw error;
      return waitInQueue(item);
    });
  }

  /** Queues the item and tries to send the queue. Rejects when the server refused this very line. */
  function waitInQueue(item) {
    store(L.inbox.queue.add(queued(), item));
    return flush().then(function (result) {
      var sent = result.sent.filter(function (entry) { return entry.id === item.id; })[0];
      if (result.refused.some(function (refused) { return refused.id === item.id; })) throw new Error('refused');
      return sent ? { entry: sent } : { queued: item };
    });
  }

  /** Takes a waiting line out of the queue (the person deleted it before it was sent). */
  function discard(id) {
    store(L.inbox.queue.remove(queued(), id));
  }

  L.inbox.outbox = { items: queued, add: add, flush: flush, discard: discard };
})();
