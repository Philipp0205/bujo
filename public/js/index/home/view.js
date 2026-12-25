/*
 * Index home render functions: the head (notebook name, Index title, Settings), the sections of rows (the core collections, then the logs and the custom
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

  /** One row: name, open count, page number and thumbnail. A tap opens that page. */
  function row(item, ctx) {
    var model = I.homeModel;
    var mark = model.pageMark(item.numbers);
    var open = model.openText(item);
    return h('li', { class: 'index-home-item' },
      h('button', {
        class: 'index-home-row', type: 'button', 'data-testid': 'home-row', 'data-kind': item.kind, 'data-ref': item.ref, 'data-today': model.isToday(item, ctx.today) ? '1' : '0',
        'aria-label': I.homeCopy.openLabel(model.labelOf(item), mark), onclick: function () { ctx.onOpen(item); }
      }, name(item, ctx.today),
      open ? h('span', { class: 'index-open', 'data-testid': 'index-open' }, open) : null,
      h('span', { class: 'index-folio', 'data-testid': 'index-page' }, mark),
      thumb(item)));
  }

  /** One section: its heading and its rows. */
  function section(item, ctx, extra) {
    return h('section', { class: 'index-section', 'data-testid': 'index-section-' + item.key },
      heading(item), h('ul', { class: 'index-home-list' }, item.rows.map(function (entry) { return row(entry, ctx); })), extra || null);
  }

  /** The "+ New collection" link under the collections. */
  function newCollection(onNew) {
    return h('button', { class: 'paper-link index-new', type: 'button', 'data-action': 'new-collection', 'data-testid': 'new-collection', onclick: onNew }, L.collections.copy.newCollection);
  }

  /** One core collection row: its name and page mark. A tap goes to its target, or stays on the index for the Index row. */
  function coreRow(item, ctx) {
    return h('li', { class: 'index-home-item' },
      h('button', {
        class: 'index-home-row', type: 'button', 'data-testid': 'core-row', 'data-core': item.key,
        'aria-label': I.homeCopy.openLabel(item.label, item.mark), onclick: function () { if (item.target) ctx.onTarget(item.target); else ctx.onIndex(); }
      }, h('span', { class: 'index-name', 'data-testid': 'core-name' }, item.label),
      h('span', { class: 'index-folio', 'data-testid': 'core-page' }, item.mark)));
  }

  /** The Core collections section: Index, Future log, Monthly log and Daily log, above the custom collections. */
  function coreSection(home, ctx) {
    var rows = I.homeModel.coreRows(home, ctx.today).map(function (item) { return coreRow(item, ctx); });
    return h('section', { class: 'index-section', 'data-testid': 'index-section-core' },
      heading({ key: 'core', title: I.homeCopy.core.title }), h('ul', { class: 'index-home-list' }, rows));
  }

  /** The sections of the index: the core collections, then the logs and the custom collections. ctx: today, onOpen(row), onTarget(target), onIndex(), onNewCollection(). */
  function sections(home, ctx) {
    var rest = I.homeModel.sections(home).map(function (item) {
      return section(item, ctx, item.key === 'collections' ? newCollection(ctx.onNewCollection) : null);
    });
    return [coreSection(home, ctx)].concat(rest);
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
