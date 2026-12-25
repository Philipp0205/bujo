/*
 * Pure model of the day titles of a daily scan review: a page may hold several (Mon 21.12, then lines, then Tue 22.12, then lines).
 * The first title is the page's own day (state.date, the date row); the later ones are state.titles ({ id, date }) and each line under one
 * carries its id as item.titleId. No DOM, no fetch, no strings to show.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.scan = L.scan || {};

  /** The later day titles of a review ({ id, date }). A state read before titles existed has none. */
  function listOf(state) {
    return state.titles || [];
  }

  /** True for a daily review that holds later day titles. */
  function has(state) {
    return state.kind === 'daily' && listOf(state).length > 0;
  }

  /** The title of a later day title by id, or undefined. */
  function titleOf(state, id) {
    return listOf(state).filter(function (title) { return title.id === id; })[0];
  }

  /** The days a daily page goes to in page order, each once: the page's own day, then the day of each later title. Empty for any other kind. */
  function daysOf(state) {
    if (state.kind !== 'daily') return [];
    var all = [state.date].concat(listOf(state).map(function (title) { return title.date; }));
    return all.filter(function (date, at) { return all.indexOf(date) === at; });
  }

  /** The day a line is written to: that of the later title it sits under, else the page's own day. */
  function dateOf(state, item) {
    var title = item.titleId ? titleOf(state, item.titleId) : null;
    return title ? title.date : state.date;
  }

  /** Changes the day of a later title: the lines under it move to that day with it. */
  function setDate(state, id, date) {
    var title = titleOf(state, id);
    if (title) title.date = date;
  }

  /** The lines of the page grouped by the title they sit under, in page order: [{ title, items }]. title is null for the lines of the first day. A title with no lines still has its group. */
  function groups(state) {
    var out = [{ title: null, items: [] }].concat(listOf(state).map(function (title) { return { title: title, items: [] }; }));
    state.items.forEach(function (item) {
      var group = out.filter(function (entry) { return (entry.title ? entry.title.id : null) === item.titleId; })[0] || out[0];
      group.items.push(item);
    });
    return out;
  }

  /** The day field of a sent line: the day of its later title, nothing for a line of the page's own day (the server files it on the page's day). */
  function lineFields(state, item) {
    return has(state) && item.titleId ? { date: dateOf(state, item) } : {};
  }

  /** The day list of a request: the days of the later titles, so each gets the notebook page number even when no line sits under it. */
  function pageFields(state) {
    return has(state) ? { dates: listOf(state).map(function (title) { return title.date; }) } : {};
  }

  L.scan.titles = { has: has, daysOf: daysOf, dateOf: dateOf, setDate: setDate, groups: groups, lineFields: lineFields, pageFields: pageFields };
})();
