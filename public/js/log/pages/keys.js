/*
 * The page turn by keyboard: the right arrow turns to the next page, the left arrow to the previous one. It stays out of the way of typing (a
 * field, a select, an editable node), of a sheet or dialog on screen, and of a key combination (Alt+Left is the browser's own Back).
 * options: active() true while turning is allowed, onTurn('next' | 'prev'). Needs the DOM.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.pages = L.pages || {};

  var DIRECTIONS = { ArrowRight: 'next', ArrowLeft: 'prev' };

  /** True when the key belongs to something else: a modifier, a field being typed in, or a dialog open over the page. */
  function taken(event) {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return true;
    var target = event.target;
    if (target && target.closest && target.closest('input, textarea, select, [contenteditable="true"]')) return true;
    return !!document.querySelector('[role="dialog"]:not([hidden])');
  }

  /** Starts listening. Call once. */
  function init(options) {
    document.addEventListener('keydown', function (event) {
      var direction = DIRECTIONS[event.key];
      if (!direction || taken(event) || !options.active()) return;
      event.preventDefault();
      options.onTurn(direction);
    });
  }

  L.pages.keys = { init: init };
})();
