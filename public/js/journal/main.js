/*
 * The Journal tab host. The Journal holds three panes in one tab, switched by the row at the top of each (the log's switcher): the log
 * (Daily, Month and Future views, js/log/main.js), the Notebook (notebooks, collections, notes and the page index, js/notebooks, js/journal/notebook.js)
 * and Search (js/journal/search). This file registers the tab with BujoNav.router, shows the pane that is picked, opens a place of the
 * notebook (a day, a month, the future log, a collection, a note) and owns the scan flow: the Scan button runs it from whichever tab is
 * on screen, and a result lands here. Needs js/log/main.js, js/journal/notebook.js, js/journal/search/main.js and nav/router.js.
 */
(function () {
  'use strict';

  var J = window.BujoJournal = window.BujoJournal || {};
  var L = window.BujoLog;

  var HOSTS = { log: 'log', notebook: 'notes', search: 'search' };
  var pane = 'log';

  /** The pane a switcher view belongs to: Notebook and Search have their own, every log view (Daily, Month, Future) is the log's. */
  function paneOf(view) {
    return HOSTS[view] && view !== 'log' ? view : 'log';
  }

  /** Shows one pane and hides the others. */
  function showPane(name) {
    Object.keys(HOSTS).forEach(function (key) { document.getElementById(HOSTS[key]).hidden = key !== name; });
    pane = name;
  }

  /** The switcher row for a pane that is not the log (the log draws its own): the same row, the pane's own name pressed. */
  function switcher(view) {
    return L.horizon.switcher.build({ view: view, onPick: pick });
  }

  /** Shows the pane a view belongs to and runs what that pane does when it comes to the front. A log view switches the log to it. */
  function pick(view) {
    var name = paneOf(view);
    var from = pane;
    if (from === 'notebook' && name !== 'notebook') J.notebook.leave();
    showPane(name);
    BujoNav.tabs.mark(name === 'notebook' ? 'heft' : 'journal');
    if (name === 'notebook') J.notebook.show();
    else if (name === 'search') J.search.show();
    else if (from !== 'log') L.main.show();
    if (name === 'log' && view !== 'log' && view !== L.main.view()) L.main.switchView(view);
  }

  /** The router shows the tab: the pane that was on screen (the log the first time), or the place a request names. Back to the notebook pane brings back the grid when it was the grid that was left. */
  function show(ctx) {
    if (ctx.heft || (ctx.back && pane === 'notebook' && J.notebook.onGrid())) {
      showPane('notebook');
      BujoNav.tabs.mark('heft');
      J.notebook.showGrid();
      return;
    }
    if (ctx.daily) {
      if (pane === 'notebook') J.notebook.leave();
      showPane('log');
      BujoNav.tabs.mark('journal');
      L.main.show();
      L.main.switchView('daily');
      return;
    }
    if (ctx.open) { showPane('log'); L.main.show(); L.main.openPlace(ctx.open); return; }
    if (pane === 'log') { showPane('log'); L.main.show(ctx); } else pick(pane);
    if (ctx.scan) scan(ctx);
    else if (ctx.review) review(ctx.review);
  }

  /** Another tab is about to replace the Journal: the notebook drops its Back layers. */
  function leave() {
    if (pane === 'notebook') J.notebook.leave();
  }

  /** The Scan button and every other request for a scan: starts the flow over the tab on screen. */
  function scan(ctx) {
    L.main.scan(ctx);
  }

  /** The review of a finished background scan. */
  function review(id) {
    L.main.review(id);
  }

  /** A scan or a place asks for the log pane on screen: the Journal tab comes to the front first. */
  function showLog() {
    BujoNav.router.go('journal');
    if (pane === 'notebook') J.notebook.leave();
    showPane('log');
    BujoNav.tabs.mark('journal');
    L.main.show();
  }

  /** A saved scan of a note or a collection asks for the notebook, on that collection's page when it names one. */
  function showNotebook(collection) {
    BujoNav.router.go('journal');
    pick('notebook');
    if (collection) J.notebook.openCollection(collection);
  }

  /** A collection page named by its id (a search result) opens in the notebook pane. */
  function showCollection(id) {
    showNotebook({ id: id, name: '', count: 0, pages: [] });
  }

  /** A tapped log page (a day, a month or the future log) opens in the log pane. */
  function openPlace(place) {
    pick('log');
    L.main.show();
    L.main.openPlace(place);
  }

  J.main = { pick: pick, switcher: switcher, showLog: showLog, showNotebook: showNotebook, showCollection: showCollection, openPlace: openPlace };
  BujoNav.router.start('journal', { host: '#journal', show: show, leave: leave, scan: scan, review: review });
})();
