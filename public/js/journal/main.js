/*
 * The Journal tab host. The Journal holds two panes in one tab: the log (Daily, Month and Future views, js/log/main.js) and the Notebook (the
 * index with its search, the notebooks, collections and notes: js/index/home, js/notebooks, js/journal/notebook.js). There is no switcher row:
 * the Index tab shows the notebook pane on the index and every page (a day, a month, the future log, a collection) opens from it, the Today
 * tab shows the daily page. This file registers the tab with BujoNav.router, shows the pane that is picked, opens a place of the notebook (a
 * day, a month, the future log, a collection) and owns the scan flow: the Scan button runs it from whichever tab is on screen, and a result
 * lands here. It also turns the pages: one swipe, arrow or key walks the paper order (js/log/pages/walk.js) across both panes. Needs js/log/main.js, js/journal/notebook.js, js/log/pages/turn.js, js/log/pages/keys.js and nav/router.js.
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

  /** The page on screen in the pane that is showing, as the paper order names it, or null when that pane shows no page (the notebooks list). */
  function currentPage() {
    return pane === 'log' ? L.main.currentPage() : J.notebook.currentPage();
  }

  /** True while a page of the Journal is on screen and may turn: the tab is shown and its pane has a page. */
  function turning() {
    if (document.getElementById('journal').hidden) return false;
    return pane === 'log' ? L.main.canFlip() : J.notebook.currentPage() !== null;
  }

  /** Opens a page of the paper order: the index and collections in the notebook pane, a day, a month or the future log in the log pane. */
  function openPage(page, direction) {
    if (page.kind === 'index' || page.kind === 'collection') {
      showPane('notebook');
      BujoNav.tabs.mark('heft');
      J.notebook.turnTo(page, direction);
      return;
    }
    pick('log');
    L.main.openPage(page, direction);
  }

  /** The swipe, an arrow, an edge tap or a key: turns to the page that follows ('next') or precedes ('prev') the one on screen in paper order. The ends have none. */
  function turn(direction) {
    var here = turning() ? currentPage() : null;
    var target = here && L.pages.walk.step(here, direction);
    if (target) openPage(target, direction);
  }

  /** Wires the swipe and the keys to the page turn, on the log and on the notebook pane. */
  function wireTurns() {
    var config = { active: turning, onTurn: turn };
    L.pages.turn.init(Object.assign({ roots: [document.getElementById('log'), document.getElementById('notes')] }, config));
    L.pages.keys.init(config);
  }

  J.main = { showLog: showLog, showNotebook: showNotebook, openPlace: openPlace, turn: turn };
  wireTurns();
  BujoNav.router.start('journal', { host: '#journal', show: show, leave: leave, scan: scan, review: review });
})();
