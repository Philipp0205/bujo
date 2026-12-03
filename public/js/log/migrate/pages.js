/*
 * The page number of a migrated or written row: what the Page field starts with, and how a change is saved. The number goes to the server's
 * page index (the place the entry went to: a day, a month log or a future log); nothing about it goes into the entry. A collection or a row
 * with no place keeps the number only for the end summary. Needs api.js, pages/number.js, toast.js, copy.js and migrate/model.js.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.migrate = L.migrate || {};

  /** Starts the Page field from the number known for the day the entry sits on (a month or future log has none known). Leaves a typed number alone. */
  function prefill(row) {
    var place = L.migrate.model.placeOf(row.entry);
    if (row.page || !place || place.kind !== 'day') return;
    var known = L.pages.number.forDay(place.ref);
    if (known) { row.page = known; row.saved = known; }
  }

  /** The row went to a new place: the number of the old place is not its number any more, so the field starts again from the new place. */
  function reset(row) {
    row.page = null;
    row.saved = null;
    row.invalid = false;
    prefill(row);
  }

  /** Saves the number when it is new: only for a row that has a place, and only when it differs from what is stored. Resolves with true when it was saved. A refusal says so and keeps the field. */
  function save(row) {
    var place = L.migrate.model.placeOf(row.entry);
    if (!place || !row.page || row.page === row.saved) return Promise.resolve(false);
    var number = row.page;
    return L.api.savePaperPage(place.kind, place.ref, number).then(function () {
      row.saved = number;
      return L.pages.number.load().then(function () { return true; });
    }, function () {
      L.toast.show(L.copy.migrate.pageFailed, 'fail');
      return false;
    });
  }

  /** Takes the text of the field into the row and saves it. Resolves with { redraw, saved }: redraw when the row's bad-number note changed, saved when the server took a number. */
  function commit(row, text) {
    var parsed = L.migrate.model.parsePage(text);
    var was = row.invalid;
    row.invalid = !parsed.ok;
    row.text = text;
    if (!parsed.ok) return Promise.resolve({ redraw: row.invalid !== was, saved: false });
    row.page = parsed.value;
    return save(row).then(function (saved) { return { redraw: row.invalid !== was, saved: saved }; });
  }

  L.migrate.pages = { prefill: prefill, reset: reset, commit: commit };
})();
