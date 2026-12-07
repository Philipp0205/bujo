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

  /** Confirms an open task as the line's match: the next check binds it (the old entry moves here, or is updated). The title at that moment is kept, to tell later edits. */
  function confirm(item, entryId) {
    item.bindTo = entryId;
    item.bindTitle = item.title;
    item.picking = false;
  }

  /** True while a confirmed match waits for its rematch: the title was edited since the person confirmed it. */
  function retitled(item) {
    return !!item.bindTo && item.title.trim() !== String(item.bindTitle || '').trim();
  }

  /** The person edited the title: a dismissed suggestion or an open list no longer applies to the new text. */
  function edited(item) {
    item.declined = false;
    item.picking = false;
  }

  /**
   * Keep-or-drop rule for a confirmed match after a title edit. The rematch check was asked without the binding, so its answer says
   * what the new text means. The match is kept while the new text still names that same task (a strong carry of it, an edit of it,
   * or it is among the suggestions with a score above 0, so a typo or a changed word keeps it). Otherwise the text is a different
   * item and the match is dropped: the answer's own suggestion, carry or "new" then stands. Returns true when kept.
   */
  function settle(item, check) {
    var id = item.bindTo;
    var named = function (list) { return (list || []).some(function (entry) { return entry.entryId === id && entry.score > 0; }); };
    var kept = (check.movedFrom && check.movedFrom.id === id) || (check.status !== 'new' && !!check.target && check.target.id === id) || named(check.candidates);
    if (kept) item.bindTitle = item.title;
    else item.bindTo = null;
    return !!kept;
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

  L.scan.suggest = { stateOf: stateOf, listOpen: listOpen, confirm: confirm, retitled: retitled, edited: edited, settle: settle, pick: pick, keepNew: keepNew, read: read };
})();
