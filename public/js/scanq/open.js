/*
 * Opens the review of a finished scan. The review itself is the existing step of the scan flow (log/scan/flow.js):
 * this only gets the person there from whichever tab the indicator is on: the Journal owns the review and opens it over the tab on screen.
 * Needs nav/router.js when it is there.
 */
(function () {
  'use strict';

  var Q = window.BujoScanq = window.BujoScanq || {};
  var CLOSING_WAIT_MS = 120;

  /** The address that opens the review of a scan when the page in front cannot show it. */
  function addressOf(job) {
    var query = '?review=' + encodeURIComponent(job.id);
    return '/' + query;
  }

  /** True while a sheet or dialog is open: a review never opens over it (the sheet layer takes one sheet at a time). */
  function blocked() {
    return !!(window.BujoNav && window.BujoNav.overlays && window.BujoNav.overlays.busy());
  }

  /** True while a sheet is sliding out: it is about to be gone, so a review that was asked for waits for it (a rescan closes the note sheet in the same tap that starts the camera). */
  function closing() {
    return !!document.querySelector('.ak-sheet-layer.ak-closing');
  }

  /** Opens the review of a ready scan, unless another sheet is open (the scan stays ready, so the person taps again once it is closed). A sheet that is only leaving is waited for. */
  function review(job) {
    if (blocked()) {
      if (closing()) window.setTimeout(function () { review(job); }, CLOSING_WAIT_MS);
      return;
    }
    if (job.kind === 'log' && window.BujoNav && window.BujoNav.router) window.BujoNav.router.review(job.id);
    else window.location.assign(addressOf(job));
  }

  Q.open = { review: review, blocked: blocked };
})();
