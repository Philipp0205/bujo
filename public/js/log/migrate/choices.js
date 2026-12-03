/*
 * The five choices of the unified migrate sheet for one task (Daily, Monthly, Future, Collection, Drop) and what each does. The one place they live; a choice
 * runs through move/pick.js exactly like a row swipe. No fetch of its own. Needs ak-dom.js, copy.js and move/pick.js (with move/model.js).
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.migrate = L.migrate || {};

  /** What the choices that save at once run: Daily moves to today (a > trace stays), Drop strikes the entry out. */
  var RUN = {
    daily: function (entry, today) { return L.move.pick.move(entry, 'migrate', L.move.model.dayPlace(today)); },
    drop: function (entry) { return L.move.pick.drop(entry); }
  };
  var DECISION = { daily: 'daily', drop: 'dropped' };
  var ORDER = ['daily', 'monthly', 'future', 'collection', 'drop'];

  /** The chips of one row, one button per choice. busy greys them while a save runs, run(action) gets 'daily', 'monthly', 'future', 'collection' or 'drop'. */
  function chips(busy, run) {
    var words = L.copy.migrate;
    return h('div', { class: 'migrate-chips', role: 'group', 'aria-label': words.choicesLabel },
      ORDER.map(function (action) {
        return h('button', {
          class: 'migrate-chip', type: 'button', 'data-action': action, 'data-testid': 'migrate-' + action, disabled: busy, onclick: function () { run(action); }
        }, words[action]);
      }));
  }

  /**
   * Runs one choice on an entry. hooks: start() when a save begins, done(decision, saved) with 'daily', 'monthly', 'future', 'collection' or 'dropped'
   * and the saved entry once it is saved, fail() when it was refused (a toast is shown). Monthly, Future and Collection open a chooser first; closing it with no pick calls nothing.
   */
  function decide(entry, action, today, hooks) {
    if (action === 'monthly') { chooseThenMove(entry, 'migrate', 'monthly', hooks); return; }
    if (action === 'future') { chooseThenMove(entry, 'schedule', 'future', hooks); return; }
    if (action === 'collection') { intoCollection(entry, hooks); return; }
    hooks.start();
    RUN[action](entry, today).then(function (saved) { hooks.done(DECISION[action], saved); }, function () { hooks.fail(); L.move.pick.fail(); });
  }

  /** Collection opens the collection chooser (the swipe's own route); a pick files the entry there as a migration (a > trace stays). */
  function intoCollection(entry, hooks) {
    L.move.pick.chooseCollection(entry, function (collectionId) {
      hooks.start();
      L.move.pick.toCollection(entry, collectionId).then(function (saved) { hooks.done('collection', saved); }, function () { hooks.fail(); L.move.pick.fail(); });
    });
  }

  /** Opens the move chooser (this and next month for Monthly, the future-log months and a date for Future); a pick files the entry. */
  function chooseThenMove(entry, kind, decision, hooks) {
    L.move.pick.choose(entry, kind, function (target) {
      L.move.chooser.close();
      hooks.start();
      L.move.pick.move(entry, kind, target).then(function (saved) { hooks.done(decision, saved); }, function () { hooks.fail(); L.move.pick.fail(); });
    }, null, kind === 'migrate');
  }

  L.migrate.choices = { chips: chips, decide: decide };
})();
