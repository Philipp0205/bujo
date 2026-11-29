/*
 * The entry action rows of the type picker: one button.collection-toggle per action (label and hint spans) under the important switch.
 * It builds nodes and calls the action, nothing else. Needs ak-dom.js, entry/actions.js and move/pick.js (save, fail).
 * options: close() shuts the picker.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.entry = L.entry || {};

  /** One row: the action's label and, when it has a hint, the hint for this entry. Tapping it runs the action with the picker's close and save. */
  function row(action, entry, close) {
    var ctx = {
      entry: entry, close: close,
      save: function (body) { return L.move.pick.save(entry, body).catch(L.move.pick.fail); }
    };
    return h('button', { class: 'collection-toggle', type: 'button', 'data-testid': action.testid, onclick: function () { action.run(ctx); } },
      h('span', { class: 'collection-toggle-label' }, action.label),
      h('span', { class: 'collection-toggle-hint' }, action.hint ? action.hint(entry) : ''));
  }

  /** The rows for this entry, in order. */
  function build(entry, close) {
    return L.entry.actions.list(entry).map(function (action) { return row(action, entry, close); });
  }

  L.entry.rows = { build: build };
})();
