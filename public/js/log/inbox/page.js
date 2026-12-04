/*
 * The Inbox tab: the entries added on the phone that are not on paper yet, by day. Add a line (a task for today), edit its text or
 * delete it, say it is Written down, or Copy all to write them on the page. An entry leaves the list when it is marked as written or
 * when a scan matches it (the server marks it on paper). The tab opens with its add field focused, so typing works at once, and reads
 * the list again each time it is shown. A line added without a connection (or when the server fails) waits in an offline queue on this
 * phone, shows as pending (it can only be deleted) and counts in the list and in Copy all; it is sent when the connection is back or the tab
 * opens. Registers with BujoNav.router.
 * Needs ak-dom.js, clipboard.js, toast.js, api.js, paper/model.js, inbox/model.js, inbox/queue.js, inbox/outbox.js and inbox/view.js.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.inbox = L.inbox || {};

  var state = { entries: [], status: 'loading', today: null, loaded: Promise.resolve() };
  var parts = null;
  var handlers = null;
  var root = document.getElementById('inbox');

  /** What the list shows: the entries the server holds and the lines still waiting in the offline queue. */
  function listed() {
    return L.inbox.queue.merge(state.entries, L.inbox.outbox.items());
  }

  /** Redraws the lists from the state: the sub line, the rows, and the Copy all button. */
  function paint() {
    var shown = { entries: listed(), status: state.status };
    parts.sub.textContent = L.inbox.view.subText(shown);
    parts.slot.replaceChildren.apply(parts.slot, [].concat(L.inbox.view.content(shown, handlers)));
    parts.copy.disabled = shown.status !== 'ready' || !shown.entries.length;
  }

  /** Reads the list into the state and draws it. A failed read shows the failure line, unless lines wait in the queue: those still show. */
  function fill() {
    var range = L.paper.model.range(state.today);
    return L.api.listNotOnPaper(range.from, range.to).then(function (entries) {
      state.entries = entries;
      state.status = 'ready';
    }, function () {
      state.status = L.inbox.outbox.items().length ? 'ready' : 'error';
    }).then(paint);
  }

  /** Sends the waiting lines. Each one the server took replaces its pending row in place (same id), a refused one is said once. */
  function sync() {
    if (!L.inbox.outbox.items().length) return Promise.resolve();
    return L.inbox.outbox.flush().then(function (result) {
      state.entries = result.sent.reduce(function (entries, entry) { return L.paper.model.without(entries, entry.id).concat([entry]); }, state.entries);
      paint();
      if (result.refused.length) L.toast.show(L.copy.inbox.addFailed, 'fail');
    }, function () { /* the queue is kept for the next try */ });
  }

  /** Adds a typed line: it shows at once (sent, or pending in the queue); a refusal keeps the field and says so. */
  function addLine(values) {
    return L.inbox.outbox.add(values).then(function (result) {
      if (result.entry) state.entries = L.paper.model.without(state.entries, result.entry.id).concat([result.entry]);
      paint();
      return true;
    }, function () {
      L.toast.show(L.copy.inbox.addFailed, 'fail');
      return false;
    });
  }

  /** The actions of the rows and the add field. Each calls the server first, then shows the result; a refusal keeps the list and says so. */
  function handlersOf() {
    var copy = L.copy.inbox;
    var actions = {};
    var failed = function (text) { return function () { L.toast.show(text, 'fail'); return false; }; };
    actions.add = function (text) {
      var values = L.inbox.model.newEntry(text, state.today);
      // A line added while the list is still being read waits for it, so the read cannot overwrite the new line.
      return state.loaded.then(function () { return addLine(values); });
    };
    actions.edit = function (entry, text) {
      return L.api.update(entry.id, { title: L.inbox.model.titleOf(text) }).then(function (saved) {
        state.entries = L.inbox.model.replace(state.entries, saved);
        paint();
      }, failed(copy.saveFailed));
    };
    actions.remove = function (entry) {
      if (entry.pending) {
        L.inbox.outbox.discard(entry.id);
        paint();
        return Promise.resolve();
      }
      return L.api.remove(entry.id).then(function () {
        state.entries = L.paper.model.without(state.entries, entry.id);
        paint();
      }, failed(copy.removeFailed));
    };
    actions.written = function (entry) {
      return L.api.markWritten(entry.id).then(function () {
        state.entries = L.paper.model.without(state.entries, entry.id);
        paint();
      }, failed(copy.writtenFailed));
    };
    return actions;
  }

  /** Builds the page once, into its host. Copy all copies the shown lines, the waiting ones too. */
  function build() {
    parts = L.inbox.view.shell(function (text) { return handlers.add(text); }, function () { L.clipboard.copy(listed()); });
    handlers = handlersOf();
    root.replaceChildren.apply(root, parts.nodes);
    paint();
    window.addEventListener('online', sync);
  }

  /** The router shows the tab: builds it the first time, reads the list again, sends the waiting lines, and puts the focus in the add field. */
  function show() {
    if (!parts) build();
    state.today = L.dates.todayIso();
    state.loaded = fill().then(sync);
    parts.add.focus();
  }

  BujoNav.router.start('inbox', { host: '#inbox', show: show });
})();
