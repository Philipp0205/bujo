/*
 * The indicator of the background scan queue: a small pill above the tab bar that is on every page, whichever screen is showing, and a notice
 * above it for a moment when a scan finishes. The pill says a page is being read (with the count when more than one scan is queued), then
 * "Scan ready" with Review, or the failure with Retry and Discard. The notice carries the same action, so a missed notice loses nothing:
 * the pill stays until the scan is reviewed or discarded. While a sheet or dialog is open the notice is held back (the pill still says the scan is
 * ready) and shows once it closes. The pill itself is tappable too. Nothing is applied from here; Review opens the review step (scanq/open.js).
 * Needs ak-dom.js, scanq/model.js, scanq/copy.js, scanq/queue.js and scanq/open.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var Q = window.BujoScanq = window.BujoScanq || {};

  var NOTICE_MS = 8000;
  var HOLD_POLL_MS = 300;
  var root = null;
  var seen = {};
  var noticeTimer = null;
  var held = null;
  var latest = [];
  var holdTimer = null;

  /** The words under a failed pill: why the scan failed. */
  function reasonText(job) {
    var reason = Q.model.reasonOf(job.error);
    return reason.key === 'server' ? reason.message : Q.copy.reasons[reason.key];
  }

  function button(label, action, onclick, disabled) {
    return h('button', { type: 'button', class: 'scanq-btn', 'data-action': action, disabled: !!disabled, onclick: function (event) { event.stopPropagation(); onclick(); } }, label);
  }

  /** The label of the pill for a summary. */
  function labelOf(summary) {
    if (summary.state === 'failed') return Q.copy.failed;
    if (summary.state === 'ready') return Q.copy.ready(summary.same);
    return Q.copy.running(summary.count);
  }

  /** The buttons of the pill for a summary: Review on a ready scan, Retry and Discard on a failed one, none while reading. */
  function actionsOf(summary) {
    var job = summary.job;
    if (summary.state === 'ready') return [button(Q.copy.review, 'scanq-review', function () { Q.open.review(job); }, summary.reviewing)];
    if (summary.state !== 'failed') return [];
    return [
      button(Q.copy.retry, 'scanq-retry', function () { Q.queue.retry(job.id); }),
      button(Q.copy.discard, 'scanq-discard', function () { Q.queue.discard(job.id); })
    ];
  }

  /** What a tap on the pill itself does: opens the review of a ready scan (not while another review is open), retries a failed one, nothing while reading. */
  function tapOf(summary) {
    var job = summary.job;
    if (summary.state === 'ready' && !summary.reviewing) return function () { Q.open.review(job); };
    if (summary.state === 'failed') return function () { Q.queue.retry(job.id); };
    return null;
  }

  /** The pill node, or null when there is nothing to show. */
  function pillOf(summary) {
    if (summary.state === 'idle') return null;
    var state = summary.state === 'waiting' ? 'running' : summary.state;
    var busy = state === 'running';
    var tap = tapOf(summary);
    return h('div', { class: 'scanq-pill', 'data-testid': 'scanq-pill', 'data-state': state, 'data-count': String(summary.count), 'data-tappable': tap ? 'true' : null, role: 'status', onclick: tap },
      h('span', { class: 'scanq-dot', 'data-busy': busy ? 'true' : 'false', 'aria-hidden': 'true' }),
      h('span', { class: 'scanq-text' },
        h('span', { class: 'scanq-label', 'data-testid': 'scanq-label' }, labelOf(summary)),
        state === 'failed' ? h('span', { class: 'scanq-reason', 'data-testid': 'scanq-reason' }, reasonText(summary.job)) : null),
      actionsOf(summary));
  }

  /** Redraws the pill from the jobs. The notice, if one is up, stays. */
  function draw(jobs) {
    var summary = Q.model.summary(jobs);
    var pill = pillOf(summary);
    var notice = root.querySelector('.scanq-notice');
    root.replaceChildren.apply(root, [notice, pill].filter(Boolean));
    root.hidden = !pill && !notice;
    document.documentElement.classList.toggle('has-scanpill', !!pill);
  }

  function hideNotice() {
    window.clearTimeout(noticeTimer);
    var notice = root.querySelector('.scanq-notice');
    if (notice) notice.remove();
    root.hidden = !root.firstChild;
  }

  /** Shows the notice of a scan that just finished: ready (Review) or failed (Retry). It goes by itself, and the pill keeps the same action. */
  function notify(job) {
    var ready = job.status === 'ready';
    var action = ready
      ? button(Q.copy.review, 'scanq-notice-review', function () { hideNotice(); Q.open.review(job); })
      : button(Q.copy.retry, 'scanq-notice-retry', function () { hideNotice(); Q.queue.retry(job.id); });
    hideNotice();
    var notice = h('div', { class: 'scanq-notice', 'data-testid': 'scanq-notice', 'data-state': job.status, 'data-job': job.id, role: ready ? 'status' : 'alert' },
      h('span', { class: 'scanq-text' }, ready ? Q.copy.notice.ready : Q.copy.notice.failed), action);
    root.insertBefore(notice, root.firstChild);
    root.hidden = false;
    noticeTimer = window.setTimeout(hideNotice, NOTICE_MS);
  }

  /** The jobs that just ended while the person was elsewhere: they were reading, waiting or under review a moment ago and are ready or failed now. */
  function finished(jobs) {
    return jobs.filter(function (job) {
      var before = seen[job.id];
      return (job.status === 'ready' || job.status === 'failed') && (before === 'running' || before === 'waiting' || before === 'reviewing');
    });
  }

  /** True while a sheet or dialog is open (nav/overlays.js, when the page has it). */
  function sheetOpen() {
    return !!(window.BujoNav && window.BujoNav.overlays && window.BujoNav.overlays.busy());
  }

  /** Shows the notice held for a scan once no sheet is open, or keeps waiting (checked a few times a second) while one is. */
  function release(jobs) {
    latest = jobs;
    window.clearTimeout(holdTimer);
    var next = Q.model.settleNotice(held, sheetOpen(), jobs);
    held = next.held;
    if (next.notify) notify(next.notify);
    else if (held) holdTimer = window.setTimeout(function () { release(latest); }, HOLD_POLL_MS);
  }

  /** Drops the notice of a scan that is no longer waiting (its review was opened from the pill, or it was discarded), and any notice while a review is open
   * (the pill still says another scan is ready), so a notice never sits over the review. */
  function dropStaleNotice(jobs) {
    var notice = root.querySelector('.scanq-notice');
    if (!notice) return;
    var id = notice.getAttribute('data-job');
    var waiting = jobs.some(function (job) { return job.id === id && (job.status === 'ready' || job.status === 'failed'); });
    var reviewing = jobs.some(function (job) { return job.status === 'reviewing'; });
    if (!waiting || reviewing) hideNotice();
  }

  function onJobs(jobs) {
    var ended = finished(jobs);
    seen = {};
    jobs.forEach(function (job) { seen[job.id] = job.status; });
    dropStaleNotice(jobs);
    draw(jobs);
    if (ended.length) held = ended[ended.length - 1].id;
    release(jobs);
  }

  /** Puts the indicator in the page and starts the queue (which reads the stored jobs). Once per document. */
  function mount() {
    if (root) return;
    root = h('div', { class: 'scanq', 'aria-label': Q.copy.label, 'data-testid': 'scanq', hidden: true });
    document.body.appendChild(root);
    Q.queue.on(onJobs);
    Q.queue.init();
  }

  mount();
})();
