/*
 * The Open tab: a read-only list of every task still open across the pages and the Inbox, grouped by age. It reads GET /api/open and the
 * notebook page numbers, draws them, and reads again each time the tab is shown. It has no actions: the paper is where tasks change.
 * Registers with BujoNav.router. Needs log/api.js, log/offline.js, log/pages/number.js, open/* and nav/router.js.
 */
(function () {
  'use strict';

  var L = window.BujoLog;
  var O = window.BujoOpen;
  var root = document.getElementById('open');
  var state = { status: 'loading', entries: [], today: null, numberOfDay: L.pages.number.forDay, onRetry: load };

  /** Draws the tab from the state. */
  function render() {
    root.replaceChildren.apply(root, O.view.page(state));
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
