/*
 * The two views of the Index front page: the switch (two paper tabs, "Index | Pages") and the Pages view, the second one. The Pages view is the
 * grid with a cell for every page of the notebook (scanned ones filled and tappable, the grid of the notebook screen) with the generated list of
 * scanned pages (future and monthly logs, daily logs, custom collections) under it, so every scanned page stays reachable. The view the person
 * chose is kept on the phone (index/written/model.js). create({ onOpen(target), onNewCollection }) answers { node, paint(home, ctx), loadGrid(home) }.
 * Needs ak-dom.js, index/home/view.js, index/written/copy.js and model.js, notebooks/model.js, notebooks/view.js and log/api.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var I = window.BujoIndex = window.BujoIndex || {};
  var L = window.BujoLog;

  /** The switch: one paper tab per view, the chosen one marked. onPick(view) runs on a tap. */
  function switcher(view, onPick) {
    var copy = I.writtenCopy.views;
    return h('div', { class: 'index-views', role: 'tablist', 'aria-label': copy.label, 'data-testid': 'index-views' }, I.writtenModel.VIEWS.map(function (name) {
      return h('button', {
        class: 'index-view' + (name === view ? ' on' : ''), type: 'button', role: 'tab', 'aria-selected': name === view ? 'true' : 'false',
        'data-view': name, 'data-testid': 'index-view-' + name, onclick: function () { onPick(name); }
      }, copy[name]);
    }));
  }

  /** The Pages view: the grid slot, filled once the notebook's pages are read, and the generated list. */
  function create(options) {
    var gridSlot = h('div', { 'data-testid': 'index-pages-grid' });
    var listSlot = h('div', { 'data-testid': 'index-pages-list' });
    var node = h('section', { class: 'index-pages', 'data-testid': 'index-pages' }, gridSlot, listSlot);
    var loaded = false;

    /** The grid of every page of the notebook, from its detail. A page with a photo opens the photo, any other scanned page opens itself. */
    function drawGrid(detail) {
      var status = BujoNotebooks.model.pageStatus(detail.pages, detail.notebook.pageCount);
      var open = function (item) { options.onOpen(I.model.targetOf(item)); };
      gridSlot.replaceChildren(BujoNotebooks.view.indexPage(status, open, null));
    }

    /** Reads the notebook's pages once per open and draws the grid. A failed read leaves the list, which has the same pages. */
    function loadGrid(home) {
      if (loaded) return Promise.resolve();
      loaded = true;
      return L.api.getNotebook(home.notebook.id).then(drawGrid, function () { loaded = false; });
    }

    /** Draws the generated list of scanned pages. */
    function paint(home, ctx) {
      listSlot.replaceChildren.apply(listSlot, I.homeView.sections(home, ctx));
    }

    return { node: node, paint: paint, loadGrid: loadGrid };
  }

  I.homeViews = { switcher: switcher, create: create };
})();
