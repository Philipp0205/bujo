/*
 * The index home: the front page of the notebook, drawn into the Notebook pane inside the notebook frame (dot grid, page edges, page number 1).
 * The head names the notebook and opens the notebooks; under it the search field and a switch between two views: the handwritten index (the
 * default: the lines of the paper index as written, see index/written/) and the Pages view (a grid with a cell for every page, and the list of
 * scanned pages under it, see home/views.js). The chosen view is kept on the phone. While a text is typed the search results replace both.
 * It reads GET /api/index/home each time it opens (the pages the app knows, and the order for a swipe: log/pages/walk.js takes the read, so a
 * swipe off the index needs no read), keeps its own state and hands every tap to the host:
 * handlers.onOpen(target) (a place of the log, or { collection }), handlers.onNotebooks() and handlers.onNewCollection(). A failed read shows
 * the quiet error or offline note. Needs ak-dom.js, index/home/*, index/written/*, index/search/*, log/frame/view.js, log/api.js, log/dates.js and log/offline.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var I = window.BujoIndex = window.BujoIndex || {};
  var L = window.BujoLog;
  var FIRST_PAGE = 1;

  var state = { open: false, status: 'loading', home: null, today: '', view: 'index' };
  var slots = null;
  var handlers = null;

  /** The page number of the index itself in the bottom corner, in handwriting, like the number of a daily page. */
  function pageNumber() {
    return h('span', { class: 'page-number', 'data-testid': 'page-number', role: 'img', 'aria-label': L.copy.pages.notebookPage(FIRST_PAGE) }, String(FIRST_PAGE));
  }

  /** Draws the head: the notebook's name once it is known. */
  function paintHead() {
    slots.head.replaceChildren(I.homeView.head(state.home && state.home.notebook, handlers.onNotebooks));
  }

  /** Shows the chosen view, marks its tab and, for the Pages view, reads the grid. */
  function paintView() {
    slots.views.replaceChildren(I.homeViews.switcher(state.view, pickView));
    slots.written.node.hidden = state.view !== 'index';
    slots.pages.node.hidden = state.view !== 'pages';
    if (state.view === 'pages') slots.pages.loadGrid(state.home);
  }

  /** A tap on a tab of the switch: shows that view and remembers it on the phone. */
  function pickView(view) {
    state.view = view;
    I.writtenModel.writeView(view);
    paintView();
  }

  /** Draws the loading, error or offline note, or both views once the home is read. */
  function paintBody() {
    var ready = state.status === 'ready';
    if (ready) slots.note.replaceChildren();
    else slots.note.replaceChildren(I.homeView.stateNote(state.status, load));
    slots.content.hidden = !ready;
    if (!ready) return;
    var ctx = {
      today: state.today, onOpen: function (row) { handlers.onOpen(I.homeModel.targetOf(row)); },
      onIndex: function () { slots.head.scrollIntoView({ block: 'start' }); }, onNewCollection: handlers.onNewCollection
    };
    slots.written.paint(state.home);
    slots.pages.paint(state.home, ctx);
    paintView();
  }

  /** While a text is typed the search results replace the views. */
  function setMode(searching) {
    slots.body.hidden = searching;
    slots.search.results.hidden = !searching;
  }

  /** Reads the index from the server and draws it. A read that fails for lack of a connection says so quietly. */
  function load() {
    state.today = L.dates.todayIso();
    state.status = 'loading';
    paintBody();
    return L.api.indexHome(state.today).then(function (home) {
      if (!state.open) return;
      state.home = home;
      L.pages.walk.take(home, state.today);
      state.status = 'ready';
      paintHead();
      paintBody();
    }, function (error) {
      if (!state.open) return;
      state.status = L.offline.isNetworkMiss(error, navigator.onLine) ? 'offline' : 'error';
      paintBody();
    });
  }

  /** Builds the page once per open: the frame, the head, the search and the body slots. */
  function build(root) {
    var search = I.search.create({ onOpen: handlers.onOpen, onMode: setMode });
    var written = I.written.create({ onOpen: handlers.onOpen });
    var pages = I.homeViews.create({ onOpen: handlers.onOpen });
    slots = { head: h('div'), views: h('div'), note: h('div'), written: written, pages: pages, search: search };
    slots.content = h('div', null, slots.views, written.node, pages.node);
    slots.body = h('div', { class: 'index-body' }, slots.note, slots.content);
    var page = h('div', { class: 'paper-page index-home', 'data-testid': 'index-home' }, slots.head, search.field, search.results, slots.body, pageNumber());
    root.replaceChildren.apply(root, L.frame.nodes({ ribbon: false }).concat([page]));
    setMode(false);
    paintHead();
  }

  /** Opens the index into the root. handlers: onOpen(target), onNotebooks(), onNewCollection(). */
  function open(into, given) {
    handlers = given;
    state = { open: true, status: 'loading', home: null, today: '', view: I.writtenModel.readView() };
    build(into);
    slots.written.load();
    return load();
  }

  /** Leaves the screen: nothing of it is drawn any more. */
  function close() {
    state.open = false;
  }

  function isOpen() {
    return state.open;
  }

  I.home = { open: open, close: close, isOpen: isOpen };
})();
