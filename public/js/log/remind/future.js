/*
 * The future-log nudge: a small sheet, shown on the first open of the log in a calendar month, asking the person to check the Future
 * log. "Open the future log" and "Not now" (and Escape, Back, the scrim) all record the month as done, so it shows once a month.
 * "Remind me later" swaps the sheet to the snooze choice (next month or a picked date, at most 90 days ahead); the nudge then stays
 * away until that day and shows once. Never forced. Needs ak-dom.js, nav/overlays.js, copy.js, remind/store.js and remind/snooze-view.js.
 * options: today(), onOpenFuture().
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.remind = L.remind || {};

  /** The sheet node: a title, its body and its dock, both kept so the snooze choice can replace them. */
  function build(body, dock) {
    var words = L.copy.remind.future;
    var scroll = h('div', { class: 'ak-sheet-scroll' }, body);
    var bottom = h('div', { class: 'ak-sheet-dock' }, dock);
    var node = h('div', { class: 'ak-sheet sheet-entry sheet-migrate sheet-remind', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'remind-title', 'data-testid': 'remind-future' },
      h('div', { class: 'ak-sheet-head' }, h('div', { class: 'ak-grabber' }), h('h2', { class: 'sheet-title', id: 'remind-title' }, words.title), h('p', { class: 'sheet-sub' }, words.sub)),
      scroll, bottom);
    return { node: node, scroll: scroll, dock: bottom };
  }

  /** The first view: one line of text and the three buttons (open, remind me later, not now). */
  function firstView(actions) {
    var words = L.copy.remind.future;
    var open = h('button', { class: 'ak-btn', type: 'button', 'data-testid': 'remind-future-open', onclick: actions.open }, words.open);
    var snooze = h('button', { class: 'ak-btn ak-btn-quiet', type: 'button', 'data-testid': 'remind-future-snooze', onclick: actions.snooze }, L.copy.remind.snooze.action);
    var later = h('button', { class: 'ak-btn ak-btn-quiet', type: 'button', 'data-testid': 'remind-future-later', onclick: actions.later }, words.later);
    return { body: h('p', { class: 'remind-text' }, words.text), dock: [open, snooze, later] };
  }

  /** Shows the nudge when it is due (this month not dismissed, and no snooze still running). Returns the kit's handle, or null when it did not show. */
  function maybeShow(options) {
    var today = options.today();
    if (!L.remind.store.futureDue(today)) return null;
    var sheet = null;
    var close = function () { if (sheet) sheet.close(); };
    var first = firstView({ open: function () { close(); options.onOpenFuture(); }, later: close, snooze: function () { showChoice(); } });
    var parts = build(first.body, first.dock);
    /** Swaps the sheet to the snooze choice. */
    function showChoice() {
      var choice = L.remind.snoozeView.build({ today: today, onPick: function (day) { L.remind.store.snoozeFuture(today, day); close(); } });
      parts.scroll.replaceChildren.apply(parts.scroll, choice.body);
      parts.dock.replaceChildren.apply(parts.dock, choice.dock);
    }
    sheet = BujoNav.overlays.showSheet(parts.node, { onClose: function () { L.remind.store.dismissFuture(today); } });
    if (sheet) L.remind.store.shownFuture();
    return sheet;
  }

  L.remind.future = { maybeShow: maybeShow };
})();
