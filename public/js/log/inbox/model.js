/*
 * Pure model of the phone inbox: what a typed line becomes, and how the list changes after an edit. No DOM, no fetch, no words.
 * The inbox holds the entries that are not on paper yet (paper/model.js groups them); a new line is a task for today.
 * Needs nothing.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.inbox = L.inbox || {};

  /** The title a typed line gives, or '' when it is blank. */
  function titleOf(text) {
    return String(text || '').trim();
  }

  /** The values of a new inbox entry (a task for today) from a typed line, or null for a blank line. */
  function newEntry(text, today) {
    var title = titleOf(text);
    return title ? { date: today, type: 'task', title: title } : null;
  }

  /** The entries with one swapped for its saved version (after an edit). */
  function replace(entries, saved) {
    return entries.map(function (entry) { return entry.id === saved.id ? saved : entry; });
  }

  L.inbox.model = { titleOf: titleOf, newEntry: newEntry, replace: replace };
})();
