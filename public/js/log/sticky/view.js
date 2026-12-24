/*
 * Render functions of the sticky note on Today: the note, its lines with their written/undo word, the add row and the copy all word.
 * They build nodes and call back, they never fetch. Needs ak-dom.js, copy.js and sticky/model.js.
 * handlers: add(text, type) resolving true when the line was kept, written(entry), undo(entry), copyAll().
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.sticky = L.sticky || {};

  /** A quiet underlined word of the note. */
  function word(name, label, onClick) {
    return h('button', { class: 'sticky-word', type: 'button', 'data-action': name, onclick: onClick }, label);
  }

  /** The mark after the text of a line that waits for a connection. */
  function pendingMark(entry) {
    return entry.pending ? h('span', { class: 'sticky-pending', 'data-testid': 'sticky-pending' }, L.copy.sticky.pending) : null;
  }

  /** The word at the end of a line: "written" while it is to write down, "undo" once it is ticked. A line not sent yet has none. */
  function lineAction(line, handlers) {
    var copy = L.copy.sticky;
    if (line.entry.pending) return null;
    if (line.written) return word('sticky-undo', copy.undo, function () { handlers.undo(line.entry); });
    return word('sticky-written', copy.written, function () { handlers.written(line.entry); });
  }

  /** One line: its bullet, its text (struck through once written) and its word. */
  function lineNode(line, handlers) {
    var entry = line.entry;
    return h('div', { class: 'sticky-line', 'data-id': entry.id, 'data-type': entry.type, 'data-written': line.written ? 'true' : 'false', 'data-testid': 'sticky-line' },
      h('span', { class: 'sticky-bullet', 'data-testid': 'sticky-bullet', 'aria-hidden': 'true' }, L.copy.sticky.bullets[entry.type]),
      h('span', { class: 'sticky-text', 'data-testid': 'sticky-text' }, entry.title),
      pendingMark(entry),
      lineAction(line, handlers));
  }

  /** The lines of the note as nodes. */
  function lineNodes(lines, handlers) {
    return lines.map(function (line) { return lineNode(line, handlers); });
  }

  /**
   * The add row: a type, the field and a button. Enter adds. add(text, type) resolves true when the line was kept. One line is sent at a time
   * (the button waits); when it was kept the field is emptied, unless the person typed or picked something else in the meantime.
   */
  function addRow(onAdd) {
    var copy = L.copy.sticky;
    var input = h('input', { class: 'inbox-input sticky-input', type: 'text', autocomplete: 'off', placeholder: copy.placeholder, 'aria-label': copy.inputLabel, 'data-testid': 'sticky-input' });
    var type = h('select', { class: 'sticky-type', 'aria-label': copy.typeLabel, 'data-testid': 'sticky-type' },
      L.sticky.model.KINDS.map(function (kind) { return h('option', { value: kind }, L.copy.typeLabels[kind]); }));
    var add = h('button', { class: 'sticky-word', type: 'submit', 'data-action': 'sticky-add', 'data-testid': 'sticky-add' }, copy.add);
    var sending = null;
    function edited() { if (sending) sending.edited = true; }
    input.addEventListener('input', edited);
    type.addEventListener('change', edited);
    function finish(kept) {
      var request = sending;
      sending = null;
      add.disabled = false;
      if (!kept) return;
      if (!request.edited) input.value = '';
      input.focus();
    }
    var form = h('form', { class: 'inbox-add sticky-add', novalidate: true, onsubmit: function (event) {
      event.preventDefault();
      if (sending || !L.sticky.model.titleOf(input.value)) return;
      sending = { edited: false };
      add.disabled = true;
      Promise.resolve(onAdd(input.value, type.value)).then(finish, function () { finish(false); });
    } }, input, type, add);
    return { node: form, input: input };
  }

  /** The note once, with the parts the controller redraws: the title, the lines slot, the add row and the copy all word. */
  function shell(handlers) {
    var copy = L.copy.sticky;
    var add = addRow(handlers.add);
    var parts = {
      title: h('h2', { class: 'sticky-title', 'data-testid': 'sticky-title' }, copy.title),
      slot: h('div', { class: 'sticky-lines' }),
      input: add.input,
      copy: word('sticky-copy', copy.copyAll, handlers.copyAll)
    };
    parts.copy.setAttribute('data-testid', 'copy-all');
    parts.node = h('section', { class: 'sticky-note', 'data-testid': 'sticky-note', 'aria-label': copy.title },
      parts.title, parts.slot, add.node, h('div', { class: 'sticky-foot' }, parts.copy));
    return parts;
  }

  L.sticky.view = { shell: shell, lineNodes: lineNodes };
})();
