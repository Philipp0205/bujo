/*
 * Pure rules of the capture side of a migration scan: the role of each photo (yesterday's page with the > marks, today's page, or another page
 * where items went), the defaults, the cycle a tap on the chip makes, what is missing before Done works, and the day yesterday defaults to.
 * No DOM, no fetch, no strings (the words are in scan/copy.js). Needs dates.js.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.scan = L.scan || {};

  var ROLES = ['yesterday', 'today', 'other'];

  /** The role a photo starts with, by how many photos came before it: the first is yesterday's page, the second today's, the rest other pages. */
  function defaultRole(count) {
    return ROLES[Math.min(count, ROLES.length - 1)];
  }

  /** The role a tap on the chip switches to. */
  function next(role) {
    return ROLES[(ROLES.indexOf(role) + 1) % ROLES.length];
  }

  /** What is missing before the pages can be read: 'yesterday' (not exactly one yesterday page), 'other' (no page to move items to), else ''. */
  function problem(roles) {
    var yesterdays = roles.filter(function (role) { return role === 'yesterday'; }).length;
    if (yesterdays !== 1) return 'yesterday';
    return roles.length - yesterdays >= 1 ? '' : 'other';
  }

  /** The day yesterday's page is filed on unless the person picks one: the day before the day of today's page. */
  function yesterdayOf(day) {
    return L.dates.addDays(day, -1);
  }

  L.scan.roles = { ROLES: ROLES, defaultRole: defaultRole, next: next, problem: problem, yesterdayOf: yesterdayOf };
})();
