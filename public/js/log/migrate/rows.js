/*
 * Render functions of the unified migrate list: a day with its rows, and a row (title, earlier moves, the destination chips or the folded
 * result line, the Written down toggle and the Page field). They build nodes and call back, they never fetch.
 * Needs ak-dom.js, copy.js, dates.js, days.js, glyph.js, ink bullets, paper/view.js, migrate/model.js and migrate/choices.js.
 * handlers: run(row, action), written(row), page(row, text).
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.migrate = L.migrate || {};

  /** The quiet lines under a task that was moved before: how often, and from the third time a hint. */
  function movedLines(entry) {
    var before = L.migrate.model.movedBefore(entry);
    if (!before.count) return [];
    var lines = [h('p', { class: 'migrate-moved', 'data-testid': 'migrate-moved' }, L.copy.migrate.movedBefore(before.count))];
    if (before.hint) lines.push(h('p', { class: 'migrate-moved', 'data-testid': 'migrate-moved-hint' }, L.copy.migrate.movedHint));
    return lines;
  }

  /** The tag and time words after a title. The list is about the paper, so the sync words stay out of it. */
  function pills(entry) {
    var items = L.days.entryPills(entry).filter(function (item) { return item.kind !== 'local'; });
    var words = items.reduce(function (parts, item) { return parts.concat(' ', L.glyph.pill(item)); }, []);
    return items.length ? h('span', { class: 'paper-meta' }, words) : null;
  }

  /** The symbol and the title of a row, with its tags and time, and the page mark when the entry is not on paper yet. */
  function head(row) {
    var kind = L.ink.bulletModel.kindOf(row.entry);
    return h('div', { class: 'migrate-head' },
      h('span', { class: 'paper-sym', role: 'img', 'aria-label': L.copy.bulletName(kind) }, L.ink.bullet.node(kind, row.entry.id)),
      h('span', { class: 'paper-body' },
        h('span', { class: 'paper-title', 'data-testid': 'migrate-item' }, [row.entry.title].concat(row.off && !row.written ? [' ', L.paper.view.rowMark()] : [])),
        pills(row.entry)));
  }

  /** The Written down toggle. Once written it stays on (there is no way to take a written mark back). */
  function toggle(row, handlers) {
    return h('button', {
      class: 'migrate-written', type: 'button', role: 'switch', 'aria-checked': String(row.written), 'data-testid': 'migrate-written',
      disabled: row.written || row.busy, onclick: function () { handlers.written(row); }
    }, h('span', { class: 'migrate-written-box', 'aria-hidden': 'true' }, row.written ? '\u2713' : ''), L.copy.migrate.written);
  }

  /** The optional Page field: the notebook page the entry is written on. It saves when the person leaves the field. */
  function pageField(row, handlers) {
    var input = h('input', {
      class: 'migrate-page-input', type: 'text', inputmode: 'numeric', pattern: '[0-9]*', maxlength: 4, autocomplete: 'off',
      'data-testid': 'migrate-page', 'aria-label': L.copy.migrate.page, 'aria-invalid': row.invalid ? 'true' : null, value: row.invalid ? row.text : row.page ? String(row.page) : '',
      onchange: function () { handlers.page(row, input.value, input); }
    });
    return h('label', { class: 'migrate-page' }, h('span', { class: 'migrate-page-label' }, L.copy.migrate.page), input);
  }

  /** The line a decided or written row folds to. */
  function result(row) {
    var word = row.decision ? L.copy.migrate.result[row.decision] : L.copy.migrate.result.written;
    return h('p', { class: 'migrate-result', 'data-testid': 'migrate-result' }, word);
  }

  /** The controls under a row: the Written down toggle and, once decided or written, the Page field. A bad number says so. */
  function controls(row, handlers) {
    return [
      h('div', { class: 'migrate-controls' }, toggle(row, handlers), L.migrate.model.showsPage(row) ? pageField(row, handlers) : null),
      row.invalid ? h('p', { class: 'migrate-invalid', role: 'alert' }, L.copy.migrate.pageInvalid) : null
    ];
  }

  /** The parts of a row by what happened to it: a waiting task shows its earlier moves and the chips, a decided one its result line. */
  function body(row, handlers) {
    var open = L.migrate.model.choosable(row.entry) && !row.decision;
    return [
      row.decision || row.written ? result(row) : null,
      open && !row.written ? movedLines(row.entry) : [],
      open ? L.migrate.choices.chips(row.busy, function (action) { handlers.run(row, action); }) : null,
      controls(row, handlers)
    ];
  }

  /** One row of the list. */
  function rowView(row, handlers) {
    var state = row.decision ? 'decided' : row.written ? 'written' : 'open';
    return h('div', {
      class: 'migrate-row', 'data-id': row.entry.id, 'data-type': row.entry.type, 'data-state': state, 'data-decision': row.decision || null, 'data-testid': 'migrate-row'
    }, head(row), h('div', { class: 'migrate-row-body' }, body(row, handlers)));
  }

  /** A day or a month: its heading and its rows. A month group is headed by the month name. */
  function dayView(group, handlers) {
    var title = group.month ? L.copy.horizon.monthName(group.date.slice(0, 7)) : L.dates.dayHeading(group.date);
    return h('section', { class: 'todo-day', 'data-date': group.date, 'data-horizon': group.month ? 'month' : 'day' },
      h('h3', { class: 'todo-day-head', 'data-testid': 'migrate-day' }, title),
      group.rows.map(function (row) { return rowView(row, handlers); }));
  }

  /** A quiet line: the loading note, the failure, or "Nothing to migrate." */
  function note(text, kind, testid) {
    return h('p', { class: 'todo-note', 'data-state': kind, 'data-testid': testid || null, role: kind === 'error' ? 'alert' : 'status' }, text);
  }

  /** The list for a status: the days with their rows, or a note. */
  function list(state, handlers) {
    if (state.status === 'loading') return note(L.copy.loading, 'loading');
    if (state.status === 'error') return note(L.copy.migrate.failed, 'error');
    if (!state.rows.length) return note(L.copy.migrate.empty, 'empty', 'migrate-empty');
    return L.migrate.model.groups(state.rows).map(function (group) { return dayView(group, handlers); });
  }

  L.migrate.rows = { rowView: rowView, list: list };
})();
