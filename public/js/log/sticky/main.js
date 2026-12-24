/*
 * The sticky note on Today's page: the entries added on the phone that are not on paper yet, from today and from the days before, so a line
 * follows to Today until it is written. Add a line (a task, event or note for today), say it is written (it is struck through with an
 * undo, and it is gone after the next read), or copy all the lines still to write down. A scan that finds a line on the page marks it
 * written on the server, so it is gone the next time the note reads. A line added without a connection (or when the server fails) waits in
 * the offline queue of this phone, shows as not synced yet and is sent when the connection is back or the note reads again.
 * The note is one element that the log puts on Today's page after each draw, so a half typed line survives a redraw (remember/restore keep the focus).
 * Needs ak-dom.js, clipboard.js, toast.js, api.js, paper/model.js, inbox/queue.js, inbox/outbox.js, sticky/model.js and sticky/view.js.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.sticky = L.sticky || {};

  var state = { entries: [], written: {}, today: null, loaded: Promise.resolve(), focused: false, onChange: null };
  var parts = null;

  /** What the note shows: the entries the server holds and the lines waiting in the offline queue, as lines with their written state. */
  function lines() {
    var entries = L.inbox.queue.merge(state.entries, L.inbox.outbox.items());
    return L.sticky.model.lines(entries, state.today).map(function (line) {
      return state.written[line.entry.id] ? { entry: line.entry, written: true } : line;
    });
  }

  /** Redraws the header, the lines and the copy all word from the state. */
  function paint() {
    var shown = lines();
    var open = L.sticky.model.count(shown);
    parts.title.textContent = L.copy.sticky.heading(open);
    parts.slot.replaceChildren.apply(parts.slot, L.sticky.view.lineNodes(shown, handlers));
    parts.copy.disabled = !open;
  }

  /** Reads the entries that are not on paper. A failed read keeps what the note holds, so lines in the queue still show. */
  function fill() {
    var range = L.paper.model.range(state.today);
    return L.api.listNotOnPaper(range.from, range.to).then(function (entries) {
      state.entries = entries;
      state.written = {};
    }, function () { /* offline: the note keeps its lines */ }).then(paint);
  }

  /** Sends the waiting lines. Each one the server took replaces its pending row in place (same id); a refused one is said once. */
  function sync() {
    if (!L.inbox.outbox.items().length) return Promise.resolve();
    return L.inbox.outbox.flush().then(function (result) {
      state.entries = result.sent.reduce(function (entries, entry) { return L.paper.model.without(entries, entry.id).concat([entry]); }, state.entries);
      paint();
      if (result.refused.length) L.toast.show(L.copy.sticky.addFailed, 'fail');
    }, function () { /* the queue is kept for the next try */ });
  }

  /** Adds a typed line: it shows at once (sent, or pending in the queue); a refusal keeps the field and says so. */
  function addLine(values) {
    return L.inbox.outbox.add(values).then(function (result) {
      if (result.entry) state.entries = L.paper.model.without(state.entries, result.entry.id).concat([result.entry]);
      paint();
      if (state.onChange) state.onChange();
      return true;
    }, function () {
      L.toast.show(L.copy.sticky.addFailed, 'fail');
      return false;
    });
  }

  /** Sets a line written or unwritten on the server first, then shows it; a refusal keeps the line as it was and says so. */
  function mark(entry, written) {
    var call = written ? L.api.markWritten : L.api.unmarkWritten;
    return call(entry.id).then(function () {
      if (written) state.written[entry.id] = true;
      else delete state.written[entry.id];
      paint();
      if (state.onChange) state.onChange();
    }, function () {
      L.toast.show(written ? L.copy.sticky.writtenFailed : L.copy.sticky.undoFailed, 'fail');
    });
  }

  var handlers = {
    // A line added while the note is still being read waits for it, so the read cannot overwrite the new line.
    add: function (text, type) {
      var values = L.sticky.model.newEntry(text, state.today, type);
      return state.loaded.then(function () { return addLine(values); });
    },
    written: function (entry) { return mark(entry, true); },
    undo: function (entry) { return mark(entry, false); },
    copyAll: function () { L.clipboard.copy(L.sticky.model.unwritten(lines())); }
  };

  /** Builds the note once. */
  function build() {
    state.today = L.dates.todayIso();
    parts = L.sticky.view.shell(handlers);
    paint();
    window.addEventListener('online', sync);
  }

  /** The note's element, for the log to put on Today's page. onChange runs after a line was added, written or undone (the log reads its days again quietly). */
  function node(onChange) {
    if (!parts) build();
    state.onChange = onChange;
    return parts.node;
  }

  /** Reads the note again (the log does this when Today is shown): today's date, the lines not on paper, then the waiting lines are sent. */
  function refresh() {
    if (!parts) build();
    state.today = L.dates.todayIso();
    state.loaded = fill().then(sync);
    return state.loaded;
  }

  /** Notes whether the field has the focus, just before the log redraws its page and takes the note off it. */
  function remember() {
    state.focused = !!parts && document.activeElement === parts.input;
  }

  /** Gives the field its focus back after the redraw, when it had it before. */
  function restore() {
    if (state.focused && parts && parts.node.isConnected) parts.input.focus({ preventScroll: true });
    state.focused = false;
  }

  /** True when the field holds a line that is not sent yet (so an update reload must wait). */
  function hasDraft() {
    return !!parts && L.sticky.model.titleOf(parts.input.value) !== '';
  }

  L.sticky.main = { node: node, refresh: refresh, remember: remember, restore: restore, hasDraft: hasDraft };
})();
