/*
 * Pure model of the background scan queue: what a job is, how it moves (waiting, running, ready, reviewing, failed), which job runs next,
 * whether another one fits, and what the indicator has to show. No DOM, no fetch, no storage, no strings (copy.js words everything).
 * A job is { id, kind, path, files, params, bytes, status, results, error, createdAt, readyAt }. files are the photo Blobs, kept on this
 * device until the scan is reviewed or discarded; results hold one answer ({ body } or { error }) per file once the job is ready.
 * Every function returns new objects and leaves its input alone, so the runner decides what to store.
 */
(function () {
  'use strict';

  var Q = window.BujoScanq = window.BujoScanq || {};

  var MAX_JOBS = 5;
  var MAX_BYTES = 60 * 1024 * 1024;
  /** The server forgets a draft after 24 hours (src/scan/store.ts). The margin keeps a review from opening on a draft that is about to go. */
  var DRAFT_TTL_MS = 24 * 60 * 60 * 1000;
  var EXPIRY_MARGIN_MS = 5 * 60 * 1000;

  /** The error of a job whose draft ran out. The photo is still stored, so Retry reads it again. */
  var EXPIRED = { expired: true, status: 0, message: '' };

  function copyOf(job, change) {
    return Object.assign({}, job, change);
  }

  /** The place a new job takes in the line: one after the last stored one, so the order holds even when two jobs share a clock tick. */
  function nextOrder(jobs) {
    return jobs.reduce(function (top, job) { return Math.max(top, job.order); }, 0) + 1;
  }

  /** The jobs in the order they were added. */
  function sorted(jobs) {
    return jobs.slice().sort(function (a, b) { return a.order - b.order; });
  }

  /** A new job in the waiting state. input is { kind, path, files, params }; order comes from nextOrder. */
  function create(input, id, order) {
    var bytes = input.files.reduce(function (sum, file) { return sum + file.size; }, 0);
    return {
      id: id, kind: input.kind, path: input.path, files: input.files, params: input.params || {}, bytes: bytes,
      status: 'waiting', results: [], error: null, order: order, readyAt: 0
    };
  }

  /** '' when a job of this many bytes fits next to the stored ones, else 'jobs' (too many scans) or 'bytes' (too many photo bytes). */
  function admit(jobs, bytes) {
    if (jobs.length >= MAX_JOBS) return 'jobs';
    var held = jobs.reduce(function (sum, job) { return sum + job.bytes; }, 0);
    return held + bytes > MAX_BYTES ? 'bytes' : '';
  }

  /** The job to run next: the oldest waiting one, and none while another job runs (one at a time). */
  function next(jobs) {
    if (jobs.some(function (job) { return job.status === 'running'; })) return null;
    return sorted(jobs.filter(function (job) { return job.status === 'waiting'; }))[0] || null;
  }

  /** A job found in storage after a reload: what was running or under review starts over from the stored photo or its answers. */
  function recover(job) {
    if (job.status === 'running') return copyOf(job, { status: 'waiting' });
    if (job.status === 'reviewing') return copyOf(job, { status: 'ready' });
    return job;
  }

  function start(job) {
    return copyOf(job, { status: 'running', error: null });
  }

  /** True when every answer is an error: the scan read nothing, so it fails as a whole. */
  function allFailed(results) {
    return results.length > 0 && results.every(function (result) { return !!result.error; });
  }

  /** The job once its photos were sent. results has one entry per file: { body } or { error: { status, message } }. */
  function finish(job, results, now) {
    if (allFailed(results)) return fail(job, results[0].error);
    return copyOf(job, { status: 'ready', results: results, error: null, readyAt: now });
  }

  /** The job as a failure. The photos stay, so Retry can send them again. */
  function fail(job, error) {
    return copyOf(job, { status: 'failed', error: error, results: [] });
  }

  /** A failed job waiting for another go. */
  function retry(job) {
    return copyOf(job, { status: 'waiting', error: null, results: [] });
  }

  function review(job) {
    return copyOf(job, { status: 'reviewing' });
  }

  /** True when a ready job is too old to trust its draft. */
  function isStale(job, now) {
    return job.status === 'ready' && now - job.readyAt > DRAFT_TTL_MS - EXPIRY_MARGIN_MS;
  }

  /** The job with its draft run out turned into a failure that Retry can mend; any other job unchanged. */
  function expire(job, now) {
    return isStale(job, now) ? fail(job, EXPIRED) : job;
  }

  var PRIORITY = ['failed', 'ready', 'running', 'waiting'];

  /** Why a job failed, as a key copy.js words ('expired', 'offline', 'unavailable', 'generic') or 'server' when the server gave a message that is safe to show. */
  function reasonOf(error) {
    if (!error) return { key: 'generic', message: '' };
    if (error.expired) return { key: 'expired', message: '' };
    if (!error.status) return { key: 'offline', message: '' };
    if (error.status === 502 || error.status === 503) return { key: 'unavailable', message: '' };
    return error.message ? { key: 'server', message: error.message } : { key: 'generic', message: '' };
  }

  /**
   * What the indicator shows. state is 'idle' (nothing to show), 'failed', 'ready', 'running' or 'waiting'; job is the one the buttons act on
   * (the oldest of the highest state); count is how many scans are still to come or to review (a scan under review is not counted);
   * reviewing says a review is open, so another cannot open over it.
   */
  function summary(jobs) {
    var shown = sorted(jobs).filter(function (job) { return job.status !== 'reviewing'; });
    var reviewing = jobs.length > shown.length;
    for (var i = 0; i < PRIORITY.length; i++) {
      var of = shown.filter(function (job) { return job.status === PRIORITY[i]; });
      if (of.length) return { state: PRIORITY[i], job: of[0], count: shown.length, same: of.length, reviewing: reviewing };
    }
    return { state: 'idle', job: null, count: 0, same: 0, reviewing: reviewing };
  }

  /**
   * The notice of a finished scan while a sheet or dialog may be open. heldId is the scan whose notice is waiting (or null). Returns
   * { notify, held }: notify is the job to show the notice for now (or null), held is the id still waiting. A scan that is no longer
   * ready or failed (reviewed, discarded, retried) loses its notice, and nothing shows while busy.
   */
  function settleNotice(heldId, busy, jobs) {
    if (!heldId) return { notify: null, held: null };
    var job = jobs.filter(function (item) { return item.id === heldId; })[0];
    if (!job || (job.status !== 'ready' && job.status !== 'failed')) return { notify: null, held: null };
    return busy ? { notify: null, held: heldId } : { notify: job, held: null };
  }

  /** The oldest ready scan of a kind, and how many of that kind are ready: what the daily log offers to review. { job: null, count: 0 } when none. */
  function readyOf(jobs, kind) {
    var ready = sorted(jobs).filter(function (job) { return job.status === 'ready' && job.kind === kind; });
    return { job: ready[0] || null, count: ready.length };
  }

  /** True while any scan is waiting to be read, being read, or under review: the app should not reload under it. */
  function active(jobs) {
    return jobs.some(function (job) { return job.status === 'waiting' || job.status === 'running' || job.status === 'reviewing'; });
  }

  Q.model = {
    active: active, settleNotice: settleNotice, readyOf: readyOf,
    MAX_JOBS: MAX_JOBS, MAX_BYTES: MAX_BYTES, DRAFT_TTL_MS: DRAFT_TTL_MS, nextOrder: nextOrder, sorted: sorted, create: create, admit: admit, next: next, recover: recover,
    start: start, finish: finish, fail: fail, retry: retry, review: review, isStale: isStale, expire: expire, reasonOf: reasonOf, summary: summary
  };
})();
