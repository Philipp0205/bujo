/*
 * The sheet after a scan was applied that moved open tasks onto a page: how many, the notebook pages they went to (or the days, when a page has no
 * number yet), and Rescan these pages, which opens the scan page by page (scan/rescan.js). When the monthly-log nudge is due it follows under the pages, with its own buttons
 * (open the monthly log, remind me later, not now); the nudge is done for today once the sheet closes. It builds nodes and calls back, it fetches nothing.
 * Needs ak-dom.js, nav/overlays.js, copy.js, scan/copy.js, dates.js, scan/moved.js, remind/store.js and remind/snooze-view.js.
 * options: moved (the places from scan/moved.js destinations), today, onRescan(places), onOpenMonth().
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.scan = L.scan || {};

  /** The line that names the pages: their notebook numbers, or the days of the pages that have none. */
  function pagesLine(places) {
    var copy = L.copy.scan.summary;
    var numbers = L.scan.moved.numbersOf(places);
    var text = numbers.length ? copy.pages(numbers) : copy.days(places.map(function (place) { return L.dates.dayHeading(place.date); }));
    return h('p', { class: 'remind-text scan-summary-pages', 'data-testid': 'scan-summary-pages' }, text);
  }

  /** The monthly-log nudge parts: its text, and the dock buttons that open it, postpone it or leave it. */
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

  /** The dock of the summary: Rescan these pages, then the nudge's buttons when it is due, else a quiet Done. */
  function dockOf(actions, nudge) {
    var copy = L.copy.scan.summary;
    var rescan = h('button', { class: 'ak-btn ak-btn-accent', type: 'button', 'data-testid': 'scan-summary-rescan', onclick: actions.rescan }, copy.rescan);
    var done = h('button', { class: 'ak-btn ak-btn-quiet', type: 'button', 'data-testid': 'scan-summary-close', onclick: actions.close }, copy.close);
    return [rescan].concat(nudge ? nudge.dock : [done]);
  }

  /** Opens the summary. Returns the kit's handle, or null when another sheet is open. */
  function open(options) {
    var copy = L.copy.scan.summary;
    var count = options.moved.reduce(function (sum, place) { return sum + place.count; }, 0);
    var due = L.remind.store.monthlyDue(options.today);
    var state = { snoozing: false, nudged: false };
    var body = h('div', { class: 'ak-sheet-scroll' });
    var dock = h('div', { class: 'ak-sheet-dock' });
    var sheet = null;
    var actions = {
      close: function () { sheet.close(); },
      rescan: function () { sheet.close(); options.onRescan(options.moved); },
      openMonth: function () { sheet.close(); options.onOpenMonth(); },
      askSnooze: function () { state.snoozing = true; paint(); },
      snooze: function (day) { L.remind.store.snoozeMonthly(options.today, day); sheet.close(); }
    };

    /** Redraws the sheet: the pages and the dock, with the monthly nudge under the pages when it is due, or its snooze choice in its place. */
    function paint() {
      var nudge = !due ? null : state.snoozing ? snoozeParts(options, actions) : nudgeParts(actions);
      state.nudged = !!nudge;
      if (nudge && !state.snoozing) L.remind.store.shownMonthly();
      body.replaceChildren.apply(body, [pagesLine(options.moved)].concat(nudge ? nudge.text : []));
      dock.replaceChildren.apply(dock, state.snoozing ? nudge.dock : dockOf(actions, nudge));
    }

    var node = h('div', { class: 'ak-sheet sheet-entry', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'scan-summary-title', 'data-testid': 'scan-summary' },
      h('div', { class: 'ak-sheet-head' }, h('div', { class: 'ak-grabber' }), h('h2', { class: 'sheet-title', id: 'scan-summary-title' }, copy.title),
        h('p', { class: 'sheet-sub', 'data-testid': 'scan-summary-sub' }, copy.sub(count))),
      body, dock);
    paint();
    sheet = BujoNav.overlays.showSheet(node, { onClose: function () { if (state.nudged) L.remind.store.dismissMonthly(options.today); } });
    return sheet;
  }

  /** The snooze choice of the monthly nudge, as the text and dock the sheet draws. */
  function snoozeParts(options, actions) {
    var choice = L.remind.snoozeView.build({ today: options.today, onPick: actions.snooze });
    return { text: choice.body, dock: choice.dock };
  }

  L.scan.summary = { open: open };
})();
