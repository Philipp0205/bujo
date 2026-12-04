/*
 * The Inbox tab: the entries added on the phone that are not on paper yet, by day. Add a line (a task for today), edit its text or
 * delete it, say it is Written down, or Copy all to write them on the page. An entry leaves the list when it is marked as written or
 * when a scan matches it (the server marks it on paper). The tab opens with its add field focused, so typing works at once, and reads
 * the list again each time it is shown. Registers with BujoNav.router.
 * Needs ak-dom.js, clipboard.js, toast.js, api.js, paper/model.js, inbox/model.js and inbox/view.js.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.inbox = L.inbox || {};

  var state = { entries: [], status: 'loading', today: null, loaded: Promise.resolve() };
  var parts = null;
  var handlers = null;
  var root = document.getElementById('inbox');

  /** Redraws the lists from the state: the sub line, the rows, and the Copy all button. */
  function paint() {
    parts.sub.textContent = L.inbox.view.subText(state);
    parts.slot.replaceChildren.apply(parts.slot, [].concat(L.inbox.view.content(state, handlers)));
    parts.copy.disabled = state.status !== 'ready' || !state.entries.length;
  }

  /** Reads the list into the state and draws it. A failed read shows the failure line. */
  function fill() {
    var range = L.paper.model.range(state.today);
    return L.api.listNotOnPaper(range.from, range.to).then(function (entries) {
      state.entries = entries;
      state.status = 'ready';
    }, function () {
      state.status = 'error';
    }).then(paint);
  }

  /** The actions of the rows and the add field. Each calls the server first, then shows the result; a refusal keeps the list and says so. */
  function handlersOf() {
    var copy = L.copy.inbox;
    var actions = {};
    var failed = function (text) { return function () { L.toast.show(text, 'fail'); return false; }; };
    actions.add = function (text) {
      var values = L.inbox.model.newEntry(text, state.today);
      // A line added while the list is still being read waits for it, so the read cannot overwrite the new line.
      return state.loaded.then(function () { return L.api.create(values); }).then(function (entry) {
        state.entries = state.entries.concat([entry]);
        paint();
        return true;
      }, failed(copy.addFailed));
    };
    actions.edit = function (entry, text) {
      return L.api.update(entry.id, { title: L.inbox.model.titleOf(text) }).then(function (saved) {
        state.entries = L.inbox.model.replace(state.entries, saved);
        paint();
      }, failed(copy.saveFailed));
    };
    actions.remove = function (entry) {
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

  /** Builds the page once, into its host. */
  function build() {
    parts = L.inbox.view.shell(function (text) { return handlers.add(text); }, function () { L.clipboard.copy(state.entries); });
    handlers = handlersOf();
    root.replaceChildren.apply(root, parts.nodes);
    paint();
  }

  /** The router shows the tab: builds it the first time, reads the list again, and puts the focus in the add field. */
  function show() {
    if (!parts) build();
    state.today = L.dates.todayIso();
    state.loaded = fill();
    parts.add.focus();
  }

  BujoNav.router.start('inbox', { host: '#inbox', show: show });
})();
