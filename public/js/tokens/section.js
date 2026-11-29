/*
 * The agent token section of the settings page: a note, the panel of a new token, the create form and the list.
 * The typed name is kept in the state, so a redraw (a scope switch, a revoke) never loses it.
 * Needs ak-dom.js, tokens/copy.js, tokens/data.js and tokens/rows.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var K = window.BujoTokens;

  /** The read or write choice. A tap keeps the typed name and draws the section again. */
  function scopeControl() {
    var state = K.data.state;
    return h('div', { class: 'ak-segment', role: 'group', 'aria-label': K.copy.scopeGroup }, ['read', 'write'].map(function (scope) {
      var on = state.scope === scope;
      return h('button', { type: 'button', class: 'ak-segment-btn' + (on ? ' ak-on' : ''), 'aria-pressed': on ? 'true' : 'false', 'data-scope': scope, onclick: function () {
        K.data.set({ scope: scope });
      } }, K.copy.scopes[scope]);
    }));
  }

  /** The create form: name, access, a slot for errors and the button. */
  function form() {
    var state = K.data.state;
    var slot = h('div', { class: 'bj-slot' });
    var name = h('input', { class: 'ak-input', id: 'token-name', type: 'text', maxlength: '40', placeholder: K.copy.namePlaceholder, oninput: function () {
      state.nameDraft = name.value;
    } });
    if (state.nameDraft) name.value = state.nameDraft;
    return h('form', { class: 'bj-form', novalidate: true, onsubmit: function (event) {
      event.preventDefault();
      K.data.create(name.value, state.scope).catch(function (error) { Bujo.say(slot, error.message); });
    } },
      h('div', { class: 'ak-field' }, h('label', { class: 'ak-label', for: 'token-name' }, K.copy.nameLabel), name),
      h('div', { class: 'ak-field' }, h('span', { class: 'ak-label' }, K.copy.accessLabel), scopeControl()),
      slot,
      h('button', { type: 'submit', class: 'ak-btn ak-btn-accent', 'data-action': 'create-token' }, K.copy.create));
  }

  /** The whole section, drawn from the current state. */
  function section() {
    return h('section', { class: 'bj-section' },
      h('h2', { class: 'bj-group-title' }, K.copy.title),
      h('p', { class: 'bj-note' }, K.copy.hint),
      K.rows.freshPanel(),
      h('div', { class: 'bj-card', 'data-card': 'new-token-form' }, form()),
      K.rows.list());
  }

  K.section = { section: section };
})();
