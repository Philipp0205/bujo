/*
 * Pure model of a move across the logs: which places an entry can go to, and what a pick does to a line. No DOM, no fetch, no words.
 * A place is { key, horizon, date }: a day ('day:YYYY-MM-DD') or a whole month ('month:YYYY-MM', dated by its last day, a month-task for
 * this month and a future item for a later one). An entry on the monthly calendar sits in its own place ('calendar:YYYY-MM-DD'), which the
 * chooser never offers as a target. A line is the model of inline/model.js. A move is "migrate" (the > mark: on to the next monthly
 * log or into a collection), "schedule" (the < mark: set for a future-log month, or a day) or "tomorrow" (plain, no mark). Needs dates.js, days.js and horizon/model.js.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.move = L.move || {};

  var KINDS = { migrate: 'migrated', schedule: 'scheduled' };
  /** The types a move turns into a plain task (or, for a schedule onto a day, into a scheduled one). */
  var MOVABLE = ['task', 'migrated', 'scheduled'];

  /** The key of a place a line (or an entry) sits in: its day, its day on the monthly calendar, or its month. */
  function groupKey(horizon, date) {
    if (horizon === 'day') return 'day:' + date;
    return horizon === 'month-calendar' ? 'calendar:' + date : 'month:' + date.slice(0, 7);
  }

  /** A day as a place. */
  function dayPlace(date) {
    return { key: 'day:' + date, horizon: 'day', date: date };
  }

  /** A whole month as a place: a month-task for this month (or an earlier one), a future item for a later month. */
  function monthPlace(month, today) {
    var horizon = month <= today.slice(0, 7) ? 'month-task' : 'future';
    return { key: 'month:' + month, horizon: horizon, date: L.horizon.model.lastDay(month) };
  }

  /** The key of the place a line is in now (the token path may have filed it already). */
  function currentKey(line) {
    return groupKey(line.horizon, line.date);
  }

  /** The key of the place a line started in. */
  function homeKey(line) {
    return groupKey(line.homeHorizon, line.home);
  }

  /** The months a line can go to: this month and the five after it, but not the one it is in. */
  function months(line, today) {
    return L.horizon.model.futureMonths(today).map(function (month) { return monthPlace(month, today); }).filter(function (place) {
      return place.key !== homeKey(line);
    });
  }

  /** The monthly log after this month, as a place: a month-task dated by its last day. It is not a future-log item, that is the < move. */
  function nextMonthPlace(today) {
    var month = L.horizon.model.futureMonths(today)[1];
    return { key: 'month:' + month, horizon: 'month-task', date: L.horizon.model.lastDay(month) };
  }

  /** The monthly log of this month, as a place: a month-task dated by its last day. */
  function thisMonthPlace(today) {
    return monthPlace(today.slice(0, 7), today);
  }

  /**
   * What the chooser offers for a saved line: { nextMonth, thisMonth, months, minDay }. A migration (>) offers nextMonth, the next monthly log
   * (null when the entry is in it already), and thisMonth, this month's log, only when both is true (the migration step; null otherwise or when
   * the entry is in it); its other choice, a collection, is no place. A schedule (<) offers months, the future-log months
   * after this one (not the one the entry is in), and minDay, the first day the optional date may take.
   */
  function options(line, kind, today, both) {
    var next = nextMonthPlace(today);
    var current = thisMonthPlace(today);
    var thisMonth = today.slice(0, 7);
    return {
      nextMonth: kind === 'migrate' && next.key !== homeKey(line) ? next : null,
      thisMonth: kind === 'migrate' && both && current.key !== homeKey(line) ? current : null,
      months: kind === 'schedule' ? months(line, today).filter(function (place) { return place.key.slice(6) > thisMonth; }) : [],
      minDay: L.dates.addDays(today, 1)
    };
  }

  /** The place of "Move to tomorrow": always tomorrow (today plus one day), also for an entry from an earlier day. */
  function tomorrow(line, today) {
    return dayPlace(L.dates.addDays(today, 1));
  }

  /** The type a moved entry takes: a plain task, except a schedule onto a day, which is a scheduled mark (so CalDAV keeps its DUE). */
  function typeAfter(line, kind, place) {
    if (MOVABLE.indexOf(line.type) < 0) return line.type;
    return kind === 'schedule' && place.horizon === 'day' ? 'scheduled' : 'task';
  }

  /** A line takes the place: its date, horizon and type change, and a nesting does not follow it to a new page. */
  function place(line, kind, target) {
    if (target.key !== currentKey(line)) line.indent = 0;
    line.date = target.date;
    line.horizon = target.horizon;
    line.type = typeAfter(line, kind, target);
  }

  /**
   * A pick in the chooser, put on the line. kind is "migrate", "schedule" or "tomorrow" (a plain move to the next day: no mark, no trace).
   * Going to the page the line is on changes nothing. A > or < move leaves a trace on the page the line came from.
   */
  function apply(line, kind, target) {
    if (!target || target.key === homeKey(line)) return;
    place(line, kind, target);
    line.trace = KINDS[kind] || null;
  }

  /** The body that files an entry into a collection as a migration: a plain task, and a > trace on the page it left. */
  function collectionBody(entry, collectionId) {
    var body = { collectionId: collectionId, trace: KINDS.migrate };
    if (MOVABLE.indexOf(entry.type) >= 0 && entry.type !== 'task') body.type = 'task';
    return body;
  }

  /** The place a line was filed in by a written @day or @month (so the chooser can show it as the pick), or null while it is at home. */
  function filedKey(line) {
    return currentKey(line) === homeKey(line) ? null : currentKey(line);
  }

  L.move.model = { KINDS: KINDS, options: options, tomorrow: tomorrow, collectionBody: collectionBody, apply: apply, filedKey: filedKey, dayPlace: dayPlace, groupKey: groupKey };
})();
