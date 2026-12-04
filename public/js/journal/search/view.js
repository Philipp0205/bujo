/*
 * Render functions of the Journal search: the field, the notes under it and the result rows. A row shows the type symbol, the text and where
 * it stands (its day, its month, or "Note"). They build nodes and call back, they never fetch. Needs ak-dom.js, log/copy.js, log/dates.js,
 * log/ink/bullet*.js, journal/search/copy.js, journal/search/model.js and nav/tabs.js (the Settings link).
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var J = window.BujoJournal = window.BujoJournal || {};
  var L = window.BujoLog;

  /** The words at the right of a row: "Note" for a free note, a month for a month or future line, else its day ("Wednesday 18.11"). */
  function whereText(result) {
    if (J.searchModel.isNote(result)) return J.searchCopy.note;
    if (result.horizon === 'month-calendar' || result.horizon === 'month-task' || result.horizon === 'future') return L.copy.horizon.monthName(result.date.slice(0, 7));
    return L.dates.dayHeading(result.date);
  }

  /** One result: a button with the type symbol, the text and where it stands. */
  function row(result, onOpen) {
    var kind = L.ink.bulletModel.kindOf(result);
    return h('button', {
      class: 'search-row', type: 'button', 'data-testid': 'search-result', 'data-id': result.id, 'data-type': result.type,
      'aria-label': J.searchCopy.openLabel(result.title), onclick: function () { onOpen(result); }
    },
    h('span', { class: 'paper-sym', role: 'img', 'aria-label': L.copy.bulletName(kind) }, L.ink.bullet.node(kind, result.id)),
    h('span', { class: 'search-text' }, result.title),
    h('span', { class: 'search-where', 'data-testid': 'search-where' }, whereText(result)));
  }

  /** A quiet line under the field: the hint, the loading note, the failure, the offline note or "nothing found". */
  function note(kind) {
    var copy = J.searchCopy;
    var text = { hint: copy.hint, loading: copy.loading, error: copy.failed, offline: copy.offline, none: copy.none }[kind];
    return h('p', { class: 'todo-note', 'data-state': kind, 'data-testid': 'search-note' }, text);
  }

  /** The results area for a state: { status, results, onOpen }. */
  function body(state) {
    if (state.status !== 'ready') return note(state.status);
    if (!state.results.length) return note('none');
    return h('div', { class: 'search-results', 'data-testid': 'search-results' }, state.results.map(function (result) { return row(result, state.onOpen); }));
  }

  /** The search field: one line that reports each change. */
  function field(onInput) {
    var input = h('input', {
      class: 'inbox-input search-input', type: 'search', autocomplete: 'off', placeholder: J.searchCopy.placeholder,
      'aria-label': J.searchCopy.label, 'data-testid': 'search-input'
    });
    input.addEventListener('input', function () { onInput(input.value); });
    return input;
  }

  /** The head of the pane: the italic title and the Settings link. */
  function head() {
    return h('div', { class: 'paper-head' }, h('h1', { 'data-testid': 'search-title' }, J.searchCopy.title), BujoNav.tabs.settingsLink());
  }

  J.searchView = { body: body, field: field, head: head };
})();
