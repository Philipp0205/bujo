/*
 * The Notebook pane of the Journal: the screen of the physical notebooks (public/js/notebooks) is drawn into the pane's main element, and this
 * file does what only the host can: it opens a collection page or the page list of a notebook in place of the screen, and sends a tapped
 * log page to the log pane. The Journal host (js/journal/main.js) shows the pane and leaves it again; that also closes an open collection
 * page or page list for the notebooks list. Needs the notebooks files, the notes files, the collections files, the index files, the log
 * api, ink and note sheet files, the log row files (for a collection page) and js/journal/main.js.
 */
(function () {
  'use strict';

  var J = window.BujoJournal = window.BujoJournal || {};
  var L = window.BujoLog;
  var pageList = window.BujoIndex.screen;
  var root = document.getElementById('notes');

  /** True while a collection page or the page list is drawn into the root: the notebooks screen then leaves the root alone. */
  function suspended() {
    return L.collections.page.isOpen() || pageList.isOpen();
  }

  /** Opens the page of a collection in place of the screen. The way back reads the notebook again, so counts are current. */
  function openCollection(collection) {
    L.collections.page.open(root, collection, leaveCollection);
  }

  /** Back from a collection page to its notebook. */
  function leaveCollection() {
    L.collections.page.close();
    BujoNotebooks.screen.refreshDetail();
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

  /** The Journal shows the Notebook pane: leaves an open collection page or the page list, then shows the notebooks list. */
  function show() {
    L.collections.page.close();
    pageList.close();
    return BujoNotebooks.screen.show();
  }

  /** The Journal leaves the pane (another pane or tab): the open notebook drops its Back layers. */
  function leave() {
    BujoNotebooks.screen.leave();
  }

  BujoNotebooks.screen.init(root, {
    onOpenCollection: openCollection, onOpenPage: openPage, onOpenPageList: openPageList, leaveSub: leaveSub, suspended: suspended,
    switcher: function () { return J.main.switcher('notebook'); }
  });
  J.notebook = { show: show, showGrid: function () { L.collections.page.close(); pageList.close(); return BujoNotebooks.screen.showGrid(); }, leave: leave, onGrid: BujoNotebooks.screen.onGrid, openCollection: openCollection };
})();
