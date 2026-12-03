/*
 * The one "Migrate" button of the daily log header: the way into the unified migrate sheet. It shows the size of the list when it is not 0.
 * Builds a node and calls back, no fetch. Needs ak-dom.js and copy.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.migrate = L.migrate || {};

  /** Shows the count on a button that exists: the label with the number after it, nothing extra at zero. */
  function setCount(button, count) {
    var words = L.copy.migrate;
    button.textContent = count ? words.open + ' ' + count : words.open;
    button.setAttribute('aria-label', words.openLabel(count));
    button.setAttribute('data-count', String(count));
  }

  /** The header button that opens the sheet. It is always there, so the way in never moves. */
  function control(count, onOpen) {
    var button = h('button', { class: 'paper-todo', type: 'button', 'data-action': 'migrate-open', 'data-testid': 'migrate-open', onclick: onOpen });
    setCount(button, count);
    return button;
  }

  L.migrate.button = { control: control, setCount: setCount };
})();
