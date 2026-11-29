/*
 * The top bar of select mode, on paper: Cancel, the count, "Select day", Copy and one button per select action of the plugins. It replaces the page header while selecting.
 * It builds a node and calls back, nothing else. Needs ak-dom.js and copy.js.
 * options: count, onCancel(), onDay(), onCopy(), actions (a list of { label, testid, onClick() }, in order). Copy and the actions are off while the count is 0. With no actions (the bulk-delete plugin is off) there is no Delete button.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.select = L.select || {};

  /** One text button of the bar. */
  function button(name, label, onclick, extra) {
    return h('button', Object.assign({ class: 'select-btn', type: 'button', 'data-action': name, onclick: onclick }, extra || {}), label);
  }

  /** The button of one plugin action: its testid is the data-action and the test id, and it is off while nothing is ticked. */
  function actionButton(action, count) {
    return button(action.testid, action.label, action.onClick, { 'data-testid': action.testid, disabled: count === 0 });
  }

  /** The bar. */
  function build(options) {
    var words = L.copy.select;
    return h('div', { class: 'select-bar', role: 'toolbar', 'aria-label': words.barLabel, 'data-testid': 'select-bar' },
      button('select-cancel', words.cancel, options.onCancel),
      h('span', { class: 'select-count', 'data-testid': 'select-count', role: 'status' }, words.count(options.count)),
      button('select-day', words.day, options.onDay),
      button('select-copy', words.copy, options.onCopy, { class: 'select-btn select-copy', disabled: options.count === 0 }),
      (options.actions || []).map(function (action) { return actionButton(action, options.count); }));
  }

  L.select.bar = { build: build };
})();
