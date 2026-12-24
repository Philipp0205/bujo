/*
 * The Notebook pane of the Journal: the front page of the notebook (the index, public/js/index/home) and the screens of the physical notebooks
 * (public/js/notebooks) are drawn into the pane's main element, one at a time. This file does what only the host can: it opens a collection
 * page or the page list of a notebook in place of the screen, sends a tapped log page to the log pane, and brings the index back after a
 * collection that was opened from it. The Journal host (js/journal/main.js) shows the pane and leaves it again; that also closes an open
 * collection page or page list for the notebooks list. Needs the notebooks files, the notes files, the collections files, the index files, the
 * log api, ink and note sheet files, the log row files (for a collection page) and js/journal/main.js.
 */
(function () {
  'use strict';

  var J = window.BujoJournal = window.BujoJournal || {};
  var L = window.BujoLog;
  var pageList = window.BujoIndex.screen;
  var home = window.BujoIndex.home;
  var root = document.getElementById('notes');
  var onIndex = false;

  /** True while a collection page, the page list or the index is drawn into the root: the notebooks screen then leaves the root alone. */
  function suspended() {
    return L.collections.page.isOpen() || pageList.isOpen() || home.isOpen();
  }

  /** Opens the page of a collection in place of the screen. The way back shows the index again when it was opened from there, else reads the notebook again. */
  function openCollection(collection) {
    home.close();
    L.collections.page.open(root, collection, leaveCollection);
  }

  /** Back from a collection page: to the index it was opened from, else to its notebook, so counts are current. */
  function leaveCollection() {
    L.collections.page.close();
    if (onIndex) showIndex();
    else BujoNotebooks.screen.refreshDetail();
  }

  /** Opens the page list of one notebook in place of the screen. The way back shows the notebook again. */
  function openPageList(detail) {
    var read = function () { return L.api.getNotebook(detail.notebook.id).then(function (fresh) { return fresh.pages; }); };
    pageList.open(root, { onBack: leavePageList, onOpen: openPage, read: read });
    window.scrollTo(0, 0);
  }

  /** Back from the page list to the notebook. */
  function leavePageList() {
    pageList.close();
    BujoNotebooks.screen.draw();
  }

  /** The phone's Back on a collection page or the page list: closes it and shows its notebook again. */
  function leaveSub() {
    if (pageList.isOpen()) leavePageList();
    else leaveCollection();
  }

  /** A tapped page: a collection opens its page here, any other page opens in the log pane (a day, the month log or the future log). */
  function openPage(item) {
    var target = BujoIndex.model.targetOf(item);
    if (!target.collection) { J.main.openPlace(target); return; }
    pageList.close();
    openCollection({ id: item.ref, name: item.label || '', count: 0, pages: [{ page: item.page, number: item.number }] });
  }

  /** A tap on the index (or on a search result): a collection opens its page, any other target opens in the log pane. */
  function openTarget(target) {
    if (target.collection) openCollection({ id: target.collection, name: '', count: 0, pages: [] });
    else J.main.openPlace(target);
  }

  /** The notebook's name was tapped: the list of notebooks (switch, start a new one, manage) takes the pane. The Index tab brings the index back. */
  function showNotebooks() {
    home.close();
    onIndex = false;
    return BujoNotebooks.screen.show();
  }

  /** Asks for a name, then opens the new (empty) collection page. */
  function newCollection() {
    L.collections.chooser.askName(openCollection);
  }

  /** The Journal shows the index (the Index tab): the notebook's front page, read again every time. */
  function showIndex() {
    L.collections.page.close();
    pageList.close();
    BujoNotebooks.screen.leave();
    onIndex = true;
    window.scrollTo(0, 0);
    return home.open(root, { onOpen: openTarget, onNotebooks: showNotebooks, onNewCollection: newCollection });
  }

  /** The Journal shows the Notebook pane: leaves an open collection page, page list or the index, then shows the notebooks list. */
  function show() {
    L.collections.page.close();
    pageList.close();
    home.close();
    onIndex = false;
    return BujoNotebooks.screen.show();
  }

  /** The Journal leaves the pane (another pane or tab): the open notebook drops its Back layers and the index stops drawing. */
  function leave() {
    home.close();
    BujoNotebooks.screen.leave();
  }

  /** The page of the notebook pane on screen as the paper order names it ({ kind: 'index' | 'collection', ref }), or null on any other screen of the pane. */
  function currentPage() {
    if (home.isOpen()) return { kind: 'index', ref: 'index' };
    var id = L.collections.page.currentId();
    return id ? { kind: 'collection', ref: id } : null;
  }

  /** Turns to the index or to a collection page, sliding in from the side the page comes from. Back from a collection returns to the index. */
  function turnTo(page, direction) {
    if (page.kind === 'index') showIndex();
    else {
      L.collections.page.close();
      pageList.close();
      BujoNotebooks.screen.leave();
      onIndex = true;
      window.scrollTo(0, 0);
      openCollection({ id: page.ref, name: page.label || '', count: 0, pages: [] });
    }
    L.pages.turn.play(root, direction);
  }

  BujoNotebooks.screen.init(root, { onOpenCollection: openCollection, onOpenPage: openPage, onOpenPageList: openPageList, leaveSub: leaveSub, suspended: suspended });
  J.notebook = {
    show: show, showIndex: showIndex, onIndex: function () { return onIndex; }, leave: leave, openCollection: openCollection,
    currentPage: currentPage, turnTo: turnTo
  };
})();
