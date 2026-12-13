/*
 * The runner of the background scan queue. It lives in the shell (every page loads it), so a scan goes on while the person moves between
 * screens, and it reads the stored jobs at load, so a scan that was cut off by a reload starts again from its stored photo.
 * One job runs at a time, oldest first: each photo of a job is sent once with Bujo.upload and the answer is kept on the job.
 * A job stays stored (photos included) until the review ends or it is discarded; nothing is ever applied here.
 * Needs core.js, scanq/model.js and scanq/store.js. Pages listen with on(); the indicator (pill.js) is one of them.
 */
(function () {
  'use strict';

  var Q = window.BujoScanq = window.BujoScanq || {};

  var jobs = [];
  var listeners = [];
  var loaded = null;

  function newId() {
    var random = window.crypto && window.crypto.randomUUID ? window.crypto.randomUUID() : String(Math.random()).slice(2);
    return 'scan-' + random;
  }

  function find(id) {
    return jobs.filter(function (job) { return job.id === id; })[0] || null;
  }

  function emit() {
    listeners.slice().forEach(function (listener) { listener(jobs.slice()); });
  }

  /** Takes a job into the list (replacing the one with its id), stores it, and tells the listeners. */
  function replace(job) {
    var known = find(job.id);
    jobs = Q.model.sorted(known ? jobs.map(function (item) { return item.id === job.id ? job : item; }) : jobs.concat([job]));
    var stored = Q.store.put(job);
    emit();
    return stored;
  }

  function drop(id) {
    jobs = jobs.filter(function (job) { return job.id !== id; });
    var removed = Q.store.remove(id);
    emit();
    return removed;
  }

  /** The error of a failed send as the job keeps it: the server's status and message, or status 0 when the request never got an answer. */
  function errorOf(error) {
    return { status: error && error.status ? error.status : 0, message: error && error.status && error.message ? error.message : '' };
  }

  /** Sends one photo. Always resolves, with { body } or { error }. */
  function sendOne(job, file) {
    return Bujo.upload(job.path, file, { guarded: true }).then(function (body) { return { body: body }; }, function (error) { return { error: errorOf(error) }; });
  }

  /** Sends the photos of a job one after another. Resolves with one answer per photo. */
  function sendAll(job) {
    var results = [];
    return job.files.reduce(function (chain, file) {
      return chain.then(function () { return sendOne(job, file); }).then(function (result) { results.push(result); });
    }, Promise.resolve()).then(function () { return results; });
  }

  /** Starts the next job when none is running. When one ends, the next starts. A job discarded while it ran drops its answer. */
  function pump() {
    var job = Q.model.next(jobs);
    if (!job) return;
    replace(Q.model.start(job));
    sendAll(job).then(function (results) {
      var current = find(job.id);
      if (current && current.status === 'running') replace(Q.model.finish(current, results, Date.now()));
      pump();
    });
  }

  /** Turns the ready jobs whose draft ran out into failures, so they are never opened on a draft the server has dropped. */
  function expireOld() {
    var now = Date.now();
    jobs.forEach(function (job) {
      var fresh = Q.model.expire(job, now);
      if (fresh !== job) replace(fresh);
    });
  }

  /** Reads the stored jobs once, puts the cut-off ones back in line, and starts working. */
  function init() {
    if (loaded) return loaded;
    loaded = Q.store.all().then(function (stored) {
      jobs = Q.model.sorted(stored.map(Q.model.recover));
      emit();
      expireOld();
      pump();
    });
    return loaded;
  }

  /** Puts a scan in the line. input is { kind, path, files, params }. Resolves with { ok: true, job } or { ok: false, reason } ('jobs', 'bytes' or 'storage'). */
  function add(input) {
    return init().then(function () {
      var bytes = input.files.reduce(function (sum, file) { return sum + file.size; }, 0);
      var reason = Q.model.admit(jobs, bytes);
      if (reason) return { ok: false, reason: reason };
      var job = Q.model.create(input, newId(), Q.model.nextOrder(jobs));
      return replace(job).then(function (stored) {
        if (!stored) { jobs = jobs.filter(function (item) { return item.id !== job.id; }); emit(); return { ok: false, reason: 'storage' }; }
        pump();
        return { ok: true, job: job };
      });
    });
  }

  /** Sends a failed scan again from its stored photos. */
  function retry(id) {
    var job = find(id);
    if (!job || job.status !== 'failed') return;
    replace(Q.model.retry(job));
    pump();
  }

  /** Throws a scan away with its photos. */
  function discard(id) {
    if (find(id)) drop(id);
  }

  /** Marks a ready scan as under review and returns it, or null when it is not ready (or its draft ran out, which turns it into a failure). */
  function beginReview(id) {
    expireOld();
    var job = find(id);
    if (!job || job.status !== 'ready') return null;
    replace(Q.model.review(job));
    return find(id);
  }

  /** The review of a scan ended (applied, skipped or dismissed): its photos are not needed any more. */
  function finishReview(id) {
    drop(id);
  }

  /** The review found the answer unusable (no lines, no text): the scan fails, and Retry reads the stored photo again. */
  function fail(id, error) {
    var job = find(id);
    if (job) replace(Q.model.fail(job, error));
  }

  /** Calls listener with the list of jobs now and after every change. Returns the function that stops it. */
  function on(listener) {
    listeners.push(listener);
    listener(jobs.slice());
    return function () { listeners = listeners.filter(function (item) { return item !== listener; }); };
  }

  /** True while a scan is waiting, being read or under review. */
  function active() {
    return Q.model.active(jobs);
  }

  Q.queue = { active: active, init: init, add: add, retry: retry, discard: discard, beginReview: beginReview, finishReview: finishReview, fail: fail, on: on, get: find };
})();
