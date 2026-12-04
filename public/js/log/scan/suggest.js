/*
 * Pure model of a suggested match (no DOM): a new line that may be an open task reworded or older than the carry window.
 * The server only suggests (item.suggestion, item.candidates, item.ambiguous); nothing is matched until the person confirms,
 * which sets item.bindTo, and the next check answers with the bound entry. Needs scan/model.js. The words are in scan/copy.js.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.scan = L.scan || {};

  /** What a row shows: 'none', 'suggest' (the question and three actions), 'ambiguous' (which one, the list open) or 'picking' (the list open). */
  function stateOf(item) {
    if (item.unmatched || item.declined || item.bindTo || item.status !== 'new' || item.traced || item.movedFrom) return 'none';
    if (!item.candidates || !item.candidates.length) return 'none';
    if (item.picking) return 'picking';
    return item.suggestion ? 'suggest' : 'ambiguous';
  }

  /** True while the candidate list is open. */
  function listOpen(state) {
    return state === 'picking' || state === 'ambiguous';
  }

  /** Confirms an open task as the line's match: the next check binds it (the old entry moves here, or is updated). */
  function confirm(item, entryId) {
    item.bindTo = entryId;
    item.picking = false;
  }

  /** Opens the list of open tasks to pick another one. */
  function pick(item) {
    item.picking = true;
  }

  /** Keeps the line as a new entry: the suggestion is dismissed for this line. */
  function keepNew(item) {
    item.declined = true;
    item.picking = false;
    item.bindTo = null;
  }

  /** The suggestion of a fresh server answer: the clear best task, the short list, whether it was ambiguous. */
  function read(check) {
    return { suggestion: check.suggestion || null, candidates: check.candidates || [], ambiguous: check.ambiguous === true };
  }

  L.scan.suggest = { stateOf: stateOf, listOpen: listOpen, confirm: confirm, pick: pick, keepNew: keepNew, read: read };
})();
