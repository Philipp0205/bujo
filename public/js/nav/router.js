/*
 * The router of the two tabs (Open and Journal, which holds Today). They are one document: each tab's main stays in it, and a tap on another tab hides
 * the old one and shows the new one, so a return is instant and keeps its scroll position. The address follows the tab (/, /open, /journal,
 * the history entries are pushed, so Back returns to the tab before) and a cold load of any of them starts on that tab.
 * No cross-document view transitions: the incoming tab only fades in (AppKit.tabbar.animatePage).
 *
 * Each tab's script calls start(id, view) once. view = { host, show(ctx), leave(), scan(), review(id) }: host is the selector of the tab's
 * element, show runs each time the tab comes to the front (ctx.open asks the Journal for a place), leave runs when another tab is about
 * to replace it (it drops its Back layers). scan and review are what the Scan button and the scan indicator do; only the Journal has them,
 * since the scan flow's results land in the log. boot() runs last (nav/boot.js): it mounts the bar and shows the tab of the address.
 * Needs nav/tabs.js, nav/launch.js, nav/keyboard.js, nav/update.js, ak-tabbar.js. Nothing here knows what a tab looks like.
 */
(function () {
  'use strict';

  var N = window.BujoNav = window.BujoNav || {};

  var views = {};
  var titles = { open: 'bujo', journal: 'bujo' };
  var scrolls = {};
  var current = null;

  /** Which tab an address belongs to. The root and anything unknown is the Journal (Today). */
  function idOf(pathname) {
    var path = pathname.replace(/\/+$/, '') || '/';
    return path === '/open' ? 'open' : 'journal';
  }

  /** The element of a tab. */
  function container(id) {
    return document.querySelector(views[id].host);
  }

  /** Puts a tab on screen: the old one is hidden with its scroll kept, the new one shown, the bar and the title follow. */
  function swap(to, ctx) {
    var from = current;
    if (from && from !== to) {
      scrolls[from] = window.pageYOffset;
      container(from).hidden = true;
    }
    var next = container(to);
    next.hidden = false;
    current = to;
    document.title = titles[to];
    window.scrollTo(0, scrolls[to] || 0);
    N.tabs.mark(to);
    views[to].show(ctx || {});
    AppKit.tabbar.animatePage(next);
  }

  /** Goes to a tab. ctx.open (Journal only) shows a place of the notebook: { view, date } or { view, month, part }. A tap on the tab on screen does nothing
   * except ask a ctx.open place of the Journal. The old tab's leave() runs first, and history changes wait for its Back layer's entry to go. */
  function go(to, ctx) {
    var options = ctx || {};
    if (!views[to]) return;
    if (to === current) { if (options.open || options.heft || options.daily) views[to].show(options); return; }
    if (views[current] && views[current].leave) views[current].leave();
    N.overlays.whenSettled(function () {
      window.history.pushState(null, '', N.tabs.PATHS[to]);
      swap(to, options);
    });
  }

  /** A scan request (the Scan button, a ?scan=1 link, or code): the Journal's own scan, whichever tab is on screen. */
  function scan(ctx) {
    views.journal.scan(ctx || {});
  }

  /** The review of a finished background scan: opened by the Journal, which owns the scan flow. */
  function review(id) {
    views.journal.review(id);
  }

  /** A step in history: shows the tab of the new address. Overlay entries are not tabs. */
  function onPop(event) {
    var state = event.state;
    if (state && state.akOverlay) return;
    var id = idOf(window.location.pathname);
    if (id !== current) swap(id, { back: true });
  }

  /** A link at the first load that asks for a scan (?scan=1) or a review (?review=<id>): the scan flow belongs to the Journal, so the address becomes /journal
   * and the query is dropped, so a refresh does not repeat it. */
  function takeLink() {
    var params = new URLSearchParams(window.location.search);
    var link = { scan: params.has('scan'), review: params.get('review') || '' };
    if (link.scan || link.review) window.history.replaceState(window.history.state, '', N.tabs.PATHS.journal + window.location.hash);
    return link;
  }

  /** The old Inbox address (/?view=inbox) is Today now: the address becomes / and the query is dropped, so the sticky note opens focused. */
  function dropInboxLink() {
    if (new URLSearchParams(window.location.search).get('view') !== 'inbox') return;
    window.history.replaceState(window.history.state, '', '/' + window.location.hash);
  }

  /** The Journal's own queries (?day=, ?view=, ?month=) belong to it, so a link that carries one opens the Journal. */
  function startTab() {
    return idOf(window.location.pathname);
  }

  /** A tab's script: registers its view. */
  function start(id, view) {
    views[id] = view;
  }

  /** The one-time setup of the document, after every tab registered: theme colour, service worker, the bar, Back, then the first show. */
  function boot() {
    N.launch.apply();
    dropInboxLink();
    var link = takeLink();
    var first = link.scan || link.review ? 'journal' : startTab();
    AppKit.themeColor.start();
    AppKit.sw.register({ url: '/sw.js', scope: '/' });
    N.update.start();
    N.keyboard.start();
    Object.keys(views).forEach(function (id) { container(id).hidden = id !== first; });
    N.tabs.mount(first);
    window.addEventListener('popstate', onPop);
    current = first;
    document.title = titles[first];
    views[first].show({ start: true, scan: link.scan, review: link.review, heft: new URLSearchParams(window.location.search).get('view') === 'heft' });
  }

  N.router = { start: start, boot: boot, go: go, scan: scan, review: review };
})();
