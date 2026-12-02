/*
 * The move of a closed row: what a row swipe does once it commits. It opens the move chooser on the log (a paper overlay), and a pick goes
 * on the entry the way a pick in the editor does: the model puts the place on a line, the change is saved through the outbox, and a real
 * move leaves its trace. Closing the chooser with no pick changes nothing. No fetch of its own.
 * Needs inline/model.js, move/model.js, move/chooser.js, collections/chooser.js, outbox/save.js, toast.js and copy.js.
 * host: entries() the entries on screen, today(), upsert(entry, kind) to take the saved entry, remove(id, note) to forget one that left (note is the note that took it, to refresh), paint() to redraw the page after it.
 * Every page that shows rows (the log, a collection page) wires its own host; a call goes to the host that holds the entry.
 * The migration step (migrate/sheet.js) uses move(), choose() and drop() too, so a daily, monthly or future task takes the same path as a swipe.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.move = L.move || {};

  var hosts = [];

  /** The wired host that has the entry with this id on screen. Falls back to the first one, so a call never meets "no host". */
  function hostOf(id) {
    var found = hosts.filter(function (host) { return host.entries().some(function (entry) { return entry.id === id; }); })[0];
    return found || hosts[0];
  }

  /** The entry with this id among the ones on screen. */
  function entryOf(id) {
    var host = hostOf(id);
    return host.entries().filter(function (entry) { return entry.id === id; })[0] || null;
  }

  /** The change is saved: the page takes the entry (and the trace a move left). Resolves with the saved entry, rejects when the save is refused. */
  function save(entry, body) {
    var host = hostOf(entry.id);
    return L.outbox.save.update(entry, body).then(function (next) {
      host.upsert(next, body.trace);
      host.paint();
      if (body.trace) L.ink.bullet.drawTrace(next.id);
      return next;
    });
  }

  /** A refusal says so and leaves the page as it was. */
  function fail() {
    L.toast.show(L.copy.errors.actionFailed, 'fail');
  }

  /** A place goes on a line of the entry through the model, and what changed is saved. Resolves with the saved entry (the entry itself when nothing changed). */
  function move(entry, kind, target) {
    var line = L.inline.model.fromEntry(entry);
    L.move.model.apply(line, kind, target);
    var body = L.inline.model.changes(line);
    return Object.keys(body).length ? save(entry, body) : Promise.resolve(entry);
  }

  /** A place was picked in the chooser of a swiped row. */
  function pick(entry, kind, target) {
    L.move.chooser.close();
    move(entry, kind, target).catch(fail);
  }

  /** Opens the chooser (a paper overlay) for an entry. A pick goes to onPick(place); onCollection(), when given, is the collection choice of a migration. both adds this month's log to a migration. Closing it with no pick calls nothing. */
  function choose(entry, kind, onPick, onCollection, both) {
    var line = L.inline.model.fromEntry(entry);
    var today = hostOf(entry.id).today();
    L.move.chooser.open({
      kind: kind, overlay: true, choices: L.move.model.options(line, kind, today, both), selected: null, today: today, onPick: onPick, onCollection: onCollection
    });
  }

  /** The entry is filed into a collection as a migration: a plain task there, a > trace on the page it left. Resolves with the saved entry. */
  function toCollection(entry, collectionId) {
    return save(entry, L.move.model.collectionBody(entry, collectionId));
  }

  /** The collection choice of a migration: the chooser of collections opens (the same paper look), and the pick files the entry. */
  function chooseCollection(entry, onSaved) {
    L.move.chooser.close();
    L.collections.chooser.open({ entry: entry, onSaved: function (body) { onSaved(body.collectionId); } });
  }

  /** "Move to tomorrow": the entry goes to the next daily log as a plain task, with no > or < mark and no trace. Resolves with the saved entry. */
  function moveTomorrow(entry) {
    var line = L.inline.model.fromEntry(entry);
    return move(entry, 'tomorrow', L.move.model.tomorrow(line, hostOf(entry.id).today()));
  }

  /** Opens the chooser for the entry of a swiped row, in the kind the swipe asked for. */
  function open(id, kind) {
    var entry = entryOf(id);
    if (!entry || entry.type !== 'task') return;
    chooseMove(entry, kind);
  }

  /** Opens the chooser for an entry and moves it on a pick. Also the path of the type picker's > and <. */
  function chooseMove(entry, kind) {
    choose(entry, kind, function (target) { pick(entry, kind, target); }, function () {
      chooseCollection(entry, function (collectionId) { toCollection(entry, collectionId).catch(fail); });
    });
  }

  /** The entry is struck out as no longer relevant: it stays on its day with the same id, as a dropped line. */
  function drop(entry) {
    return save(entry, { type: 'dropped' });
  }

  /** The entry left its page for good (filed into a note): the host that holds it forgets it (and refreshes the note that took it) and the page is redrawn. */
  function gone(id, note) {
    var host = hostOf(id);
    host.remove(id, note);
    host.paint();
  }

  /** True while a row is held for a drag (gesture/hold.js, loaded on the log only): the swipe stands aside then. */
  function heldForDrag() {
    return !!(L.gesture && L.gesture.hold && L.gesture.hold.holding());
  }

  /** Wires the move to a page's host. The log also watches row swipes (options.root, select is select mode); a collection page has no swipes (swipe: false). */
  function init(options) {
    hosts.push(options.host);
    if (options.swipe === false) return;
    L.move.swipe.init({ root: options.root, active: function () { return !options.select.on(); }, holding: heldForDrag, onSwipe: open });
  }

  L.move.pick = { init: init, move: move, choose: choose, chooseMove: chooseMove, chooseCollection: chooseCollection, toCollection: toCollection, moveTomorrow: moveTomorrow, save: save, drop: drop, gone: gone, fail: fail, entryOf: entryOf };
})();
