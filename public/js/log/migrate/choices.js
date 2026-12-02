/*
 * The five choices of the migration step for one task (Daily, Monthly, Future, Collection, Drop) and what each does. The one place they live; a choice
 * runs through move/pick.js exactly like a row swipe. No fetch of its own. Needs ak-dom.js, copy.js, glyph.js and move/pick.js (with move/model.js).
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

  /** One of the choices: the glyph, the word and a hint under it. */
  function choice(action, type, label, hint, busy, run) {
    return h('button', {
      class: 'migrate-choice', type: 'button', 'data-action': action, 'data-testid': 'migrate-' + action, disabled: busy, onclick: function () { run(action); }
    }, L.glyph.typeGlyph(type), h('span', { class: 'migrate-choice-text' }, h('span', { class: 'migrate-choice-label' }, label), h('span', { class: 'migrate-choice-hint' }, hint)));
  }

  /** The group of the choices. busy greys them while a save runs, run(action) gets 'daily', 'monthly', 'future', 'collection' or 'drop'. */
  function view(busy, run) {
    var words = L.copy.migrate;
    return h('div', { class: 'migrate-choices', role: 'group', 'aria-label': words.choicesLabel },
      choice('daily', 'migrated', words.daily, words.dailyHint, busy, run),
      choice('monthly', 'migrated', words.monthly, words.monthlyHint, busy, run),
      choice('future', 'scheduled', words.future, words.futureHint, busy, run),
      choice('collection', 'migrated', words.collection, words.collectionHint, busy, run),
      choice('drop', 'dropped', words.drop, words.dropHint, busy, run));
  }

  /**
   * Runs one choice on an entry. hooks: start() when a save begins, done(decision) with 'daily', 'monthly', 'future', 'collection' or 'dropped'
   * once it is saved, fail() when it was refused (a toast is shown). Monthly, Future and Collection open a chooser first; closing it with no pick calls nothing.
   */
  function decide(entry, action, today, hooks) {
    if (action === 'monthly') { chooseThenMove(entry, 'migrate', 'monthly', hooks); return; }
    if (action === 'future') { chooseThenMove(entry, 'schedule', 'future', hooks); return; }
    if (action === 'collection') { intoCollection(entry, hooks); return; }
    hooks.start();
    RUN[action](entry, today).then(function () { hooks.done(DECISION[action]); }, function () { hooks.fail(); L.move.pick.fail(); });
  }

  /** Collection opens the collection chooser (the swipe's own route); a pick files the entry there as a migration (a > trace stays). */
  function intoCollection(entry, hooks) {
    L.move.pick.chooseCollection(entry, function (collectionId) {
      hooks.start();
      L.move.pick.toCollection(entry, collectionId).then(function () { hooks.done('collection'); }, function () { hooks.fail(); L.move.pick.fail(); });
    });
  }

  /** Opens the move chooser (this and next month for Monthly, the future-log months and a date for Future); a pick files the entry. */
  function chooseThenMove(entry, kind, decision, hooks) {
    L.move.pick.choose(entry, kind, function (target) {
      L.move.chooser.close();
      hooks.start();
      L.move.pick.move(entry, kind, target).then(function () { hooks.done(decision); }, function () { hooks.fail(); L.move.pick.fail(); });
    }, null, kind === 'migrate');
  }

  L.migrate.choices = { view: view, decide: decide };
})();
