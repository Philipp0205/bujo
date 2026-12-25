/*
 * Index home render functions: the head (notebook name, Index title, Settings), the sections of rows (the Index row, then the Future, Monthly and Daily logs and the custom
 * collections, each row with its page number, open count, today mark and photo thumbnail) and the quiet states. They build nodes and call back,
 * they never fetch. Needs ak-dom.js,
 * index/home/copy.js, index/home/model.js, log/scan/marker.js (the heading squiggle), log/api.js (photo address) and nav/tabs.js (Settings link).
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var I = window.BujoIndex = window.BujoIndex || {};
  var L = window.BujoLog;

  /** The head: the notebook's name (a button that opens the notebooks, "Notebooks" until the name is known), the italic title and the Settings link. */
  function head(notebook, onNotebooks) {
    var name = notebook ? notebook.name : I.homeCopy.notebooks;
    var button = h('button', { class: 'index-notebook', type: 'button', 'data-testid': 'index-notebook', 'aria-label': I.homeCopy.notebookLabel(name), onclick: onNotebooks }, name);
    return h('div', { class: 'index-head' },
      h('div', { class: 'index-titles' }, button, h('h1', { 'data-testid': 'index-home-title' }, I.homeCopy.title)),
      BujoNav.tabs.settingsLink());
  }

  /** A section heading in handwriting over a pen squiggle. */
  function heading(section) {
    return h('h2', { class: 'index-heading', 'data-testid': 'index-heading' },
      h('span', { class: 'hand-underlined' }, section.title, L.scan.marker.squiggle('index|' + section.key)));
  }

  /** The small photo of a page, or a dashed empty frame while it has none. */
  function thumb(row) {
    if (!row.photo) return h('span', { class: 'index-thumb none', 'data-testid': 'index-thumb', 'data-photo': '0', 'aria-hidden': 'true' });
    return h('span', { class: 'index-thumb', 'data-testid': 'index-thumb', 'data-photo': '1', 'aria-hidden': 'true' },
      h('img', { class: 'index-thumb-img', src: L.api.pagePhotoUrl(row.photo), alt: '', loading: 'lazy' }));
  }

  /** The name of a row; today's row is set in italic with a small "today" after it. */
  function name(row, today) {
    var model = I.homeModel;
    var mark = model.isToday(row, today) ? h('span', { class: 'index-today', 'data-testid': 'index-today' }, I.homeCopy.today) : null;
    return h('span', { class: 'index-name', 'data-testid': 'index-name' }, model.labelOf(row), mark);
  }

  /** The button of a row: name, open count, page number and thumbnail. A tap opens that page. */
  function rowButton(item, ctx, nameNode) {
    var model = I.homeModel;
    var mark = model.pageMark(item.numbers);
    var open = model.openText(item);
    return h('button', {
      class: 'index-home-row', type: 'button', 'data-testid': 'home-row', 'data-kind': item.kind, 'data-ref': item.ref, 'data-today': model.isToday(item, ctx.today) ? '1' : '0',
      'aria-label': I.homeCopy.openLabel(model.labelOf(item), mark), onclick: function () { ctx.onOpen(item); }
    }, nameNode,
    open ? h('span', { class: 'index-open', 'data-testid': 'index-open' }, open) : null,
    h('span', { class: 'index-folio', 'data-testid': 'index-page' }, mark),
    thumb(item));
  }

  /** One row of a list. */
  function row(item, ctx) {
    return h('li', { class: 'index-home-item' }, rowButton(item, ctx, name(item, ctx.today)));
  }

  /** The heading that is also the page's own row (the Future log): the heading words are the tap target, with the page mark and photo beside them. */
  function headRow(item, ctx) {
    var label = h('span', { class: 'index-name', 'data-testid': 'index-name' },
      h('span', { class: 'hand-underlined' }, I.homeModel.labelOf(item), L.scan.marker.squiggle('index|' + item.kind)));
    return h('h2', { class: 'index-heading index-head-row', 'data-testid': 'index-heading' }, rowButton(item, ctx, label));
  }

  /** One section: its heading (or its own row as the heading) and its rows. A section with no rows still shows its heading. */
  function section(item, ctx, extra) {
    var top = item.head ? headRow(item.head, ctx) : heading(item);
    var list = item.rows.length ? h('ul', { class: 'index-home-list' }, item.rows.map(function (entry) { return row(entry, ctx); })) : null;
    return h('section', { class: 'index-section', 'data-testid': 'index-section-' + item.key }, top, list, extra || null);
  }

  /** The "+ New collection" link under the collections. */
  function newCollection(onNew) {
    return h('button', { class: 'paper-link index-new', type: 'button', 'data-action': 'new-collection', 'data-testid': 'new-collection', onclick: onNew }, L.collections.copy.newCollection);
  }

  /** The Index row, first on the page: the front page itself, so a tap stays here. */
  function indexSection(ctx) {
    var item = I.homeModel.indexRow();
    return h('section', { class: 'index-section', 'data-testid': 'index-section-index' }, h('ul', { class: 'index-home-list' },
      h('li', { class: 'index-home-item' }, h('button', {
        class: 'index-home-row index-self-row', type: 'button', 'data-testid': 'index-row',
        'aria-label': I.homeCopy.openLabel(item.label, item.mark), onclick: ctx.onIndex
      }, h('span', { class: 'index-name', 'data-testid': 'index-row-name' }, item.label),
      h('span', { class: 'index-folio', 'data-testid': 'index-row-page' }, item.mark)))));
  }

  /** The sections of the index: the Index row, then the Future, Monthly and Daily logs and the custom collections. ctx: today, onOpen(row), onIndex(), onNewCollection(). */
  function sections(home, ctx) {
    var rest = I.homeModel.sections(home).map(function (item) {
      return section(item, ctx, item.key === 'collections' ? newCollection(ctx.onNewCollection) : null);
    });
    return [indexSection(ctx)].concat(rest);
  }

  /** A quiet line for loading, no connection, and a failed load with a retry button. */
  function stateNote(kind, onRetry) {
    var copy = I.homeCopy;
    var text = { error: copy.loadFailed, offline: copy.offline }[kind] || copy.loading;
    var note = h('p', { class: 'paper-state', 'data-state': kind, role: kind === 'error' ? 'alert' : 'status' }, text);
    if (kind !== 'error') return note;
    return h('div', null, note, h('button', { class: 'paper-link', type: 'button', 'data-action': 'retry', onclick: onRetry }, copy.retry));
  }

  I.homeView = { head: head, sections: sections, stateNote: stateNote };
})();
