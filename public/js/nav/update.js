/*
 * The safe update reload of every page: AppKit.sw.autoReload lets a new build take over and reloads the page, and this guard says when that
 * is safe. It is not safe while the person is typing, has text in the sticky note's field or a row being edited, has a sheet or dialog open
 * (the scan review, the migrate review, any sheet), or has a scan waiting, being read or under review. A lookup that throws counts as not
 * safe, and a page that lacks a part (the settings page has no sticky note or overlays) is not blocked by it. The kit polls canReload again
 * every second, so nothing here asks it to retry. Needs ak-sw-register.js. No UI.
 */
(function () {
  'use strict';

  var N = window.BujoNav = window.BujoNav || {};

  var ADD_FIELD = '.inbox-add .inbox-input';
  var EDIT_FIELD = '.inbox-edit .inbox-input';

  /** A field is focused where the keyboard is, by the kit's own rule. */
  function typing() {
    return !!(AppKit.sw && AppKit.sw.isTypingTarget(document.activeElement));
  }

  /** The sticky note's field holds text that is not sent yet (also while the note is off the page during a redraw). */
  function draft() {
    var fields = Array.prototype.slice.call(document.querySelectorAll(ADD_FIELD));
    var sticky = window.BujoLog && BujoLog.sticky;
    return fields.some(function (field) { return String(field.value).trim() !== ''; }) || !!(sticky && sticky.main && sticky.main.hasDraft());
  }

  /** An Inbox row is open for editing. */
  function editing() {
    return !!document.querySelector(EDIT_FIELD);
  }

  /** A sheet, dialog or review is open (nav/overlays.js). */
  function sheet() {
    return !!(N.overlays && N.overlays.busy());
  }

  /** A scan is waiting, being read or under review (scanq/queue.js). */
  function scanning() {
    return !!(window.BujoScanq && window.BujoScanq.queue && window.BujoScanq.queue.active());
  }

  /** True when no blocking rule applies. A throwing rule blocks, so the guard itself never throws. */
  function canReload() {
    try {
      return !(typing() || draft() || editing() || sheet() || scanning());
    } catch (error) {
      return false;
    }
  }

  /** Starts the kit's safe update reload with the shared guard. Called once per page, next to the service worker registration. */
  function start() {
    return AppKit.sw.autoReload({ canReload: canReload });
  }

  N.update = { canReload: canReload, start: start };
})();
