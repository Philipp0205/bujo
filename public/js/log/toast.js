/*
 * The paper toast: one short line over the page ("Copied 3"), like a slip of paper. It sits above the tab bar and leaves by itself. It never takes a tap. Needs ak-dom.js. Not the kit's toast, which wears the kit surface.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};

  var SHOW_MS = 2200;
  var node = null;
  var timer = null;

  /** Removes the toast on screen, if any. */
  function hide() {
    window.clearTimeout(timer);
    if (node) node.remove();
    node = null;
  }

  /** Shows a line of text for a moment. kind is 'ok' (a status) or 'fail' (an alert). It replaces the toast already there. */
  function show(text, kind) {
    hide();
    var ok = kind !== 'fail';
    node = h('div', {
      class: 'paper-toast',
      role: ok ? 'status' : 'alert',
      'data-testid': ok ? 'copied-toast' : 'copy-failed-toast'
    }, text);
    document.body.appendChild(node);
    timer = window.setTimeout(hide, SHOW_MS);
  }

  /** Shows a line with one button (Undo) for a few seconds. It takes taps, unlike the plain toast. Replaces the toast already there. */
  function showAction(text, label, onAction, ms) {
    hide();
    node = h('div', { class: 'paper-toast paper-toast-action', role: 'status', 'data-testid': 'undo-toast' },
      h('span', null, text),
      h('button', { class: 'paper-toast-button', type: 'button', onclick: function () { hide(); onAction(); } }, label));
    document.body.appendChild(node);
    timer = window.setTimeout(hide, ms);
  }

  L.toast = { show: show, showAction: showAction };
})();
