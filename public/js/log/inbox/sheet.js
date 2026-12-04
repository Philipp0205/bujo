/*
 * The Inbox sheet: the entries added on the phone that are not on paper yet, by day. Add a line (a task for today), edit its text or
 * delete it, say it is Written down, or Copy all to write them on the page. An entry leaves the list when it is marked as written or
 * when a scan matches it (the server marks it on paper). Opens at once, inside the tap, and fills when the server answers.
 * Needs ak-dom.js, nav/overlays.js, clipboard.js, toast.js, api.js, paper/model.js, inbox/model.js and inbox/view.js.
 * options: today, onCount(count) once the list is read or changes, onChanged() after an entry was added, changed or removed,
 * onClose(), focusAdd (true: the add field takes focus, for the Add tab).
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.inbox = L.inbox || {};

  /** Redraws the sheet from its state: the sub line, the rows, and the Copy all button. */
  function paint(parts, state, handlers) {
    parts.sub.textContent = L.inbox.view.subText(state);
    parts.slot.replaceChildren.apply(parts.slot, [].concat(L.inbox.view.content(state, handlers)));
    parts.copy.disabled = state.status !== 'ready' || !state.entries.length;
  }

  /** Reads the list into the state and draws it. A failed read shows the failure line. */
  function fill(parts, state, handlers) {
    var range = L.paper.model.range(state.today);
    return L.api.listNotOnPaper(range.from, range.to).then(function (entries) {
      state.entries = entries;
      state.status = 'ready';
    }, function () {
      state.status = 'error';
    }).then(function () { paint(parts, state, handlers); });
  }

  /** Tells the log the list changed: the count on its button, and a quiet read of the rows. */
  function changed(parts, state, options, handlers) {
    paint(parts, state, handlers);
    options.onCount(state.entries.length);
    options.onChanged();
  }

  /** The actions of the rows and the add field. Each calls the server first, then shows the result; a refusal keeps the list and says so. */
  function handlersOf(parts, state, options) {
    var copy = L.copy.inbox;
    var handlers = {};
    var failed = function (text) { return function () { L.toast.show(text, 'fail'); return false; }; };
    handlers.add = function (text) {
      var values = L.inbox.model.newEntry(text, state.today);
      // A line added while the list is still being read waits for it, so the read cannot overwrite the new line.
      return state.loaded.then(function () { return L.api.create(values); }).then(function (entry) {
        state.entries = state.entries.concat([entry]);
        changed(parts, state, options, handlers);
        return true;
      }, failed(copy.addFailed));
    };
    handlers.edit = function (entry, text) {
      return L.api.update(entry.id, { title: L.inbox.model.titleOf(text) }).then(function (saved) {
        state.entries = L.inbox.model.replace(state.entries, saved);
        changed(parts, state, options, handlers);
      }, failed(copy.saveFailed));
    };
    handlers.remove = function (entry) {
      return L.api.remove(entry.id).then(function () {
        state.entries = L.paper.model.without(state.entries, entry.id);
        changed(parts, state, options, handlers);
      }, failed(copy.removeFailed));
    };
    handlers.written = function (entry) {
      return L.api.markWritten(entry.id).then(function () {
        state.entries = L.paper.model.without(state.entries, entry.id);
        changed(parts, state, options, handlers);
      }, failed(copy.writtenFailed));
    };
    return handlers;
  }

  /** Opens the sheet. Returns the kit's handle, or null when another sheet is open. */
  function open(options) {
    var state = { entries: [], status: 'loading', today: options.today, loaded: Promise.resolve() };
    var handlers = {};
    var parts = L.inbox.view.shell(function (text) { return handlers.add(text); }, function () { L.clipboard.copy(state.entries); });
    handlers = handlersOf(parts, state, options);
    paint(parts, state, handlers);
    var sheet = BujoNav.overlays.showSheet(parts.node, { onClose: options.onClose });
    if (!sheet) return null;
    state.loaded = fill(parts, state, handlers).then(function () { if (state.status === 'ready') options.onCount(state.entries.length); });
    if (options.focusAdd) parts.add.focus();
    return sheet;
  }

  L.inbox.sheet = { open: open };
})();
