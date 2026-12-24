/*
 * Explicit actions for the entries on a day page that have not been written on paper (Edit, Written down, Delete).
 * Typing a new entry is the sticky note's job (sticky/).
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};

  /** Shows failures without discarding the text the user entered. */
  function failed() {
    L.toast.show(L.copy.capture.failed, 'fail');
  }

  /** Replaces a digital row with a small editable form until it is saved or cancelled. */
  function edit(entry, host, onSaved) {
    var copy = L.copy.capture;
    var input = h('input', { class: 'inbox-input', type: 'text', value: entry.title, 'aria-label': copy.editLabel });
    var save = h('button', { class: 'inbox-action', type: 'submit' }, copy.save);
    var cancel = h('button', { class: 'inbox-action', type: 'button', onclick: onSaved }, copy.cancel);
    var node = h('form', { class: 'inbox-edit', onsubmit: function (event) {
      event.preventDefault();
      var title = input.value.trim();
      if (!title || save.disabled) return;
      save.disabled = true;
      L.api.update(entry.id, { title: title }).then(onSaved, function () { save.disabled = false; failed(); });
    } }, input, save, cancel);
    host.replaceChildren(node);
    input.focus();
  }

  /** Exposes only explicit actions for digital entries; deletion always asks first. */
  function actions(entry, onSaved) {
    var copy = L.copy.capture;
    var host = h('div', { class: 'capture-actions', 'data-testid': 'digital-actions' });
    function button(label, name, run) {
      return h('button', { class: 'inbox-action', type: 'button', 'data-action': name, onclick: run }, label);
    }
    host.append(
      h('span', { class: 'capture-label' }, copy.digital),
      button(copy.edit, 'digital-edit', function () { edit(entry, host, onSaved); }),
      button(copy.written, 'digital-written', function () { L.api.markWritten(entry.id).then(onSaved, failed); }),
      button(copy.remove, 'digital-delete', function () {
        if (window.confirm(copy.confirmDelete)) L.api.remove(entry.id).then(onSaved, failed);
      })
    );
    return host;
  }

  L.capture = { actions: actions };
})();
