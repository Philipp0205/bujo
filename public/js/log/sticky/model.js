/*
 * Pure model of the sticky note on Today: which entries make its lines, what a typed line becomes, and how a line turns written and back.
 * A line is { entry, written }. No DOM, no fetch, no words. Needs nothing.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.sticky = L.sticky || {};

  /** The entry types a sticky note line can have: the three it is typed with. */
  var KINDS = ['task', 'event', 'note'];

  /** The title a typed line gives, or '' when it is blank. */
  function titleOf(text) {
    return String(text || '').trim();
  }

  /** The values of a new entry for today from a typed line and a picked type (a task when the type is unknown), or null for a blank line. */
  function newEntry(text, today, type) {
    var title = titleOf(text);
    return title ? { date: today, type: KINDS.indexOf(type) >= 0 ? type : 'task', title: title } : null;
  }

  /** True for an entry that belongs on the note: a task, event or note of a day, not later than today. */
  function belongs(entry, today) {
    return KINDS.indexOf(entry.type) >= 0 && (entry.horizon || 'day') === 'day' && entry.date <= today;
  }

  /** The order of the lines: the oldest day first, then the order inside the day. */
  function byOrder(a, b) {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return (a.position || 0) - (b.position || 0);
  }

  /** The lines of the note from the entries that are not on paper: every day up to today, so a thought jotted yesterday follows to today. */
  function lines(entries, today) {
    return entries.filter(function (entry) { return belongs(entry, today); }).sort(byOrder).map(function (entry) {
      return { entry: entry, written: false };
    });
  }

  /** The lines with one turned written (or back to unwritten). The given list is left as it is. */
  function setWritten(list, id, written) {
    return list.map(function (line) { return line.entry.id === id ? { entry: line.entry, written: written } : line; });
  }

  /** The entries that are still to write down, in the order of the note. */
  function unwritten(list) {
    return list.filter(function (line) { return !line.written; }).map(function (line) { return line.entry; });
  }

  /** How many lines are still to write down. */
  function count(list) {
    return unwritten(list).length;
  }

  L.sticky.model = { KINDS: KINDS, titleOf: titleOf, newEntry: newEntry, lines: lines, setWritten: setWritten, unwritten: unwritten, count: count };
})();
