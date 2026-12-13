/*
 * Starts the kit's soft keyboard handling once per page (AppKit.keyboard): while the keyboard covers the tab bar the bar is hidden, and a
 * focused field is scrolled above the keyboard. The bar is the kit's .ak-tabbar, so the kit CSS hides it; css/keyboard.css hides the
 * things that float above it and lifts the sheets. Needs ak-keyboard.js.
 */
(function () {
  'use strict';

  var N = window.BujoNav = window.BujoNav || {};

  /** Starts the keyboard handling with the real bar. Pages without a bar (Settings) find none and the class means "a keyboard is open". */
  function start() {
    return AppKit.keyboard.start({ tabbar: '.ak-tabbar', hideTabbar: true, reveal: true });
  }

  N.keyboard = { start: start };
})();
