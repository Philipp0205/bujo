/*
 * The device storage of the scan queue: one IndexedDB object store that holds the jobs with their photo Blobs, so a queued or finished scan
 * survives a reload. The photos live only here and in the request that reads them; the server keeps no copy. When IndexedDB cannot be
 * opened (a private window, blocked storage) the jobs are held in memory for as long as the page lives, so scanning still works.
 * Every function returns a promise and never rejects.
 */
(function () {
  'use strict';

  var Q = window.BujoScanq = window.BujoScanq || {};

  var DB_NAME = 'bujo-scan-queue';
  var STORE = 'jobs';
  var memory = {};
  var opened = null;

  /** Opens the database once. Resolves with it, or with null when storage is not available. */
  function open() {
    if (opened) return opened;
    opened = new Promise(function (resolve) {
      if (!window.indexedDB) { resolve(null); return; }
      var request = window.indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = function () { request.result.createObjectStore(STORE, { keyPath: 'id' }); };
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { resolve(null); };
      request.onblocked = function () { resolve(null); };
    });
    return opened;
  }

  /** Runs one request of the object store. mode is 'readonly' or 'readwrite'; make(store) returns the IDBRequest. Resolves with its result, or with fallback on a failure. */
  function run(mode, make, fallback) {
    return open().then(function (db) {
      return new Promise(function (resolve) {
        try {
          var request = make(db.transaction(STORE, mode).objectStore(STORE));
          request.onsuccess = function () { resolve(request.result); };
          request.onerror = function () { resolve(fallback); };
        } catch (ignored) {
          resolve(fallback);
        }
      });
    });
  }

  /** Every stored job, in no set order (the model orders them). */
  function all() {
    return open().then(function (db) {
      if (!db) return Object.keys(memory).map(function (id) { return memory[id]; });
      return run('readonly', function (store) { return store.getAll(); }, []);
    });
  }

  /** Stores a job, replacing the one with the same id. Resolves with false when the device refused it (storage full). */
  function put(job) {
    return open().then(function (db) {
      if (!db) { memory[job.id] = job; return true; }
      return run('readwrite', function (store) { return store.put(job); }, null).then(function (key) { return key !== null; });
    });
  }

  /** Removes a job and its photos. */
  function remove(id) {
    return open().then(function (db) {
      if (!db) { delete memory[id]; return null; }
      return run('readwrite', function (store) { return store.delete(id); }, null);
    });
  }

  Q.store = { all: all, put: put, remove: remove };
})();
