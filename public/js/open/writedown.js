/*
 * The Write down list of the Migrate tab: everything that has a plan, grouped by where to write it on paper (tomorrow's daily, the
 * monthly, the future log by month, tasks / calendar, and the x's to cross off). Only groups with a plan show. It builds nodes from
 * state.plans and state.entries. Needs ak-dom.js, log/ink/bullet*.js, open/copy.js and open/plan.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var O = window.BujoOpen = window.BujoOpen || {};
  var L = window.BujoLog;

  /** One line to write: the planned bullet and the title. */
  function line(item) {
    return h('li', { class: 'write-line', 'data-testid': 'write-line' },
      h('span', { class: 'paper-sym', 'aria-hidden': 'true' }, L.ink.bullet.node(O.plan.kindOf(item.plan.mark), item.entry.id)),
      h('span', { class: 'paper-title' }, item.entry.title));
  }

  /** A section of a group: the month heading (future log only) and its lines. */
  function section(item) {
    return h('div', { class: 'write-section' },
      item.month ? h('p', { class: 'write-month' }, O.copy.monthName(item.month)) : null,
      h('ul', { class: 'write-lines' }, item.items.map(line)));
  }

  /** One group of the list. */
  function group(item) {
    return h('section', { class: 'todo-day write-group', 'data-group': item.key, 'data-testid': 'write-group' },
      h('h3', { class: 'todo-day-head write-head' }, O.copy.writeGroups[item.key]),
      item.sections.map(section));
  }

  /** The whole list, or nothing while no item has a plan. */
  function view(state) {
    var groups = O.plan.writeDown(state.plans, state.entries);
    if (!groups.length) return [];
    return [h('section', { class: 'write-down', 'data-testid': 'write-down' },
      h('h2', { class: 'write-title' }, O.copy.writeDown),
      groups.map(group))];
  }

  O.writeDown = { view: view };
})();
