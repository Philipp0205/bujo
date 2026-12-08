/*
 * Closing an open item by hand, the one deliberate exception to paper first: stale items that never get resolved on paper would stay in Open
 * for good. Closed by hand is the entry type "dropped", which sync writes as VTODO STATUS:CANCELLED. Never "done": nothing was completed.
 * Undo sets the type back, and sync writes NEEDS-ACTION again. It reuses PATCH /api/entries/:id. Needs log/api.js.
 */
(function () {
  'use strict';

  var L = window.BujoLog;
  var O = window.BujoOpen = window.BujoOpen || {};

  /** Closes an entry by hand (type dropped, CANCELLED in CalDAV). Resolves with the entry. */
  function close(entry) {
    return L.api.update(entry.id, { type: 'dropped' });
  }

  /** Undoes a close: the entry gets its earlier open type back (a task), so sync pushes NEEDS-ACTION. Resolves with the entry. */
  function reopen(entry) {
    return L.api.update(entry.id, { type: entry.type });
  }

  O.actions = { close: close, reopen: reopen };
})();
