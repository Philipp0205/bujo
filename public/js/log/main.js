/*
 * Boots the log: loads the days, renders the page of the view on screen, and wires the sheets. Needs every other log file and core.js.
 * The state lives here and nowhere else. The log is read-only: the paper is where entries change, and a scan with its review is how the app
 * learns of it. The scan flow (the Scan button, ?scan=1) and the review of a finished scan (the scan indicator, ?review=) start from here,
 * whichever tab is on screen. The log is a notebook with three views (Future, Month, Daily, js/log/horizon), one pane of the Journal tab
 * (js/journal), which owns the other pane (the Notebook, with the index). There is no switcher row: the other views are opened from the index.
 * Daily is a page per day (js/log/pages), turned by swipe, arrows, keys, the date picker or a ?day= link; state.page is the day on screen,
 * or null to follow today. A swipe, an arrow of a day, an edge tap and a key turn through every page of the notebook in paper order
 * (js/log/pages/walk.js, the Journal host opens the page, also a collection or the index); the arrows of Month and Future step through their own pages. Month shows one month (state.month, null follows this month) and Future the next six months. Month and
 * Future read one span of days, Daily its window around today, so a switch reads again (state.loadedKey says which read is held).
 * The Journal shows it on a cold load of /journal and again whenever its tab is shown (the log stays in the document, hidden, while another tab
 * is on screen). The last rows come from AppKit.swr at once.
 * While an entry waits for its push to Nextcloud, the log
 * reads its own API again every so often (never Nextcloud) and stops when nothing is pending. It also asks the
 * what's-new boot to show entries the person has not seen yet.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  var root = document.getElementById('log');
  var state = {
    status: 'loading', entries: [], traces: [], offline: false, today: L.dates.todayIso(), focus: null, version: 0, drawnToday: null,
    page: null, turn: null, arrival: false, view: 'daily', month: null, part: 'calendar', futurePage: 0, loadedKey: null, orderSeen: 0
  };
  var booted = false;
  var armed = false;
  var POLL_MS = 800;
  var pollTimer = null;

  /** What a row can open: a note its sheet, an entry whose sync failed the retry sheet. rescan scans the page of a day again. */
  var actions = {
    openNote: function (entry) { openNote(entry); },
    openSync: function (entry) { L.sync.sheet.open({ entry: entry, onRetried: function () { load(true, 'plain'); } }); },
    rescan: function (date) { rescanDay(date); },
    changed: function () { reload(); },
    sticky: function () { return L.sticky.main.node(function () { load(true, 'plain'); }); }
  };

  /** What a nudge may ask of the log: today's date and a switch to a view. */
  function nudgeContext() {
    return { today: function () { return state.today; }, openView: switchView };
  }

  /** The log nudges (the future-log reminder), asked for only once the what's-new sheet of the first visit is done (armed), and only while the log is on screen. */
  function remindFuture() {
    if (!armed) return;
    window.setTimeout(function () { if (root.offsetParent !== null) L.nudges.open(nudgeContext()); }, 0);
  }

  /** The what's-new sheet of the first visit is closed (or there was none): the nudges may ask at every later show of the log, and now too unless quiet (a link opened a place, so nothing covers it). */
  function arm(quiet) {
    armed = true;
    if (!quiet) remindFuture();
    window.setTimeout(focusOnOpen, 0);
  }

  /** Offers the first-open focus to the capture input (js/log/start/focus.js decides whether it may take it). */
  function focusOnOpen() {
    L.focus.attempt({ root: root, armed: armed, ready: state.status === 'ready', view: state.view, date: shownPage().date, today: state.today });
  }

  /** What the pages draw: the live entries and, after them, the traces that moves left (a day with only a trace is still a page). */
  function drawn() {
    return L.move.traces.withTraces(state.entries, state.traces);
  }

  /** The page on screen: its day and the days that are pages. While loading the day is the one asked for, since there are no entries to check it against.
   * A day the notebook holds (it has a number) is a page too, even with no entries. A day on a paper page that holds several days shows that page, led by its first day. */
  function shownPage() {
    var days = L.pages.model.sequence(drawn(), state.today);
    var ready = state.status === 'ready';
    var known = days.concat(L.pages.walk.dayRefs());
    return { days: days, date: ready ? L.pages.walk.daysOf(L.pages.model.settle(known, state.page, state.today))[0] : state.page || state.today };
  }

  /** Shows a day (today is the page that follows today, so it is stored as null). */
  function setPage(date) {
    state.page = date === state.today ? null : date;
  }

  /** The month the Month view shows: the one picked, else this month. */
  function shownMonth() {
    return state.month || L.pages.model.monthOf(state.today);
  }

  /** The day a scanned page falls back to when it names none: the day on screen in the Daily log, else today or the first of the month on screen. */
  function scanDay() {
    if (state.view === 'daily') return shownPage().date;
    var month = shownMonth();
    return month === L.pages.model.monthOf(state.today) ? state.today : month + '-01';
  }

  /** Starts the scan flow with the phone camera opening at once. Runs inside the tap on the Scan tab, so the chooser may open.
   * The open view goes along as a hint for the kind of page. */
  function startScan() {
    L.scan.flow.start({ day: scanDay(), view: state.view, onApplied: applied, autoCapture: true });
  }

  /** Scans the page of one day again: the day is named on purpose (picked), so a photo files on it and matches its entries, whatever date the page header shows. */
  function rescanDay(date) {
    L.scan.flow.start({ day: date, view: 'daily', pinned: true, picked: true, onApplied: applied, autoCapture: true });
  }

  /** Starts the scan flow for a rescan of pages (scan/rescan.js adds the options), landing where an apply lands. */
  function openRescan(options) {
    L.scan.flow.start(Object.assign({ onApplied: applied }, options));
  }

  /** Scans the pages the summary named again, one page at a time, each targeted at its page number. */
  function rescanPages(places) {
    L.scan.rescan.begin(places, openRescan);
  }

  /** Scans a saved note again: the camera opens in note mode and the review offers to update that note. */
  function rescanNote(values) {
    L.scan.flow.start({ day: values.date, replaceNote: { id: values.id, title: values.title, date: values.date }, onApplied: applied, autoCapture: true });
  }

  /** A scan request of the Journal host: pages for a collection when it names one (the Add page of a collection page), the scan of a saved note again when it
   * names one (from the notebook), else a plain scan. */
  function scanFor(ctx) {
    if (ctx.addTo) L.scan.flow.start({ day: state.today, addTo: ctx.addTo, onApplied: applied, autoCapture: true });
    else if (ctx.replaceNote) rescanNote(ctx.replaceNote);
    else startScan();
  }

  /** Opens the review of a finished background scan (from the scan indicator). The queue hands the scan over once, so a second tap opens nothing. */
  function reviewScan(id) {
    BujoScanq.queue.init().then(function () {
      var job = BujoScanq.queue.beginReview(id);
      if (job) L.scan.flow.review(job, applied, function (params) { L.scan.rescan.reviewed(params, openRescan); });
    });
  }

  function openNote(entry) {
    L.note.read.open({ values: L.note.model.fromEntry(entry), onSaved: reload, onRescan: rescanNote });
  }

  /** An entry list read from the server (the day window, or the span of Month and Future), with its traces apart. */
  function take(list) {
    var parts = L.move.traces.split(list);
    state.entries = parts.entries;
    state.traces = parts.traces;
  }

  /** After a scan is applied or a note saved: show where it landed, on the Journal tab (the scan may have started on another tab). A saved note is not on any day,
   * so the Notebook pane opens. Month tasks and a calendar open the Month view on their month, a future page the Future view, a day the Daily view even when it
   * is outside the usual window. A month the views do not reach opens the Daily view on its first day instead. When the scan moved open tasks onto a page, the
   * summary follows. */
  function applied(result) {
    if (result.view === 'notes') { BujoJournal.main.showNotebook(result.collection); return; }
    if (result.view === 'index') { BujoNav.router.go('journal', { heft: true }); return; }
    BujoJournal.main.showLog();
    openPlace(result);
    L.nudges.applied(result, nudgeContext());
    if (result.moved && result.moved.length) summarize(result.moved);
  }

  /** Points the log at a place ({ view, date } or { view, month, part }) and reads it. */
  function openPlace(place) {
    land(place);
    reload();
  }

  /** The sheet after tasks were moved onto a page: where they went, Rescan these pages, and the monthly-log nudge when it is due. */
  function summarize(places) {
    L.scan.summary.open({ moved: places, today: state.today, onRescan: rescanPages, onOpenMonth: function () { switchView('month'); } });
  }

  /** Points the log at the place a result or a request names, without reading anything. */
  function land(result) {
    if (result.view === 'future') showHorizon('future', null, 'calendar');
    else if (result.view === 'month') showMonthOrDay(result.month, result.part);
    else showDay(result.date);
  }

  /** Points the log at a day of the Daily view. */
  function showDay(date) {
    state.view = 'daily';
    state.focus = date;
    setPage(date);
  }

  /** Points the log at the Future view (its first page), or at the Month view on a month and one of its pages (calendar or tasks). */
  function showHorizon(view, month, part) {
    state.view = view;
    state.month = month && month !== L.pages.model.monthOf(state.today) ? month : null;
    state.part = part || 'calendar';
    state.futurePage = 0;
  }

  /** The Month view on a month the views reach, else the Daily view on its first day. */
  function showMonthOrDay(month, part) {
    if (L.horizon.model.readMonth(month, state.today)) showHorizon('month', month, part);
    else showDay(month + '-01');
  }

  /** The body of the page for the current status: the cards of the view on screen, with a quiet hint above them while offline. */
  function body(date) {
    if (state.status !== 'ready') return L.view.stateNote(state.status, reload);
    return [state.offline ? L.view.offlineHint() : null, viewBody(date)];
  }

  /** The cards of the view: a day (or the days of one paper page), a month or the six months. */
  function viewBody(date) {
    var ctx = { entries: drawn(), today: state.today, actions: actions, month: shownMonth(), part: state.part, page: state.futurePage };
    if (state.view === 'future') return L.horizon.screen.futureBody(ctx);
    if (state.view === 'month') return L.horizon.screen.monthBody(ctx);
    return L.view.sharedPage(L.pages.walk.daysOf(date), ctx.entries, actions, state.today);
  }

  /** The nodes above the page: the italic title header (with the Settings link), and under it the "scan ready" row when a scan waits for review. */
  function topNodes() {
    return [L.view.header(L.copy.horizon.titles[state.view]), L.scan.pending.current()].filter(Boolean);
  }

  /** True when a page may turn: only once the days are loaded. */
  function canTurn() {
    return state.status === 'ready';
  }

  /** True once the log is on screen: a swipe, arrow or key may ask for the next page in paper order even while a page is still loading (that page is dropped). */
  function canFlip() {
    return booted;
  }

  /** Shows another day of the notebook. direction ('next' or 'prev') only picks the way the leaf slides in. */
  function turnTo(date, direction) {
    if (!canTurn()) return;
    var shown = shownPage().date;
    if (date === shown) return;
    state.turn = direction || (date > shown ? 'next' : 'prev');
    setPage(date);
    render();
  }

  /** Shows another page of the Month view: { month, part }. This month is stored as null, so the view keeps following today. */
  function turnToMonthPage(page, direction) {
    if (!canTurn()) return;
    state.month = page.month === L.pages.model.monthOf(state.today) ? null : page.month;
    state.part = page.part;
    state.turn = direction;
    render();
  }

  /** Shows the other page of the Future view (0 or 1). */
  function turnToFuturePage(page, direction) {
    if (!canTurn()) return;
    state.futurePage = page;
    state.turn = direction;
    render();
  }

  /** The arrow of a date row: a day turns to the page before or after it in paper order, Month and Future step through their own pages. */
  function turnBy(direction) {
    if (state.view === 'daily') flip(direction);
    else stepView(direction);
  }

  /** The swipe, an edge tap or a key: the Journal host opens the page that follows or precedes this one in paper order, whatever kind it is. */
  function flip(direction) {
    BujoJournal.main.turn(direction);
  }

  /** The arrow of Month or Future: a month has two pages (calendar, tasks) in each of six months, Future has two. The ends have none. */
  function stepView(direction) {
    var step = direction === 'next' ? 1 : -1;
    if (state.view === 'future') {
      var future = L.horizon.model.futureStep(state.futurePage, step);
      if (future) turnToFuturePage(future.page, direction);
      return;
    }
    var page = L.horizon.model.monthStep({ month: shownMonth(), part: state.part }, step, state.today);
    if (page) turnToMonthPage(page, direction);
  }

  /** The page of the log on screen as the paper order names it: { kind: 'day' | 'month' | 'future', ref }. */
  function currentPage() {
    if (state.view === 'month') return { kind: 'month', ref: shownMonth() };
    if (state.view === 'future') return { kind: 'future', ref: 'future' };
    return { kind: 'day', ref: shownPage().date };
  }

  /** Shows the view the state names with the leaf sliding in. A view whose read is not the one held starts loading. */
  function enterView(direction) {
    state.turn = direction || null;
    state.version += 1;
    if (state.loadedKey !== sourceOf(state.view).key) state.status = 'loading';
    render();
    if (state.status === 'loading') load(false, 'first');
  }

  /** Turns to a day from another view: the Daily view shows it, reading a window that reaches it first when it lies outside the usual one. */
  function enterDay(date, direction) {
    state.view = 'daily';
    setPage(date);
    if (!L.pages.model.within(L.dates.windowWith(state.today, state.focus), date)) state.focus = date;
    enterView(direction);
  }

  /** The place of a page of the paper order, as openPlace takes it. */
  function placeOf(page) {
    if (page.kind === 'day') return { view: 'daily', date: page.ref };
    return page.kind === 'month' ? { view: 'month', month: page.ref, part: 'calendar' } : { view: 'future' };
  }

  /** Opens a day, a month or the future log by a page turn (the Journal host asks, with the way the leaf slides in). Before the log has its rows it opens the place plainly. */
  function openPage(page, direction) {
    if (!canTurn()) { openPlace(placeOf(page)); return; }
    if (page.kind === 'day') {
      if (state.view === 'daily') turnToPicked(page.ref, direction);
      else enterDay(page.ref, direction);
      return;
    }
    showHorizon(page.kind, page.kind === 'month' ? page.ref : null, 'calendar');
    enterView(direction);
  }

  /** The Today jump: back to the page of today, or to the calendar page of this month. */
  function turnHome() {
    if (state.view !== 'month') { turnTo(state.today); return; }
    var here = L.pages.model.monthOf(state.today);
    var later = shownMonth() + state.part > here + 'calendar';
    turnToMonthPage({ month: here, part: 'calendar' }, later ? 'prev' : 'next');
  }

  /** A day picked in the calendar or turned to: a page of the loaded days turns at once, a day beyond them is read first (the window stretches to it). */
  function turnToPicked(date, direction) {
    if (L.pages.model.within(L.dates.windowWith(state.today, state.focus), date)) { turnTo(date, direction); return; }
    if (!canTurn()) return;
    state.turn = direction || (date > shownPage().date ? 'next' : 'prev');
    state.focus = date;
    setPage(date);
    reload();
  }

  /** Opens the day picker under the date row. */
  function openPicker() {
    var anchor = root.querySelector('[data-testid="page-date"]');
    if (!anchor || !canTurn()) return;
    L.pages.picker.open({
      anchor: anchor, date: shownPage().date, today: state.today, marks: L.pages.model.marksOf(drawn()),
      loaded: L.dates.windowWith(state.today, state.focus), onPick: turnToPicked
    });
  }

  var nav = { turn: turnBy, flip: flip, pick: openPicker, home: turnHome };

  /** Which pages lie before and after the one on screen in paper order, as booleans (the edge strips and the arrows of a day show only where one lies). */
  function paperAround(ready) {
    if (!ready) return { prev: false, next: false };
    var here = currentPage();
    return { prev: !!L.pages.walk.step(here, 'prev'), next: !!L.pages.walk.step(here, 'next') };
  }

  /** The page of the notebook on screen: a day, a month or the six months, with the leaf that slides in after a turn. */
  function pageNode(turn) {
    if (state.view !== 'daily') return horizonNode(turn);
    var shown = shownPage();
    var ready = state.status === 'ready';
    var around = paperAround(ready);
    return L.pages.view.page({
      date: shown.date, ready: ready, isToday: shown.date === state.today, number: ready ? L.pages.model.numberOf(shown.days, shown.date) : 0,
      notebookNumber: ready ? L.pages.number.forDay(shown.date) : 0,
      around: around, paper: around,
      turn: turn, body: body(shown.date), nav: nav, view: 'daily'
    });
  }

  /** Which pages lie before and after the one on screen in Month or Future, as booleans (page 0 must not read as "none"). */
  function horizonAround(ready) {
    var none = { prev: false, next: false };
    if (!ready) return none;
    if (state.view === 'future') {
      return { prev: !!L.horizon.model.futureStep(state.futurePage, -1), next: !!L.horizon.model.futureStep(state.futurePage, 1) };
    }
    var page = { month: shownMonth(), part: state.part };
    return { prev: !!L.horizon.model.monthStep(page, -1, state.today), next: !!L.horizon.model.monthStep(page, 1, state.today) };
  }

  /** The key of the Month or Future page on screen: it lets a redraw keep the scroll and a turn start at the top. */
  function horizonKey() {
    return state.view === 'future' ? 'future:' + state.futurePage : shownMonth() + ':' + state.part;
  }

  /** The page of the Month or Future view: the same shell as a day, with its own head. */
  function horizonNode(turn) {
    var around = horizonAround(state.status === 'ready');
    var ctx = {
      ready: state.status === 'ready', turn: turn, body: body(null), nav: nav, view: state.view,
      around: around, paper: paperAround(state.status === 'ready'), number: 0
    };
    var month = shownMonth();
    var head = state.view === 'month'
      ? L.horizon.screen.monthHead({
        month: month, atHome: month === L.pages.model.monthOf(state.today) && state.part === 'calendar', around: around, nav: nav
      })
      : L.horizon.screen.futureHead({ around: around, nav: nav });
    return L.pages.view.shell(ctx, horizonKey(), head);
  }

  /** Puts the address in step with the view on screen. Not while the page of a link is still being found. */
  function syncAddress() {
    if (state.status !== 'ready' || state.arrival) return;
    L.pages.address.sync({ view: state.view, month: shownMonth(), date: shownPage().date, today: state.today });
  }

  /** Draws the whole page from the state, then inks its cards. The page is small, so nothing is patched in place. A redraw keeps the scroll of the sheet, a turn starts at the top. */
  function render() {
    var seen = L.pages.scroll.capture(root);
    L.sticky.main.remember();
    var turn = state.turn;
    state.turn = null;
    state.drawnToday = state.today;
    root.replaceChildren.apply(root, L.frame.nodes({ ribbon: ribbonShown() }).concat(topNodes(), [pageNode(turn)]));
    L.sticky.main.restore();
    L.pages.scroll.restore(root, seen, !!turn);
    L.ink.decorate.list(root);
    syncAddress();
    focusOnOpen();
  }

  /** True when the page on screen is today's daily page: only it carries the ribbon. */
  function ribbonShown() {
    return state.view === 'daily' && state.status === 'ready' && shownPage().date === state.today;
  }

  /** Reads the window around today, stretched to the day of the last applied scan or picked day. */
  function fetchWindow() {
    state.today = L.dates.todayIso();
    var range = L.dates.windowWith(state.today, state.focus);
    var numbers = Promise.all([L.pages.number.load(), L.pages.walk.load(state.today)]);
    return L.api.listWithTraces(range.from, range.to).then(function (list) { return numbers.then(function () { return list; }); });
  }

  /** Reads the span of Month and Future: the first of this month through the end of the sixth month, and the page order. */
  function fetchSpan() {
    state.today = L.dates.todayIso();
    var range = L.horizon.model.span(state.today);
    var order = L.pages.walk.load(state.today);
    return L.api.listWithTraces(range.from, range.to).then(function (list) { return order.then(function () { return list; }); });
  }

  /** What a view reads: its cache key and its fetcher. Month and Future share one span, so a switch between them needs no read. */
  function sourceOf(view) {
    var keys = BujoNav.data.KEYS;
    return view === 'daily' ? { key: keys.log, fetch: fetchWindow } : { key: keys.logAhead, fetch: fetchSpan };
  }

  /** A page asked for by a link that has no entries is not a page: the log shows today instead. True when that changed the page. */
  function settleArrival() {
    if (!state.arrival) return false;
    state.arrival = false;
    if (!state.page || L.pages.model.sequence(drawn(), state.today).indexOf(state.page) >= 0) return false;
    state.page = null;
    return true;
  }

  /** Takes a list that was read while the state was at version `seen`, from the source `key`. True when the screen has to change. A list that came from the
   * server (final) also ends the arrival on a ?day= page. */
  function accept(list, seen, final, key) {
    if (seen !== state.version) return false;
    var before = JSON.stringify([state.entries, state.traces]);
    take(list);
    L.pages.walk.noteDays(L.pages.model.sequence(drawn(), state.today));
    var same = state.status === 'ready' && state.drawnToday === state.today && state.loadedKey === key && state.orderSeen === L.pages.walk.version() &&
      JSON.stringify([state.entries, state.traces]) === before;
    state.status = 'ready';
    state.loadedKey = key;
    state.orderSeen = L.pages.walk.version();
    var moved = final && settleArrival();
    return !same || moved;
  }

  /** A read that failed because the device is offline: the rows stay, with the offline hint. */
  function showOffline() {
    state.offline = true;
    if (state.status !== 'ready') state.status = 'ready';
    settleArrival();
    render();
  }

  /** Loads what the view on screen reads and draws it. via says where the list comes from: 'plain' is the server alone (after a change, and the pending
   * poll: a read must not join an older one), 'cache' goes through AppKit.swr, and 'first' also paints the last cached rows at
   * once, so a visit starts with rows instead of a loading note. A failed quiet refresh, or a failure behind rows that are
   * already shown, keeps those rows on screen. A read that fails for lack of a connection says "offline" instead of failing.
   * The source is taken when the read starts; a view switch in between bumps the version, so that read is dropped and the next one is the new view's.
   */
  function load(quiet, via) {
    var seen = state.version;
    var source = sourceOf(state.view);
    var show = function (entries) { if (accept(entries, seen, false, source.key)) render(); };
    var fresh = function (entries) {
      var was = state.offline;
      state.offline = false;
      if (accept(entries, seen, true, source.key) || was) render();
    };
    var failed = function (error) {
      if (L.offline.isNetworkMiss(error, navigator.onLine)) { showOffline(); return; }
      if (quiet || state.status === 'ready') return;
      state.status = 'error';
      state.arrival = false;
      render();
    };
    var done = function () {
      watchPending();
      if (seen !== state.version) load(true, 'plain');
    };
    if (via === 'plain') return BujoNav.data.fresh(source.key, source.fetch).then(fresh, failed).then(done);
    var stale = function (entries) { if (via === 'first' && state.status !== 'ready' && !state.arrival) show(entries); };
    return BujoNav.data.load(source.key, source.fetch, { stale: stale, fresh: fresh, fail: failed }).then(done);
  }

  /** Shows another view (a place opened from the index, a nudge). The entries on screen belong to the view's own read, so a view whose read is not the one held starts loading. */
  function switchView(view) {
    if (view === state.view) return;
    state.view = view;
    state.turn = null;
    state.version += 1;
    if (state.loadedKey !== sourceOf(view).key) state.status = 'loading';
    render();
    if (state.status === 'loading') load(false, 'first');
  }

  /** The Today tab: the daily page of today, whichever view or day was on screen, so the ribbon and the sticky note are there. */
  function showToday() {
    var onToday = state.view === 'daily' && state.page === null;
    setPage(state.today);
    if (state.view !== 'daily') switchView('daily');
    else if (!onToday) render();
  }

  /** Reads the log again with the loading note, then the sticky note (the log's own read goes first). */
  function reload() {
    state.version += 1; // in-flight reads must not hide a just-applied or just-reloaded list
    state.status = 'loading';
    render();
    return load(false, 'plain').then(refreshSticky);
  }

  /** Reads the sticky note again: it follows the log's reads, so what is written or scanned drops off it. */
  function refreshSticky() {
    return L.sticky.main.refresh();
  }

  /** True while some entry still waits for its push to Nextcloud. */
  function anyPending() {
    return state.status === 'ready' && state.entries.some(function (entry) { return entry.sync === 'pending'; });
  }

  /** Reads the log again without the loading note, so a dot turns from pending to synced or error on its own. */
  function refreshQuietly() {
    pollTimer = null;
    if (!anyPending()) return;
    load(true, 'plain');
  }

  /** While an entry is pending, ask the app's own API again soon. With none pending the timer is left off. */
  function watchPending() {
    if (pollTimer !== null || !anyPending()) return;
    pollTimer = window.setTimeout(refreshQuietly, POLL_MS);
  }

  /** A link with ?view=month (and ?month=) or ?view=future: that view opens first. True when the link asked for one. */
  function arriveAtView() {
    var view = L.pages.address.readView();
    if (view !== 'month' && view !== 'future') return false;
    state.view = view;
    var month = L.horizon.model.readMonth(L.pages.address.readMonth(), state.today);
    state.month = month && month !== L.pages.model.monthOf(state.today) ? month : null;
    return true;
  }

  /** A link with ?day= (a valid day the log can load): the page opens on that day, and the first read reaches it. Anything else is today. */
  function arriveAtDay() {
    var day = L.pages.model.readDay(L.pages.address.read(), state.today);
    if (!day) return false;
    state.page = day === state.today ? null : day;
    state.arrival = state.page !== null;
    if (state.arrival && !L.pages.model.within(L.dates.windowAround(state.today), day)) state.focus = day;
    return state.arrival;
  }

  /** True for the open of the app on its plain address: no link, no scan or review, no other tab or pane asked for. */
  function wantsFocus(ctx) {
    return !!ctx.start && !ctx.scan && !ctx.review && !ctx.heft && !window.location.search;
  }

  /** One-time setup of the log, at its first show: the first rows (from the cache when there is one). The page turn is wired by the Journal host. */
  function boot() {
    booted = true;
    L.scan.pending.init(root);
    arriveAtView() || arriveAtDay();
    render();
    load(false, 'first').then(refreshSticky);
  }

  /** The Journal shows the log pane: boots it once, else puts the address in step, asks the nudges and reads the rows again quietly.
   * ctx.start (the first show of the document, js/nav/router.js) on a plain address asks for the capture input to be focused. */
  function show(ctx) {
    if (!booted) {
      if (wantsFocus(ctx || {})) L.focus.want(root);
      boot();
      remindFuture();
      return;
    }
    syncAddress();
    remindFuture();
    load(true, 'cache').then(refreshSticky);
  }

  /** The device lost its connection: say so above the days (the rows stay). */
  function onOffline() {
    state.offline = true;
    if (booted && state.status === 'ready') render();
  }

  /** The device is back: read the log again quietly, which also takes the offline hint away. */
  function onOnline() {
    if (booted) load(true, 'plain');
  }

  /** Follows the connection of the device from script load, so the offline hint is right when the log first draws. */
  function watchConnection() {
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    state.offline = navigator.onLine === false;
  }

  watchConnection();
  L.main = {
    show: show, arm: arm, scan: scanFor, review: reviewScan, openPlace: openPlace, switchView: switchView, showToday: showToday,
    canFlip: canFlip, currentPage: currentPage, openPage: openPage
  };
})();
