/*
 * The unified migrate sheet: one scrolling list of every open task of an earlier day and every entry not on paper yet (each once), by day,
 * oldest first. A task row can be moved (Daily, Monthly, Future, Collection or Drop), written down, or both; any other row can only be written
 * down. A decided row stays in the list as one result line, with its Written down toggle and Page field still working, until the sheet closes.
 * Done ends the review with a short tally, the pages written (and an offer to scan them again) and the monthly-log nudge. Closing early leaves
 * everything undecided where it is. Moves go through migrate/choices.js and move/pick.js, written marks through markWritten, page numbers
 * through migrate/pages.js. Opens at once, inside the tap, and fills when the server answers.
 * Needs ak-dom.js, nav/overlays.js, clipboard.js, toast.js, copy.js, api.js, paper/count.js and the other migrate/ files, remind/store.js and move/chooser.js.
 * options: today(), onCount(count) once the list is read, onChanged() after an entry was written, onPage() after a page number was saved,
 * onOpenMonth() and onScan() (both called after the sheet is closed).
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.migrate = L.migrate || {};

  /** The sheet: its parts to redraw (the sub line, the scroll slot and the dock). */
  function shell() {
    var sub = h('p', { class: 'sheet-sub', 'data-testid': 'migrate-sub', 'aria-live': 'polite' });
    var slot = h('div', { class: 'todo-list', 'data-testid': 'migrate-list' });
    var dock = h('div', { class: 'ak-sheet-dock' });
    var node = h('div', { class: 'ak-sheet todo-sheet sheet-entry sheet-migrate', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'migrate-title', 'data-testid': 'migrate-review' },
      h('div', { class: 'ak-sheet-head' }, h('div', { class: 'ak-grabber' }), h('h2', { class: 'sheet-title', id: 'migrate-title' }, L.copy.migrate.title), sub),
      h('div', { class: 'ak-sheet-scroll' }, slot), dock);
    return { node: node, sub: sub, slot: slot, dock: dock };
  }

  /** How many rows still wait for the person: not decided and not written down. */
  function left(state) {
    return state.rows.filter(function (row) { return !row.decision && !row.written; }).length;
  }

  /** The line under the title. */
  function subText(state) {
    if (state.ended) return L.copy.migrate.doneSub;
    return state.status === 'ready' && state.rows.length ? L.copy.migrate.sub(left(state)) : L.copy.migrate.emptySub;
  }

  /** The dock of the list: Copy all and Daily for all remaining side by side, and Done under them. */
  function listDock(c) {
    var words = L.copy.migrate;
    var ready = c.state.status === 'ready';
    var copy = h('button', {
      class: 'ak-btn ak-btn-quiet', type: 'button', 'data-testid': 'copy-all', disabled: !ready || !L.migrate.model.copyable(c.state.rows).length,
      onclick: function () { L.clipboard.copy(L.migrate.model.copyable(c.state.rows)); }
    }, words.copyAll);
    var all = h('button', {
      class: 'ak-btn ak-btn-quiet', type: 'button', 'data-action': 'daily-all', disabled: !ready || c.state.busy || !c.state.rows.some(L.migrate.model.waiting), onclick: function () { dailyAll(c); }
    }, words.dailyAll);
    var done = h('button', { class: 'ak-btn ak-btn-accent', type: 'button', 'data-action': 'migrate-done', 'data-testid': 'migrate-done', disabled: c.state.busy, onclick: function () { finish(c); } }, words.done);
    return [h('div', { class: 'migrate-dock-row' }, copy, all), done];
  }

  /** The dock of the summary: the rescan button when there is one, then the nudge buttons or Close. */
  function summaryDock(c, nudge) {
    var close = h('button', { class: 'ak-btn ak-btn-quiet', type: 'button', 'data-action': 'migrate-close', onclick: c.actions.close }, L.copy.migrate.close);
    var rescan = L.migrate.summary.rescan(c.state.rows, c.actions.rescan);
    return [rescan].concat(nudge ? nudge.dock : [close]).filter(Boolean);
  }

  /** The summary replaces the list: the tally, the pages, and the nudge text. */
  function paintSummary(c) {
    var nudge = c.state.nudged ? L.migrate.summary.nudge(c.state.snoozing, c.options.today(), c.actions) : null;
    var parts = [L.migrate.summary.tally(c.state.rows), L.migrate.summary.pages(c.state.rows)].concat(nudge ? nudge.text : []).filter(Boolean);
    c.parts.slot.replaceChildren.apply(c.parts.slot, parts);
    c.parts.dock.replaceChildren.apply(c.parts.dock, summaryDock(c, nudge));
  }

  /** Redraws the sub line and the dock (after a row changed). */
  function paintChrome(c) {
    c.parts.sub.textContent = subText(c.state);
    if (c.state.ended) return;
    c.parts.dock.replaceChildren.apply(c.parts.dock, listDock(c));
  }

  /** Redraws the whole sheet from its state. */
  function paintAll(c) {
    c.parts.sub.textContent = subText(c.state);
    if (c.state.ended) { paintSummary(c); return; }
    var content = L.migrate.rows.list(c.state, c.handlers);
    c.parts.slot.replaceChildren.apply(c.parts.slot, [].concat(content));
    c.parts.dock.replaceChildren.apply(c.parts.dock, listDock(c));
  }

  /** Redraws one row in place, so the scroll and a field being typed in elsewhere stay as they are. */
  function paintRow(c, row) {
    var node = Array.prototype.filter.call(c.parts.slot.querySelectorAll('.migrate-row'), function (item) { return item.getAttribute('data-id') === row.entry.id; })[0];
    if (node) node.replaceWith(L.migrate.rows.rowView(row, c.handlers));
    else paintAll(c);
    paintChrome(c);
  }

  /** Reads the two lists into rows and draws them. A failed read shows the failure line. */
  function fill(c) {
    var today = c.options.today();
    return L.paper.count.read(today).then(function (lists) {
      c.state.rows = L.migrate.model.union(lists.review, lists.off, today);
      c.state.status = 'ready';
      c.options.onCount(c.state.rows.length);
    }, function () {
      c.state.status = 'error';
    }).then(function () { if (!c.state.closed) paintAll(c); });
  }

  /** Marks a row's entry as written again after a move, so it is on paper on its new page. A refusal says so and takes the mark off the row. */
  function rewrite(c, row) {
    return L.api.markWritten(row.entry.id).then(function (entry) {
      row.entry = entry;
      c.options.onChanged();
    }, function () {
      row.written = false;
      L.toast.show(L.copy.migrate.writtenFailed, 'fail');
    });
  }

  /** A row was decided: it keeps the saved entry and folds. A row written down before is marked written again, after the move. */
  function decided(c, row, decision, saved) {
    row.entry = saved;
    row.decision = decision;
    row.busy = false;
    L.migrate.pages.reset(row);
    return (row.written ? rewrite(c, row) : Promise.resolve()).then(function () { paintRow(c, row); });
  }

  /** Runs one destination for a row. Resolves with true once saved, false when it was refused (the row stays as it was). Closing a chooser with no pick resolves nothing. */
  function decide(c, row, action) {
    if (row.busy || c.state.ended) return Promise.resolve(false);
    return new Promise(function (resolve) {
      L.migrate.choices.decide(row.entry, action, c.options.today(), {
        start: function () { row.busy = true; paintRow(c, row); },
        done: function (decision, saved) { decided(c, row, decision, saved).then(function () { resolve(true); }); },
        fail: function () { row.busy = false; paintRow(c, row); resolve(false); }
      });
    });
  }

  /** The Written down toggle: the entry is marked written at its place now. A refusal leaves the row as it was. */
  function writeDown(c, row) {
    if (row.written || row.busy) return;
    row.busy = true;
    paintRow(c, row);
    L.api.markWritten(row.entry.id).then(function (entry) {
      row.entry = entry;
      row.written = true;
      row.busy = false;
      L.migrate.pages.prefill(row);
      paintRow(c, row);
      c.options.onChanged();
    }, function () {
      row.busy = false;
      L.toast.show(L.copy.migrate.writtenFailed, 'fail');
      paintRow(c, row);
    });
  }

  /** A change in a Page field: saved when it is new and valid. */
  function setPage(c, row, text) {
    L.migrate.pages.commit(row, text).then(function (result) {
      if (result.redraw) paintRow(c, row);
      if (result.saved) c.options.onPage();
    });
  }

  /** Moves every task not decided yet to today, one after the other. A refusal stops there. */
  function dailyAll(c) {
    if (c.state.busy) return;
    c.state.busy = true;
    paintChrome(c);
    var queue = c.state.rows.filter(L.migrate.model.waiting);
    var next = function (at) {
      if (at >= queue.length) return Promise.resolve();
      return decide(c, queue[at], 'daily').then(function (ok) { return ok ? next(at + 1) : undefined; });
    };
    next(0).then(function () { c.state.busy = false; paintChrome(c); });
  }

  /** Done: ends the review. With something decided or written a summary replaces the list; otherwise the sheet just closes. */
  function finish(c) {
    if (c.state.busy) return;
    if (!L.migrate.model.didAnything(c.state.rows)) { c.actions.close(); return; }
    c.state.ended = true;
    c.state.nudged = L.migrate.model.decisions(c.state.rows).length > 0 && L.remind.store.monthlyDue(c.options.today());
    if (c.state.nudged) L.remind.store.shownMonthly();
    paintAll(c);
  }

  /** The sheet closed by any route: a monthly-log nudge that was on screen is done for today. */
  function closed(c) {
    c.state.closed = true;
    L.move.chooser.close();
    if (c.state.nudged) L.remind.store.dismissMonthly(c.options.today());
  }

  /** Opens the sheet over the log. Returns the kit's handle, or null when another sheet is open. */
  function open(options) {
    var c = { options: options, parts: shell(), state: { rows: [], status: 'loading', ended: false, busy: false, snoozing: false, nudged: false, closed: false }, sheet: null };
    c.handlers = {
      run: function (row, action) { decide(c, row, action); },
      written: function (row) { writeDown(c, row); },
      page: function (row, text) { setPage(c, row, text); }
    };
    var after = function (next) { return function () { c.sheet.close(); if (next) next(); }; };
    c.actions = {
      close: after(null),
      rescan: after(options.onScan),
      openMonth: after(options.onOpenMonth),
      askSnooze: function () { c.state.snoozing = true; paintAll(c); },
      snooze: function (day) { L.remind.store.snoozeMonthly(options.today(), day); c.sheet.close(); }
    };
    paintAll(c);
    c.sheet = BujoNav.overlays.showSheet(c.parts.node, { onClose: function () { closed(c); } });
    if (c.sheet) fill(c);
    return c.sheet;
  }

  L.migrate.sheet = { open: open };
})();
