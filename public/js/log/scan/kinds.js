/*
 * The choices of step 2 of the page type picker: Daily, Monthly and Future for the log, then list, tracker, project and misc for a
 * collection, in that order. No DOM. Needs scan/copy.js (read when asked).
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.scan = L.scan || {};

  var TYPES = ['log', 'collection'];
  var SUBS = { log: ['daily', 'monthly', 'future'], collection: ['list', 'tracker', 'project', 'misc'] };

  /** One choice. Its label is a getter, read when the picker asks, so this file can load before the scan copy. */
  function kind(type, sub) {
    return { type: type, sub: sub, get label() { return L.copy.scan.picker.sub[sub]; } };
  }

  /** The choices of step 2 for a type: [{ type, sub, label }], Daily first in the log. */
  function subs(type) {
    return SUBS[type].map(function (sub) { return kind(type, sub); });
  }

  /** The types of step 1, log first. */
  function types() {
    return TYPES.slice();
  }

  L.scan.kinds = { subs: subs, types: types };
})();
