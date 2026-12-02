/*
 * Copy of the background scan indicator and its notice: every word the person reads about a scan that runs in the background. Plain JS.
 * Needs scanq/model.js (the limits it names).
 */
(function () {
  'use strict';

  var Q = window.BujoScanq = window.BujoScanq || {};

  function scans(count) {
    return count + (count === 1 ? ' scan' : ' scans');
  }

  Q.copy = {
    label: 'Page scans',
    /** The indicator while the page is read. count is every scan still to read or to review. */
    running: function (count) { return count > 1 ? 'Reading your page, ' + scans(count) + ' queued' : 'Reading your page\u2026'; },
    ready: function (same) { return same > 1 ? scans(same) + ' ready' : 'Scan ready'; },
    failed: 'Scan failed',
    review: 'Review',
    retry: 'Retry',
    discard: 'Discard',
    dismiss: 'Close',
    /** What the notice says when a scan finishes in the background. */
    notice: { ready: 'Scan ready', failed: 'Scan failed' },
    /** Why a scan failed, one line under the indicator. */
    reasons: {
      unavailable: 'The page could not be read right now.',
      offline: 'No connection. The photo is kept.',
      expired: 'This scan is too old to review. Read the photo again.',
      generic: 'The page could not be read.'
    },
    /** The task scan page after a photo was queued. */
    taskQueued: 'Reading the page in the background. You can leave this page: the scan indicator opens the review when it is ready.',
    /** Why a scan was not queued. */
    refused: {
      jobs: 'You already have ' + Q.model.MAX_JOBS + ' scans waiting. Review or discard one first.',
      bytes: 'The waiting photos take up too much room. Review or discard a scan first.',
      storage: 'This device has no room to keep the photo. Free some space and try again.'
    }
  };
})();
