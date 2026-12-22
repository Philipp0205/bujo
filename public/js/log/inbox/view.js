/*
 * Render functions of the Inbox tab: the page, the add field, a day with its rows, and a row with its three quiet actions
 * (Edit, Delete, Written down). They build nodes and call back, they never fetch. Needs ak-dom.js, copy.js, dates.js, days.js, glyph.js,
 * paper/model.js and inbox/model.js.
 * handlers of the rows: edit(entry, text), remove(entry), written(entry). A row being edited holds its input until Save or Cancel.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.inbox = L.inbox || {};

  /** The tag and time words after a title. The list is about the paper, so the sync words stay out of it. */
  function pills(entry) {
    var items = L.days.entryPills(entry).filter(function (item) { return item.kind !== 'local'; });
    var words = items.reduce(function (parts, item) { return parts.concat(' ', L.glyph.pill(item)); }, []);
    return items.length ? h('span', { class: 'paper-meta' }, words) : null;
  }

  /** A quiet text button of a row. */
  function action(name, label, onClick) {
    return h('button', { class: 'inbox-action', type: 'button', 'data-action': name, onclick: onClick }, label);
  }

  /** The three actions of a row: edit its text, delete it, or say it is written down. A line that is not sent yet can only be deleted. */
  function actions(entry, handlers, onEdit) {
    var copy = L.copy.inbox;
    var remove = action('inbox-delete', copy.remove, function () { handlers.remove(entry); });
    if (entry.pending) return h('span', { class: 'inbox-actions' }, remove);
    return h('span', { class: 'inbox-actions' },
      action('inbox-edit', copy.edit, onEdit),
      remove,
      action('mark-written', copy.written, function () { handlers.written(entry); }));
  }

  /** The quiet mark after the title of a line that waits for a connection: it is on this phone only, not synced yet. */
  function pendingMark(entry) {
    return entry.pending ? h('span', { class: 'inbox-pending', 'data-testid': 'inbox-pending' }, L.copy.inbox.pending) : null;
  }

  /** The row of an entry being edited: its text in a field, with Save and Cancel. Enter saves, Escape cancels. */
  function editRow(entry, handlers, onDone) {
    var copy = L.copy.inbox;
    var input = h('input', { class: 'inbox-input', type: 'text', autocomplete: 'off', value: entry.title, 'aria-label': copy.editLabel, 'data-testid': 'inbox-edit-input' });
    var form = h('form', { class: 'inbox-edit', novalidate: true, onsubmit: function (event) {
      event.preventDefault();
      if (L.inbox.model.titleOf(input.value)) handlers.edit(entry, input.value);
    } }, input,
      h('span', { class: 'inbox-actions' },
        h('button', { class: 'inbox-action', type: 'submit', 'data-action': 'inbox-save' }, copy.save),
        action('inbox-cancel', copy.cancel, onDone)));
    input.addEventListener('keydown', function (event) { if (event.key === 'Escape') { event.stopPropagation(); onDone(); } });
    return { node: form, focus: function () { input.focus(); input.select(); } };
  }

  /** One entry: its symbol, title and inked words, and its actions. Edit swaps the title for a field in place. */
  function row(entry, handlers) {
    var kind = L.ink.bulletModel.kindOf(entry);
    var body = h('span', { class: 'paper-body' });
    var node = h('div', { class: 'todo-row', 'data-id': entry.id, 'data-type': entry.type, 'data-pending': entry.pending ? 'true' : null, 'data-testid': 'inbox-row' },
      h('span', { class: 'paper-sym', role: 'img', 'aria-label': L.copy.bulletName(kind) }, L.ink.bullet.node(kind, entry.id)), body);
    function show() {
      body.replaceChildren.apply(body, [h('span', { class: 'paper-title' }, entry.title), pendingMark(entry), pills(entry), actions(entry, handlers, edit)].filter(Boolean));
    }
    function edit() {
      var form = editRow(entry, handlers, show);
      body.replaceChildren(form.node);
      form.focus();
    }
    show();
    return node;
  }

  /** A day or a month: its heading and its rows. A month group is headed by the month name. */
  function day(group, handlers) {
    var head = group.month
      ? h('h3', { class: 'todo-day-head', 'data-testid': 'inbox-month' }, L.copy.horizon.monthName(group.date.slice(0, 7)))
      : h('h3', { class: 'todo-day-head', 'data-testid': 'inbox-day' }, L.dates.dayHeading(group.date));
    return h('section', { class: 'todo-day', 'data-date': group.date, 'data-horizon': group.month ? 'month' : 'day' },
      head,
      group.entries.map(function (entry) { return row(entry, handlers); }));
  }

  /** A quiet line: the loading note, the failure, or "Everything is on paper." */
  function note(text, kind) {
    return h('p', { class: 'todo-note', 'data-state': kind, role: kind === 'error' ? 'alert' : 'status' }, text);
  }

  /** What the scroll area shows for a status: the days with their rows, or a note. */
  function content(state, handlers) {
    if (state.status === 'loading') return note(L.copy.loading, 'loading');
    if (state.status === 'error') return note(L.copy.inbox.failed, 'error');
    if (!state.entries.length) return note(L.copy.inbox.empty, 'empty');
    return L.paper.model.groups(state.entries).map(function (group) { return day(group, handlers); });
  }

  /** The line under the title: how many entries are left to write down. */
  function subText(state) {
    return state.status === 'ready' && state.entries.length ? L.copy.inbox.sub(state.entries.length) : L.copy.inbox.subEmpty;
  }

  /** The add field: one line and a button. Enter adds. onAdd(text) resolves true when the line was kept, which empties the field. */
  function addForm(onAdd) {
    var copy = L.copy.inbox;
    var input = h('input', { class: 'inbox-input', type: 'text', autocomplete: 'off', placeholder: copy.placeholder, 'aria-label': copy.addLabel, 'data-testid': 'inbox-add-input' });
    var form = h('form', { class: 'inbox-add', novalidate: true, onsubmit: function (event) {
      event.preventDefault();
      if (!L.inbox.model.titleOf(input.value)) return;
      Promise.resolve(onAdd(input.value)).then(function (kept) {
        if (!kept) return;
        input.value = '';
        input.focus();
      });
    } }, input, h('button', { class: 'inbox-action', type: 'submit', 'data-action': 'inbox-add', 'data-testid': 'inbox-add' }, copy.add));
    return { node: form, focus: function () { input.focus(); } };
  }

  /** The Inbox page with the parts the controller redraws: the sub line, the list slot, the add field and the Copy all button. */
  function shell(onAdd, onCopyAll) {
    var parts = {
      sub: h('p', { class: 'inbox-sub', 'data-testid': 'inbox-sub' }),
      slot: h('div', { class: 'todo-list', 'data-testid': 'inbox-list' }),
      add: addForm(onAdd),
      copy: h('button', { class: 'paper-link inbox-copy', type: 'button', 'data-testid': 'copy-all', onclick: onCopyAll }, L.copy.inbox.copyAll)
    };
    parts.nodes = [
      h('div', { class: 'paper-head' }, h('h1', { 'data-testid': 'inbox-title' }, L.copy.inbox.heading), BujoNav.tabs.settingsLink()),
      L.capture.navigation(),
      h('div', { class: 'paper-page', 'data-testid': 'inbox-page' }, parts.sub, parts.add.node, parts.slot, h('div', { class: 'inbox-foot' }, parts.copy))
    ];
    return parts;
  }

  L.inbox.view = { shell: shell, content: content, subText: subText };
})();
