/*
 * Pure model of traces: the muted ">" and "<" lines a move leaves on the page an entry came from. A trace is local: it has no UID and
 * is never an entry on the server. On the client a trace is a pseudo entry ({ isTrace: true }) so the pages, the Month view and the
 * Future view can draw it where it was. state.entries holds live entries only; state.traces holds the pseudo entries, and
 * withTraces() joins the two at render time. The cache holds one plain list (live entries, then traces), which split() takes apart
 * again, so a list cached before traces existed still loads. No DOM, no fetch, no words. Needs nothing.
 *
 * A pseudo entry is { id: 'trace:...', isTrace: true, entryId, date, horizon, type: 'migrated' | 'scheduled', title, ... }.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.move = L.move || {};

  /** Traces sort after the live entries of their page. */
  var LAST = 1000000000;

  /** True for a trace pseudo entry. */
  function isTrace(entry) {
    return entry.isTrace === true;
  }

  /** The pseudo entry of a trace the server sent: { id, entryId, date, horizon, kind, title, createdAt }. */
  function fromServer(trace) {
    return {
      id: 'trace:' + trace.id, isTrace: true, entryId: trace.entryId, date: trace.date, horizon: trace.horizon || 'day', type: trace.kind, title: trace.title,
      tags: [], time: null, body: null, indent: 0, position: LAST, createdAt: trace.createdAt || 0, sync: 'synced', onPaper: true
    };
  }

  /** The cached or fetched list taken apart: { entries, traces }. A list with no traces in it has an empty trace list. */
  function split(list) {
    return {
      entries: list.filter(function (entry) { return !isTrace(entry); }),
      traces: list.filter(isTrace)
    };
  }

  /** The entries with the traces after them, for drawing a page. The result is never stored. */
  function withTraces(entries, traces) {
    return traces.length ? entries.concat(traces) : entries;
  }

  L.move.traces = { isTrace: isTrace, fromServer: fromServer, split: split, withTraces: withTraces };
})();
