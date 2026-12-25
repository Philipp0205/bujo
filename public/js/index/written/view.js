/*
 * Handwritten index render functions: one line of the paper index (the topic on the left, the page numbers on the right, in handwriting), the
 * small form that adds or edits a line, and the quiet empty state. They build nodes and call back, they never fetch.
 * Needs ak-dom.js and index/written/copy.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var I = window.BujoIndex = window.BujoIndex || {};

  /** The form of one line: topic and pages fields with Save, Cancel and (for an existing line) Delete. handlers: save(topic, pages) -> promise, cancel(), remove(). */
  function form(entry, handlers) {
    var copy = I.writtenCopy;
    var topic = h('input', { class: 'written-input written-input-topic', type: 'text', maxlength: '80', placeholder: copy.topic, 'aria-label': copy.topic, 'data-testid': 'written-input-topic', value: entry ? entry.topic : '' });
    var pages = h('input', { class: 'written-input written-input-pages', type: 'text', maxlength: '40', inputmode: 'text', placeholder: copy.pages, 'aria-label': copy.pages, 'data-testid': 'written-input-pages', value: entry ? entry.pages : '' });
    var slot = h('p', { class: 'written-error', role: 'alert', 'data-testid': 'written-error', hidden: true });
    var node = h('form', { class: 'written-form', 'data-testid': 'written-form', novalidate: 'novalidate' },
      h('div', { class: 'written-fields' }, topic, pages),
      slot,
      h('div', { class: 'written-actions' },
        h('button', { class: 'paper-link', type: 'submit', 'data-testid': 'written-save' }, copy.save),
        h('button', { class: 'paper-link', type: 'button', 'data-testid': 'written-cancel', onclick: handlers.cancel }, copy.cancel),
        entry ? h('button', { class: 'paper-link written-remove', type: 'button', 'data-testid': 'written-delete', onclick: handlers.remove }, copy.remove) : null));
    node.addEventListener('submit', function (event) {
      event.preventDefault();
      slot.hidden = true;
      handlers.save(topic.value, pages.value).then(null, function (error) {
        slot.textContent = error && error.message ? error.message : copy.saveFailed;
        slot.hidden = false;
      });
    });
    return { node: node, focus: function () { topic.focus(); } };
  }

  /** One line of the index: a button with the topic and its pages (a tap opens the page), and a quiet Edit link. */
  function row(entry, handlers) {
    var copy = I.writtenCopy;
    return h('li', { class: 'written-item', 'data-testid': 'written-row', 'data-id': entry.id },
      h('button', {
        class: 'written-open', type: 'button', 'data-testid': 'written-open', 'aria-label': copy.openLabel(entry.topic, entry.pages), onclick: function () { handlers.open(entry); }
      }, h('span', { class: 'written-topic', 'data-testid': 'written-topic' }, entry.topic), h('span', { class: 'written-pages', 'data-testid': 'written-pages' }, entry.pages)),
      h('button', { class: 'paper-link written-edit', type: 'button', 'data-testid': 'written-edit', 'aria-label': copy.editLabel(entry.topic), onclick: function () { handlers.edit(entry); } }, copy.edit));
  }

  /** The empty state: a quiet paper line that says what to do. */
  function empty() {
    return h('p', { class: 'paper-state written-empty', 'data-testid': 'written-empty' }, I.writtenCopy.empty);
  }

  /** The "+ Add line" link under the index. */
  function addLink(onAdd) {
    return h('button', { class: 'paper-link written-add', type: 'button', 'data-testid': 'written-add', onclick: onAdd }, I.writtenCopy.addLine);
  }

  /** The quiet note under the index when a tapped page is not scanned yet. */
  function note(text) {
    return h('p', { class: 'paper-state written-note', 'data-testid': 'written-note', role: 'status' }, text);
  }

  I.writtenView = { form: form, row: row, empty: empty, addLink: addLink, note: note };
})();
