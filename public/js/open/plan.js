/*
 * Pure model of the migrate plans: what a tap on a bullet marks, where a > or < is meant to go, and the "write down" list grouped by
 * where each item is written on paper. A plan is { mark: 'x' | '>' | '<', to } keyed by entry id; it is only ever a plan, never a change
 * to the entry. No DOM, no fetch, no words. Dates are plain YYYY-MM-DD, months YYYY-MM.
 */
(function () {
  'use strict';

  var O = window.BujoOpen = window.BujoOpen || {};

  var NEXT_MARK = { x: '>', '>': '<' };
  var MONTHS_AHEAD = 3;
  var GROUP_ORDER = ['tomorrow', 'month', 'future', 'tasks', 'done'];

  /** The month (YYYY-MM) n months after the month of a day. */
  function monthAhead(today, n) {
    var year = Number(today.slice(0, 4));
    var index = Number(today.slice(5, 7)) - 1 + n;
    var date = new Date(Date.UTC(year, index, 1));
    return date.toISOString().slice(0, 7);
  }

  /** The mark a tap gives next: open, x, >, <, then open again (null). */
  function nextMark(mark) {
    return mark ? (NEXT_MARK[mark] || null) : 'x';
  }

  /** The targets a mark can point at, first one is the default: > tomorrow or the monthly; < the next three months or tasks. */
  function targetsOf(mark, today) {
    if (mark === '>') return ['tomorrow', 'month'];
    if (mark !== '<') return [];
    var months = [];
    for (var n = 1; n <= MONTHS_AHEAD; n += 1) months.push(monthAhead(today, n));
    return months.concat('tasks');
  }

  /** Where a fresh mark points: > tomorrow, < next month, x nowhere. */
  function defaultTo(mark, today) {
    return targetsOf(mark, today)[0] || null;
  }

  /** A copy of the plans with one entry set to a plan, or cleared with null. */
  function withPlan(plans, id, value) {
    var copy = Object.assign({}, plans);
    if (value) copy[id] = value;
    else delete copy[id];
    return copy;
  }

  /** Taps one bullet: its plan moves to the next mark with that mark's default target. Returns new plans. */
  function cycle(plans, id, today) {
    var mark = nextMark(plans[id] ? plans[id].mark : null);
    return withPlan(plans, id, mark ? { mark: mark, to: defaultTo(mark, today) } : null);
  }

  /** Taps the target of a > or <: it moves to the next target of its mark. An x has none. Returns new plans. */
  function retarget(plans, id, today) {
    var plan = plans[id];
    var targets = plan ? targetsOf(plan.mark, today) : [];
    if (!targets.length) return plans;
    var next = targets[(targets.indexOf(plan.to) + 1) % targets.length];
    return withPlan(plans, id, { mark: plan.mark, to: next });
  }

  /** The open entries that carry no plan yet. */
  function unmarked(plans, entries) {
    return entries.filter(function (entry) { return !plans[entry.id]; });
  }

  /** Marks every unmarked entry > to tomorrow. Returns new plans; the old ones are the undo. */
  function allToNext(plans, entries, today) {
    var copy = Object.assign({}, plans);
    unmarked(plans, entries).forEach(function (entry) { copy[entry.id] = { mark: '>', to: defaultTo('>', today) }; });
    return copy;
  }

  /** Drops the plans of entries that are no longer open (a scan resolved them). */
  function prune(plans, entries) {
    var open = {};
    entries.forEach(function (entry) { open[entry.id] = true; });
    var copy = {};
    Object.keys(plans).forEach(function (id) { if (open[id]) copy[id] = plans[id]; });
    return copy;
  }

  /** The group key a plan is written down under. */
  function groupOf(plan) {
    if (plan.mark === 'x') return 'done';
    if (plan.to === 'tomorrow' || plan.to === 'month' || plan.to === 'tasks') return plan.to;
    return 'future';
  }

  /** The sections of a group: future items split by month (oldest first), every other group is one section. */
  function sectionsOf(key, items) {
    if (key !== 'future') return [{ month: null, items: items }];
    var months = items.map(function (item) { return item.plan.to; }).filter(function (month, at, all) { return all.indexOf(month) === at; }).sort();
    return months.map(function (month) {
      return { month: month, items: items.filter(function (item) { return item.plan.to === month; }) };
    });
  }

  /** The write down list: [{ key, sections: [{ month, items: [{ entry, plan }] }] }] for the groups that hold a plan, in paper order. */
  function writeDown(plans, entries) {
    var by = {};
    entries.forEach(function (entry) {
      var plan = plans[entry.id];
      if (plan) (by[groupOf(plan)] = by[groupOf(plan)] || []).push({ entry: entry, plan: plan });
    });
    return GROUP_ORDER.filter(function (key) { return by[key]; }).map(function (key) { return { key: key, sections: sectionsOf(key, by[key]) }; });
  }

  /** The bullet kind a mark draws: x done, > migrated, < scheduled. */
  function kindOf(mark) {
    return { x: 'done', '>': 'migrated', '<': 'scheduled' }[mark];
  }

  O.plan = {
    nextMark: nextMark, defaultTo: defaultTo, targetsOf: targetsOf, cycle: cycle, retarget: retarget, kindOf: kindOf,
    unmarked: unmarked, allToNext: allToNext, prune: prune, writeDown: writeDown
  };
})();
