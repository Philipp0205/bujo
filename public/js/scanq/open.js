/*
 * Opens the review of a finished scan. The review itself is the existing step of the scan flow (log/scan/flow.js):
 * this only gets the person there from whichever screen or page the indicator is on. In the tab pages (one document with a router)
 * the log is shown in place; a page of its own (the backlog) opens the log, which owns the review. Needs nav/router.js when it is there.
 */
(function () {
  'use strict';

  var Q = window.BujoScanq = window.BujoScanq || {};

  /** The address that opens the review of a scan when the page in front cannot show it. */
  function addressOf(job) {
    var query = '?review=' + encodeURIComponent(job.id);
    return '/' + query;
  }

  /** True while a sheet or dialog is open: a review never opens over it (the sheet layer takes one sheet at a time). */
  function blocked() {
    return !!(window.BujoNav && window.BujoNav.overlays && window.BujoNav.overlays.busy());
  }

  /** Opens the review of a ready scan, unless another sheet is open (the scan stays ready, so the person taps again once it is closed). */
  function review(job) {
    if (blocked()) return;
    if (job.kind === 'log' && window.BujoNav && window.BujoNav.router) window.BujoNav.router.review(job.id);
    else window.location.assign(addressOf(job));
  }

  Q.open = { review: review, blocked: blocked };
})();
