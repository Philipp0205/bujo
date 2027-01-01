/*
 * Pure model of the export request: turns the migration plans kept on this phone into the rows of the export's migrationPlans list,
 * and builds the request path. No DOM, no fetch, no words. Needs log/dates.js (addDays).
 */
(function () {
  'use strict';

  var E = window.BujoExport = window.BujoExport || {};

  /** The longest request path the server reads (PLANS_MAX_CHARS in src/export/plans.ts, plus the encoding). */
  var PLANS_MAX_CHARS = 12000;

  /** The destination of one plan as an export row, or null when the format has none (x: done, < to the tasks list). */
  function rowOf(id, plan, today) {
    if (plan.mark === '>' && plan.to === 'tomorrow') return { entryId: id, kind: 'day', date: window.BujoLog.dates.addDays(today, 1) };
    if (plan.mark === '>' && plan.to === 'month') return { entryId: id, kind: 'month', month: today.slice(0, 7), log: 'monthly' };
    if (plan.mark === '<' && /^\d{4}-\d{2}$/.test(plan.to || '')) return { entryId: id, kind: 'month', month: plan.to, log: 'future' };
    return null;
  }

  /** The export rows of the saved plans ({ entryId: { mark, to } }), in entry id order. */
  function rows(plans, today) {
    return Object.keys(plans).sort().map(function (id) { return rowOf(id, plans[id], today); }).filter(Boolean);
  }

  /** The JSON the request carries for the rows, or null when it is too long for the server to read. */
  function encode(list) {
    var json = JSON.stringify(list);
    return json.length > PLANS_MAX_CHARS ? null : json;
  }

  /** The path of the export request, with the plans when there are any. */
  function path(json) {
    return '/api/export' + (json && json !== '[]' ? '?plans=' + encodeURIComponent(json) : '');
  }

  E.model = { rows: rows, encode: encode, path: path };
})();
