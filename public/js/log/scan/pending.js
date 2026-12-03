/*
 * The "scan ready" row under the header of the daily log: a persistent way into the review of a finished background scan, next to the pill
 * and the notice that goes by itself. It stays while a log scan is ready and goes when that scan is reviewed or discarded. Like the
 * "Not on paper" count it is patched into the page in place, so the log needs no redraw. Nothing is applied from here.
 * Needs ak-dom.js, log/copy.js, scanq/model.js, scanq/queue.js and scanq/open.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.scan = L.scan || {};

  var ready = { job: null, count: 0 };
  var root = null;

  /** The row for the ready log scans, or null when there are none. A tap opens the review of the oldest one. */
  function row() {
    if (!ready.job) return null;
    var job = ready.job;
    return h('button', {
      class: 'paper-scan-ready', type: 'button', 'data-testid': 'scan-ready-open', 'data-count': String(ready.count),
      onclick: function () { BujoScanq.open.review(job); }
    }, h('span', { class: 'paper-scan-ready-text' }, L.copy.scanReady.row(ready.count)));
  }

  /** The header on screen, if any (the select bar replaces it while selecting, and then there is no row). */
  function head() {
    return root ? root.querySelector('.paper-head') : null;
  }

  /** Puts the row right under the header, or takes it away. */
  function show() {
    var bar = head();
    if (!bar) return;
    var old = root.querySelector('.paper-scan-ready');
    if (old) old.remove();
    var node = row();
    if (node) bar.after(node);
  }

  /** The queue changed: keeps the ready log scans and shows the row for them. */
  function onJobs(jobs) {
    ready = BujoScanq.model.readyOf(jobs, 'log');
    show();
  }

  /** The row node for the page being drawn (the log draws the header, then asks for this). */
  function current() {
    return row();
  }

  /** Tells the module where the header lives and starts listening to the queue. */
  function init(page) {
    root = page;
    BujoScanq.queue.on(onJobs);
  }

  L.scan.pending = { init: init, current: current };
})();
