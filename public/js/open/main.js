/*
 * The Migrate tab: the evening step. It reads GET /api/open and the notebook page numbers, draws every open task as a bullet to tap
 * (x, >, <), and keeps what was tapped as a local plan on this phone (open/store.js). A tap never changes an entry: the paper decides,
 * and the next scan sees the x, > or < written there. Plans of entries that are no longer open are dropped. The one exception to paper
 * first is Close on a row (after a confirm, with a 5 s Undo), for stale items that never get resolved on paper.
 * Registers with BujoNav.router. Needs log/api.js, log/toast.js, log/offline.js, log/pages/number.js, open/* and nav/router.js.
 */
(function () {
  'use strict';

  var L = window.BujoLog;
  var O = window.BujoOpen;
  var UNDO_MS = 5000;
  var root = document.getElementById('open');
  var state = {
    status: 'loading', entries: [], today: null, numberOfDay: L.pages.number.forDay, confirming: null, plans: O.store.load(),
    onRetry: load, onAsk: ask, onKeep: ask.bind(null, null), onClose: close, onTap: tap, onTarget: retarget, onAll: markAll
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

  /** Saves plans on this phone and draws them. */
  function keep(plans) {
    state.plans = plans;
    O.store.save(plans);
    render();
  }

  /** Keeps new plans, with a toast whose Undo puts the old plans back. */
  function setPlans(plans, text) {
    var before = state.plans;
    keep(plans);
    L.toast.showAction(text, O.copy.undo, function () { keep(before); }, UNDO_MS);
  }

  /** A tap on a bullet: the plan moves one step (open, x, >, <, open). */
  function tap(entry) {
    var plans = O.plan.cycle(state.plans, entry.id, state.today);
    setPlans(plans, plans[entry.id] ? O.copy.marked(plans[entry.id].mark) : O.copy.cleared);
  }

  /** A tap on the target of a > or <: it goes to the next place it can be written. */
  function retarget(entry) {
    setPlans(O.plan.retarget(state.plans, entry.id, state.today), O.copy.marked(state.plans[entry.id].mark));
  }

  /** One tap for the rest: every unmarked item gets > to tomorrow. */
  function markAll() {
    var count = O.plan.unmarked(state.plans, state.entries).length;
    setPlans(O.plan.allToNext(state.plans, state.entries, state.today), O.copy.markedAll(count));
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

  /** A fresh read of the open list: plans of entries that are no longer open are dropped and saved. */
  function opened(entries) {
    state.entries = entries;
    state.status = 'ready';
    var kept = O.plan.prune(state.plans, entries);
    if (Object.keys(kept).length !== Object.keys(state.plans).length) O.store.save(kept);
    state.plans = kept;
  }

  /** Reads the open entries and the page numbers, then draws. */
  function load() {
    state.today = L.dates.todayIso();
    return Promise.all([L.api.listOpen(state.today), L.pages.number.load()]).then(function (results) {
      opened(results[0]);
    }, failed).then(render);
  }

  /** The router shows the tab: draws what is known, then reads again. */
  function show() {
    render();
    load();
  }

  BujoNav.router.start('open', { host: '#open', show: show });
})();
