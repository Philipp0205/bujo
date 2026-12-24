/*
 * Focus on open: when the app opens on today's daily page, the sticky note's input takes focus so the keyboard can come up. The log asks
 * for it once (want) and offers a moment after each draw (attempt). It runs at most once, and only when nothing else has the screen:
 * the what's-new boot is done, the page is ready and is today, no sheet is open and the person is not typing elsewhere.
 * A touch, a key or a scroll of the sheet before then means the person is already busy, so the ask is dropped.
 * Needs nav/overlays.js.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  var pending = false;
  var watch = null;
  var BUSY_EVENTS = ['scroll', 'pointerdown', 'touchstart', 'wheel', 'keydown'];

  /** Drops the ask and stops listening: the person got there first, or the ask was answered. */
  function cancel() {
    pending = false;
    if (!watch) return;
    BUSY_EVENTS.forEach(function (name) { watch.root.removeEventListener(name, cancel); });
    watch = null;
  }

  /** Asks for the focus once the first page is ready. root is the sheet; any touch, key or scroll on it cancels the ask. */
  function want(root) {
    pending = true;
    watch = { root: root };
    BUSY_EVENTS.forEach(function (name) { root.addEventListener(name, cancel, { passive: true }); });
  }

  /** True when the person is already typing in a field of the page. */
  function typing(root) {
    var active = document.activeElement;
    return !!active && root.contains(active) && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName);
  }

  /** True when focus must not move: the log is hidden, a sheet is open, or the person is typing. */
  function blocked(root) {
    return root.offsetParent === null || BujoNav.overlays.busy() || typing(root);
  }

  /** True when the field is on screen above the tab bar. On a long day it is not, and focus would scroll the sheet to it, so it stays unfocused. */
  function inView(input) {
    var bar = document.querySelector('.ak-tabbar');
    var limit = bar ? bar.getBoundingClientRect().top : window.innerHeight;
    var box = input.getBoundingClientRect();
    return box.top >= 0 && box.bottom <= limit;
  }

  /** Focuses the sticky note input of today's page if it was asked for and the screen is ready. ctx: { root, armed, ready, view, date, today }. */
  function attempt(ctx) {
    if (!pending || !ctx.armed || !ctx.ready) return;
    cancel();
    if (ctx.view !== 'daily' || ctx.date !== ctx.today || blocked(ctx.root)) return;
    var input = ctx.root.querySelector('[data-testid="sticky-input"]');
    if (input && inView(input)) input.focus({ preventScroll: true });
  }

  L.focus = { want: want, attempt: attempt };
})();
