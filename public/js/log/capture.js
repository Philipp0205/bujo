/*
 * Inline capture and explicit actions for entries that have not been written on paper.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  var drafts = {};
  var pending = {};
  var forms = {};

  /** Shows failures without discarding the text the user entered. */
  function failed() {
    L.toast.show(L.copy.capture.failed, 'fail');
  }

  /** Adds a task, note or event to the day currently on screen. */
  function form(date, onSaved) {
    var copy = L.copy.capture;
    var input = h('input', { class: 'inbox-input', type: 'text', autocomplete: 'off', placeholder: copy.placeholder, 'aria-label': copy.label, 'data-testid': 'daily-add-input' });
    var type = h('select', { class: 'capture-type', 'aria-label': copy.type },
      ['task', 'note', 'event'].map(function (kind) { return h('option', { value: kind }, L.copy.typeLabels[kind]); }));
    function keepDraft() {
      drafts[date] = { text: input.value, type: type.value, focused: false };
      if (pending[date]) pending[date].edited = true;
    }
    input.addEventListener('input', keepDraft);
    type.addEventListener('change', keepDraft);
    var submit = h('button', { class: 'inbox-action', type: 'submit', 'data-testid': 'daily-add' }, copy.add);
    submit.disabled = !!pending[date];
    var node = h('form', { class: 'inbox-add capture-add', 'data-date': date, onsubmit: function (event) {
      event.preventDefault();
      var title = input.value.trim();
      if (!title || pending[date]) return;
      var request = pending[date] = { edited: false };
      submit.disabled = true;
      L.api.create({ date: date, type: type.value, title: title }).then(function () {
        delete pending[date];
        var current = forms[date];
        if (!request.edited) {
          if (current && current.isConnected) current.querySelector('input').value = '';
          delete drafts[date];
        }
        if (current && current.isConnected) current.querySelector('button').disabled = false;
        onSaved();
      }, function () {
        delete pending[date];
        var current = forms[date];
        if (current && current.isConnected) current.querySelector('button').disabled = false;
        failed();
      });
    } }, type, input, submit);
    forms[date] = node;
    return node;
  }

  /** Keeps an unfinished line through a refresh or a page turn. */
  function remember(root) {
    var form = root.querySelector('.capture-add');
    if (!form) return;
    var input = form.querySelector('input');
    var select = form.querySelector('select');
    drafts[form.dataset.date] = { text: input.value, type: select.value, focused: document.activeElement === input };
  }

  /** Restores the draft for the day that just rendered. */
  function restore(root) {
    var form = root.querySelector('.capture-add');
    if (!form) return;
    var draft = drafts[form.dataset.date];
    if (!draft) return;
    var input = form.querySelector('input');
    input.value = draft.text;
    form.querySelector('select').value = draft.type;
    if (draft.focused) input.focus({ preventScroll: true });
    draft.focused = false;
  }

  /** Reports drafts from other days so an update cannot discard them. */
  function hasDraft() {
    return Object.keys(drafts).some(function (date) { return drafts[date].text.trim() !== ''; });
  }

  /** Replaces a digital row with a small editable form until it is saved or cancelled. */
  function edit(entry, host, onSaved) {
    var copy = L.copy.capture;
    var input = h('input', { class: 'inbox-input', type: 'text', value: entry.title, 'aria-label': L.copy.inbox.editLabel });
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

  /** Keeps scan, inbox and open tasks available without giving them primary tabs. */
  function navigation() {
    var copy = L.copy.capture;
    function link(id, label) {
      return h('a', { class: 'paper-link', href: BujoNav.tabs.PATHS[id], onclick: function (event) {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        BujoNav.router.go(id);
      } }, label);
    }
    return h('nav', { class: 'capture-nav', 'aria-label': copy.more },
      h('button', { class: 'paper-link', type: 'button', 'data-testid': 'scan-page', onclick: function () { BujoNav.router.scan(); } }, copy.scan),
      link('inbox', copy.inbox),
      link('open', copy.open));
  }

  L.capture = { form: form, actions: actions, navigation: navigation, remember: remember, restore: restore, hasDraft: hasDraft };
})();
