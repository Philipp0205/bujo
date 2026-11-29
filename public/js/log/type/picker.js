/*
 * The type picker of a closed row: a long press on the marker opens every writer-facing type (glyph and label) on a paper overlay over
 * the log, in the look of the edit sheet's type chooser. Task, done, event and note apply at once (task and done through the done toggle,
 * so ink and haptic match a tap). Moved and Scheduled open the move chooser of a swipe (move/pick.js), so a real move leaves its trace and
 * keeps the id; closing that chooser with no pick changes nothing. A tap on the veil closes the picker with no pick.
 * Needs ak-dom.js, copy.js, glyph.js, inline/type.js (order, option), type/hold.js, move/pick.js, done/toggle.js, collections/chooser.js, note/model.js and note/into.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.type = L.type || {};

  var overlay = null;

  /** Closes the picker, if one is open. */
  function close() {
    if (overlay) overlay.remove();
    overlay = null;
  }

  /** Applies a plain type: a flip between task and done is the one-tap toggle (it keeps the agent flag), any other type is a saved change. */
  function apply(entry, type) {
    var flips = (entry.type === 'task' && type === 'done') || (entry.type === 'done' && type === 'task');
    if (flips) L.done.toggle.toggle(entry.id);
    else L.move.pick.save(entry, { type: type }).catch(L.move.pick.fail);
  }

  /** Agent or Task was picked: both are a task, and the pick sets the agent flag on or off. */
  function applyTask(entry, kind) {
    L.move.pick.save(entry, L.ink.bulletModel.fieldsOf(kind)).catch(L.move.pick.fail);
  }

  /** A type was picked for an entry: the picker closes, then the type applies, or the move chooser opens for > and <. */
  function pick(entry, kind) {
    close();
    if (kind === L.ink.bulletModel.kindOf(entry)) return;
    if (L.move.model.KINDS.migrate === kind) L.move.pick.chooseMove(entry, 'migrate');
    else if (L.move.model.KINDS.schedule === kind) L.move.pick.chooseMove(entry, 'schedule');
    else if (kind === 'agent' || (kind === 'task' && entry.agent)) applyTask(entry, kind);
    else apply(entry, kind);
  }

  /** The important switch: a full-width row under the types, a * and the word. It flips the flag at once and leaves the type alone. */
  function importantToggle(entry) {
    var copy = L.copy.important;
    return h('button', {
      class: 'important-toggle', type: 'button', 'data-testid': 'important-toggle', 'aria-pressed': entry.important ? 'true' : 'false',
      onclick: function () {
        close();
        L.move.pick.save(entry, { important: !entry.important }).catch(L.move.pick.fail);
      }
    }, h('span', { class: 'important-toggle-star', 'aria-hidden': 'true' }, '*'), h('span', { class: 'important-toggle-label' }, copy.toggle),
    h('span', { class: 'important-toggle-hint' }, copy.hint));
  }

  /** True for a type that moves an entry to another day: a collection page has no days, so its picker leaves these out. */
  function movesDay(type) {
    return type === L.move.model.KINDS.migrate || type === L.move.model.KINDS.schedule;
  }

  /** The collection row under the important switch: opens the collection chooser, which files the entry or takes it back to the daily log. */
  function collectionRow(entry) {
    var copy = L.collections.copy;
    return h('button', {
      class: 'collection-toggle', type: 'button', 'data-testid': 'collection-toggle',
      onclick: function () {
        close();
        L.collections.chooser.open({ entry: entry, onSaved: function (body) { L.move.pick.save(entry, body).catch(L.move.pick.fail); } });
      }
    }, h('span', { class: 'collection-toggle-label' }, copy.pickerLabel),
    h('span', { class: 'collection-toggle-hint' }, entry.collectionId ? copy.hintMove : copy.hintFile));
  }

  /** True for an entry of the task family, the only ones that can be filed into a note as a line. */
  function fileable(entry) {
    return ['task', 'done', 'migrated', 'scheduled'].indexOf(entry.type) >= 0 && !L.note.model.isNote(entry);
  }

  /** The note row under the collection row: opens the note chooser, which adds the task as a line on a free-form note and takes it off the log. */
  function noteRow(entry) {
    var copy = L.copy.into;
    return h('button', {
      class: 'collection-toggle', type: 'button', 'data-testid': 'into-note-toggle',
      onclick: function () { close(); L.note.into.open(entry); }
    }, h('span', { class: 'collection-toggle-label' }, copy.pickerLabel), h('span', { class: 'collection-toggle-hint' }, copy.pickerHint));
  }

  /** True for an open entry of the daily log: the ones "Move to tomorrow" takes (not done, dropped, events, notes or filed entries). */
  function tomorrowable(entry) {
    return ['task', 'migrated', 'scheduled'].indexOf(entry.type) >= 0 && !entry.collectionId && !L.note.model.isNote(entry);
  }

  /** The "Move to tomorrow" row under the note row: its own move to the next daily log, with no > or < mark. */
  function tomorrowRow(entry) {
    var copy = L.copy.move;
    return h('button', {
      class: 'collection-toggle', type: 'button', 'data-testid': 'move-tomorrow',
      onclick: function () { close(); L.move.pick.moveTomorrow(entry).catch(L.move.pick.fail); }
    }, h('span', { class: 'collection-toggle-label' }, copy.tomorrow), h('span', { class: 'collection-toggle-hint' }, copy.tomorrowHint));
  }

  /** The card of the picker: one option per type, the type of the entry pressed, then the important switch, the collection row, the note row and Move to tomorrow. */
  function card(entry) {
    var types = L.inline.type.order().filter(function (type) { return !(entry.collectionId && movesDay(type)); });
    return h('div', { class: 'type-chooser', role: 'group', 'aria-label': L.copy.inline.typeChooser, 'data-testid': 'type-chooser' },
      types.map(function (type) { return L.inline.type.option(type, L.ink.bulletModel.kindOf(entry), function () { pick(entry, type); }); }),
      importantToggle(entry),
      collectionRow(entry),
      fileable(entry) ? noteRow(entry) : null,
      tomorrowable(entry) ? tomorrowRow(entry) : null);
  }

  /** Opens the picker for the row with this id. */
  function open(id) {
    var entry = L.move.pick.entryOf(id);
    if (!entry) return;
    close();
    overlay = h('div', {
      class: 'move-overlay type-overlay', 'data-testid': 'type-overlay',
      onclick: function (event) { if (event.target === overlay) close(); }
    }, card(entry));
    document.body.appendChild(overlay);
  }

  /** Starts watching long presses on the markers. select is select mode (its on() says whether it is on). */
  function init(options) {
    L.type.hold.init({ root: options.root, active: function () { return !options.select.on(); }, onHold: open });
  }

  L.type.picker = { init: init, close: close };
})();
