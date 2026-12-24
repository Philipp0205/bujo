/*
 * Pure model of the index search: what is worth asking, where a tap on a result goes and its page number. No DOM, no fetch, no words
 * (those are in index/search/copy.js). A result is an entry as GET /api/search answers it, with number (the notebook page, or null).
 * Needs index/search/copy.js.
 */
(function () {
  'use strict';

  var I = window.BujoIndex = window.BujoIndex || {};

  /** The text to ask the server for: trimmed, or '' when there is nothing to ask. */
  function queryOf(text) {
    return String(text || '').trim();
  }

  /** True for a result that is a free note: it has a body. */
  function isNote(result) {
    return typeof result.body === 'string' && result.body !== '';
  }

  /**
   * Where a tap goes: { note: result } for a free note, { collection: id } for a line on a collection, else the place of the log
   * ({ view, date } for a day, { view, month, part } for a month page, { view } for the future log).
   */
  function targetOf(result) {
    if (isNote(result)) return { note: result };
    if (result.collectionId) return { collection: result.collectionId };
    if (result.horizon === 'month-calendar') return { view: 'month', month: result.date.slice(0, 7), part: 'calendar' };
    if (result.horizon === 'month-task') return { view: 'month', month: result.date.slice(0, 7), part: 'tasks' };
    if (result.horizon === 'future') return { view: 'future', month: null };
    return { view: 'daily', date: result.date };
  }

  /** The page number of a result as words ("p. 18"), or '' when it is not known. */
  function markOf(result) {
    return typeof result.number === 'number' ? I.searchCopy.page(result.number) : '';
  }

  I.searchModel = { queryOf: queryOf, isNote: isNote, targetOf: targetOf, markOf: markOf };
})();
