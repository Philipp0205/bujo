/*
 * The Open tab: a list of every task still open across the pages and the Inbox, grouped by age. It reads GET /api/open and the
 * notebook page numbers, draws them, and reads again each time the tab is shown. The paper is where tasks change; the one exception is
 * Close on a row (after a confirm, with a 5 s Undo), for stale items that never get resolved on paper.
 * Registers with BujoNav.router. Needs log/api.js, log/toast.js, log/offline.js, log/pages/number.js, open/* and nav/router.js.
 */
(function () {
  'use strict';

  var L = window.BujoLog;
  var O = window.BujoOpen;
  var UNDO_MS = 5000;
  var root = document.getElementById('open');
  var state = {
    status: 'loading', entries: [], today: null, numberOfDay: L.pages.number.forDay, confirming: null,
    onRetry: load, onAsk: ask, onKeep: ask.bind(null, null), onClose: close
  };

  /** Draws the tab from the state. */
  function render() {
    root.replaceChildren.apply(root, O.view.page(state));
  }

  /** Opens the close question on one row (or shuts it with null). */
  function ask(id) {
    state.confirming = id;
    render();
  }

  /** Closes the entry by hand, takes its row away and offers Undo. A failure keeps the row and says so. */
  function close(entry) {
    O.actions.close(entry).then(function () {
      state.confirming = null;
      state.entries = state.entries.filter(function (item) { return item.id !== entry.id; });
      render();
      L.toast.showAction(O.copy.closed, O.copy.undo, function () { undo(entry); }, UNDO_MS);
    }, function () {
      L.toast.show(O.copy.closeFailed, 'fail');
    });
  }

  /** Undo: the entry is open again, and a fresh read puts its row back in its place. */
  function undo(entry) {
    O.actions.reopen(entry).then(load, function () { L.toast.show(O.copy.undoFailed, 'fail'); });
  }

  /** A failed read keeps rows that are on screen; with none it says offline or failed. */
  function failed(error) {
    if (state.status === 'ready') return;
    state.status = L.offline.isNetworkMiss(error, navigator.onLine) ? 'offline' : 'error';
  }

  /** Reads the open entries and the page numbers, then draws. */
  function load() {
    state.today = L.dates.todayIso();
    return Promise.all([L.api.listOpen(state.today), L.pages.number.load()]).then(function (results) {
      state.entries = results[0];
      state.status = 'ready';
    }, failed).then(render);
  }

  /** The router shows the tab: draws what is known, then reads again. */
  function show() {
    render();
    load();
  }

  BujoNav.router.start('open', { host: '#open', show: show });
})();
