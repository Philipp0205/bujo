/*
 * The migrate plans on this phone: a small JSON object in localStorage keyed by entry id. Plans are local only, they never reach the
 * server. A damaged or missing value reads as no plans. Needs nothing.
 */
(function () {
  'use strict';

  var O = window.BujoOpen = window.BujoOpen || {};

  var KEY = 'bujo-migrate-plans';
  var MARKS = ['x', '>', '<'];

  /** Whether a stored value is a plan this app wrote. */
  function valid(plan) {
    return !!plan && MARKS.indexOf(plan.mark) >= 0;
  }

  /** Reads the saved plans; only well-formed ones come back. */
  function load() {
    var plans = {};
    try {
      var stored = JSON.parse(localStorage.getItem(KEY) || '{}');
      Object.keys(stored).forEach(function (id) { if (valid(stored[id])) plans[id] = { mark: stored[id].mark, to: stored[id].to || null }; });
    } catch (error) {
      return {};
    }
    return plans;
  }

  /** Saves the plans. A blocked storage just keeps them for this visit. */
  function save(plans) {
    try {
      localStorage.setItem(KEY, JSON.stringify(plans));
    } catch (error) {
      /* storage blocked */
    }
  }

  O.store = { load: load, save: save, KEY: KEY };
})();
