/*
 * Opens the review of a finished scan. The review itself is the existing step of the scan flow (log/scan/flow.js, or scan.js for a task scan):
 * this only gets the person there from whichever screen or page the indicator is on. In the tab pages (one document with a router)
 * the log is shown in place; a page of its own (the backlog, the task scan) opens the page that owns the review. Needs nav/router.js
 * when it is there. A task scan page registers its own opener with onTask, so a review on that page needs no navigation.
 */
(function () {
  'use strict';

  var Q = window.BujoScanq = window.BujoScanq || {};
  var taskOpener = null;

  /** The address that opens the review of a scan when the page in front cannot show it. */
  function addressOf(job) {
    var query = '?review=' + encodeURIComponent(job.id);
    return job.kind === 'task' ? '/scan' + query : '/' + query;
  }

  /** The task scan page says how it opens a review itself (opener(id)). */
  function onTask(opener) {
    taskOpener = opener;
  }

  /** Opens the review of a ready scan. */
  function review(job) {
    if (job.kind === 'task' && taskOpener) taskOpener(job.id);
    else if (job.kind === 'log' && window.BujoNav && window.BujoNav.router) window.BujoNav.router.review(job.id);
    else window.location.assign(addressOf(job));
  }

  Q.open = { review: review, onTask: onTask };
})();
