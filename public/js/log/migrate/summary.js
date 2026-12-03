/*
 * The end of the unified migrate sheet: the tally, the pages written (with the rescan offer), and the monthly-log nudge.
 * They build nodes and call back, they never fetch. Needs ak-dom.js, copy.js, migrate/model.js, remind/store.js and remind/snooze-view.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.migrate = L.migrate || {};

  /** The end tally: n to daily, monthly, future, a collection, n dropped and n written down. */
  function tallyView(rows) {
    var words = L.copy.migrate;
    var count = L.migrate.model.tally(L.migrate.model.decisions(rows), L.migrate.model.writtenCount(rows));
    return h('ul', { class: 'migrate-tally', 'data-testid': 'migrate-summary' },
      h('li', { 'data-testid': 'migrate-daily-count' }, words.dailyCount(count.daily)),
      h('li', { 'data-testid': 'migrate-monthly-count' }, words.monthlyCount(count.monthly)),
      h('li', { 'data-testid': 'migrate-future-count' }, words.futureCount(count.future)),
      h('li', { 'data-testid': 'migrate-collection-count' }, words.collectionCount(count.collection)),
      h('li', { 'data-testid': 'migrate-dropped' }, words.dropped(count.dropped)),
      h('li', { 'data-testid': 'migrate-written-count' }, words.writtenCount(count.written)));
  }

  /** The pages written, ascending ("Pages written: 12, 13"), or null when no row has a number. */
  function pagesView(rows) {
    var numbers = L.migrate.model.pages(rows);
    return numbers.length ? h('p', { class: 'migrate-pages', 'data-testid': 'migrate-pages' }, L.copy.migrate.pagesWritten(numbers)) : null;
  }

  /** The rescan button: "Rescan these pages" when there are page numbers, "Scan the pages again" when something was written without one, else none. */
  function rescanButton(rows, onScan) {
    var words = L.copy.migrate;
    var label = L.migrate.model.pages(rows).length ? words.rescanPages : L.migrate.model.writtenCount(rows) ? words.scanAgain : '';
    return label ? h('button', { class: 'ak-btn ak-btn-accent', type: 'button', 'data-testid': 'migrate-rescan', onclick: onScan }, label) : null;
  }

  /** The monthly-log nudge under the tally: one line of text, and in the dock the button that opens it, Remind me later and a quiet Not now. */
  function nudgeParts(actions) {
    var words = L.copy.remind.monthly;
    return {
      text: h('p', { class: 'remind-text', 'data-testid': 'remind-monthly' }, words.text),
      dock: [
        h('button', { class: 'ak-btn', type: 'button', 'data-testid': 'remind-monthly-open', onclick: actions.openMonth }, words.open),
        h('button', { class: 'ak-btn ak-btn-quiet', type: 'button', 'data-testid': 'remind-monthly-snooze', onclick: actions.askSnooze }, L.copy.remind.snooze.action),
        h('button', { class: 'ak-btn ak-btn-quiet', type: 'button', 'data-testid': 'remind-monthly-later', onclick: actions.close }, words.later)
      ]
    };
  }

  /** The nudge to show under the tally: the snooze choice once Remind me later was tapped, else the nudge itself. */
  function nudgeView(snoozing, today, actions) {
    if (!snoozing) return nudgeParts(actions);
    var choice = L.remind.snoozeView.build({ today: today, onPick: actions.snooze });
    return { text: choice.body, dock: choice.dock };
  }

  L.migrate.summary = { tally: tallyView, pages: pagesView, rescan: rescanButton, nudge: nudgeView };
})();
