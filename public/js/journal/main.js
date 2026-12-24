/*
 * The Journal tab host. The Journal holds two panes in one tab: the log (Daily, Month and Future views, js/log/main.js) and the Notebook (the
 * index with its search, the notebooks, collections and notes: js/index/home, js/notebooks, js/journal/notebook.js). There is no switcher row:
 * the Index tab shows the notebook pane on the index and every page (a day, a month, the future log, a collection) opens from it, the Today
 * tab shows the daily page. This file registers the tab with BujoNav.router, shows the pane that is picked, opens a place of the notebook (a
 * day, a month, the future log, a collection) and owns the scan flow: the Scan button runs it from whichever tab is on screen, and a result
 * lands here. Needs js/log/main.js, js/journal/notebook.js and nav/router.js.
 */
(function () {
  'use strict';

  var J = window.BujoJournal = window.BujoJournal || {};
  var L = window.BujoLog;

  var HOSTS = { log: 'log', notebook: 'notes' };
  var pane = 'log';

  /** Shows one pane and hides the other. */
  function showPane(name) {
    Object.keys(HOSTS).forEach(function (key) { document.getElementById(HOSTS[key]).hidden = key !== name; });
    pane = name;
  }

  /** Shows a pane and runs what that pane does when it comes to the front: the notebook pane shows its notebooks list, the log shows itself. */
  function pick(name) {
    var from = pane;
    if (from === 'notebook' && name !== 'notebook') J.notebook.leave();
    showPane(name);
    BujoNav.tabs.mark(name === 'notebook' ? 'heft' : 'journal');
    if (name === 'notebook') J.notebook.show();
    else if (from !== 'log') L.main.show();
  }

  /** The Index tab: the notebook pane on the index. */
  function showIndex() {
    showPane('notebook');
    BujoNav.tabs.mark('heft');
    J.notebook.showIndex();
  }

  /** The router shows the tab: the pane that was on screen (the log the first time), or the place a request names. Back to the notebook pane brings back the index when it was the index that was left. */
  function show(ctx) {
    if (ctx.heft || (ctx.back && pane === 'notebook' && J.notebook.onIndex())) { showIndex(); return; }
    if (ctx.daily) {
      if (pane === 'notebook') J.notebook.leave();
      showPane('log');
      BujoNav.tabs.mark('journal');
      L.main.show();
      L.main.showToday();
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

  /** A tapped log page (a day, a month or the future log) opens in the log pane. */
  function openPlace(place) {
    pick('log');
    L.main.show();
    L.main.openPlace(place);
  }

  J.main = { showLog: showLog, showNotebook: showNotebook, openPlace: openPlace };
  BujoNav.router.start('journal', { host: '#journal', show: show, leave: leave, scan: scan, review: review });
})();
