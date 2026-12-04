/*
 * Boots the log: loads the days, renders the page of the view on screen, and wires the sheets. Needs every other log file and core.js.
 * The state lives here and nowhere else. The log is read-only: the paper is where entries change, and a scan with its review is how the app
 * learns of it. The Scan tab (and ?scan=1) starts the scan flow from here, the scan indicator (scanq/) opens the review of a finished scan from
 * here (and ?review=), the Add tab opens the Inbox (the phone's own list of things to write down) from here. The log is a notebook with three
 * views (Future, Month, Daily, js/log/horizon).
 * Daily is a page per day (js/log/pages), turned by swipe, arrows, the date picker or a ?day= link; state.page is the day on screen,
 * or null to follow today. Month shows one month (state.month, null follows this month) and Future the next six months. Month and
 * Future read one span of days, Daily its window around today, so a switch reads again (state.loadedKey says which read is held).
 * The page registers with BujoNav.router, which shows it on a cold load of / and again whenever the Daily log tab is tapped
 * (the page stays in the document, hidden, while another tab is on screen). The last rows come from AppKit.swr at once.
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
    page: null, turn: null, arrival: false, view: 'daily', month: null, part: 'calendar', futurePage: 0, loadedKey: null
  };
  var booted = false;
  var POLL_MS = 800;
  var pollTimer = null;

  /** What a row can open: a note its sheet, an entry whose sync failed the retry sheet. rescan scans the page of a day again. */
  var actions = {
    openNote: function (entry) { openNote(entry); },
    openSync: function (entry) { L.sync.sheet.open({ entry: entry, onRetried: function () { load(true, 'plain'); } }); },
    rescan: function (date) { rescanDay(date); }
  };

  /** What a nudge may ask of the log: today's date and a switch to a view. */
  function nudgeContext() {
    return { today: function () { return state.today; }, openView: switchView };
  }

  /** The log nudges of the enabled plugins (the future-log reminder), asked for after the what's-new sheet (a timer lets that sheet finish closing). */
  function remindFuture() {
    window.setTimeout(function () { L.nudges.open(nudgeContext()); }, 0);
  }

  /** What the pages draw: the live entries and, after them, the traces that moves left (a day with only a trace is still a page). */
  function drawn() {
    return L.move.traces.withTraces(state.entries, state.traces);
  }

  /** The page on screen: its day and the days that are pages. While loading the day is the one asked for, since there are no entries to check it against. */
  function shownPage() {
    var days = L.pages.model.sequence(drawn(), state.today);
    var ready = state.status === 'ready';
    return { days: days, date: ready ? L.pages.model.settle(days, state.page, state.today) : state.page || state.today };
  }

  /** Shows a day (today is the page that follows today, so it is stored as null). */
  function setPage(date) {
    state.page = date === state.today ? null : date;
  }

  /** The month the Month view shows: the one picked, else this month. */
  function shownMonth() {
    return state.month || L.pages.model.monthOf(state.today);
  }

  /** The Add tab: the Inbox opens with its add field ready. */
  function addEntry() {
    openInbox(true);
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

  /** Scans the pages the summary named again: one page on its own day, several as a plain scan (each photo names its own day). */
  function rescanPages(places) {
    if (places.length === 1) rescanDay(places[0].date);
    else L.scan.flow.start({ day: places[0].date, view: 'daily', onApplied: applied, autoCapture: true });
  }

  /** Scans a saved note again: the camera opens in note mode and the review offers to update that note. */
  function rescanNote(values) {
    L.scan.flow.start({ day: values.date, replaceNote: { id: values.id, title: values.title, date: values.date }, onApplied: applied, autoCapture: true });
  }

  /** A scan request of the router: pages for a collection when it names one (the Add page of a collection page), the scan of a saved note again when it
   * names one (from the Notes tab), else a plain scan. */
  function scanFor(ctx) {
    if (ctx.addTo) L.scan.flow.start({ day: state.today, addTo: ctx.addTo, onApplied: applied, autoCapture: true });
    else if (ctx.replaceNote) rescanNote(ctx.replaceNote);
    else startScan();
  }

  /** Arriving with ?scan=1 (a shared link): drops the query so a refresh does not reopen the camera.
   * Returns true when the link asked for a scan. */
  function scanFromLink() {
    var params = new URLSearchParams(window.location.search);
    if (!params.has('scan')) return false;
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.hash);
    return true;
  }

  /** Arriving with ?review=<id> (from the scan indicator of a page that has no router): drops the query and returns the id of the scan to review, or ''. */
  function reviewFromLink() {
    var id = new URLSearchParams(window.location.search).get('review');
    if (!id) return '';
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.hash);
    return id;
  }

  /** Opens the review of a finished background scan (from the scan indicator). The queue hands the scan over once, so a second tap opens nothing. */
  function reviewScan(id) {
    BujoScanq.queue.init().then(function () {
      var job = BujoScanq.queue.beginReview(id);
      if (job) L.scan.flow.review(job, applied);
    });
  }

  function openNote(entry) {
    L.note.sheet.open({ mode: 'saved', values: L.note.model.fromEntry(entry), onSaved: reload, onRescan: rescanNote });
  }

  /** An entry list read from the server (the day window, or the span of Month and Future), with its traces apart. */
  function take(list) {
    var parts = L.move.traces.split(list);
    state.entries = parts.entries;
    state.traces = parts.traces;
  }

  /** After a scan is applied or a note saved: show where it landed. A saved note is not on any day, so the Notes tab opens. Month tasks and a calendar open the Month view on their month, a
   * future page the Future view, a day the Daily view even when it is outside the usual window. A month the views do not reach
   * opens the Daily view on its first day instead. When the scan moved open tasks onto a page, the summary follows. */
  function applied(result) {
    if (result.view === 'notes') { BujoNav.router.go('notes', result.collection ? { collection: result.collection } : undefined); return; }
    land(result);
    reload();
    L.nudges.applied(result, nudgeContext());
    if (result.moved && result.moved.length) summarize(result.moved);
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

  /** The cards of the view: a day, a month or the six months. */
  function viewBody(date) {
    var ctx = { entries: drawn(), today: state.today, actions: actions, month: shownMonth(), part: state.part, page: state.futurePage };
    var plugged = window.BujoPlugins.views.log().filter(function (item) { return item.view === state.view; })[0];
    if (plugged) return plugged.body(ctx);
    return L.view.dayPage(date, ctx.entries, actions, state.today);
  }

  /** The nodes above the page: the italic title header (with the Inbox button), and under it the "scan ready" row when a scan waits for review. */
  function topNodes() {
    return [L.view.header(L.paper.count.get(), openInbox, L.copy.horizon.titles[state.view]), L.scan.pending.current()].filter(Boolean);
  }

  /** True when a page may turn: only once the days are loaded. */
  function canTurn() {
    return state.status === 'ready';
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

  /** The arrow, edge tap or swipe: turns to the page before or after the one on screen. A month has two (calendar, tasks), Future has two. The ends have none. */
  function turnBy(direction) {
    var step = direction === 'next' ? 1 : -1;
    if (state.view === 'future') {
      var future = L.horizon.model.futureStep(state.futurePage, step);
      if (future) turnToFuturePage(future.page, direction);
      return;
    }
    if (state.view === 'month') {
      var page = L.horizon.model.monthStep({ month: shownMonth(), part: state.part }, step, state.today);
      if (page) turnToMonthPage(page, direction);
      return;
    }
    var shown = shownPage();
    var target = L.pages.model.neighbours(shown.days, shown.date)[direction];
    if (target) turnTo(target, direction);
  }

  /** The Today jump: back to the page of today, or to the calendar page of this month. */
  function turnHome() {
    if (state.view !== 'month') { turnTo(state.today); return; }
    var here = L.pages.model.monthOf(state.today);
    var later = shownMonth() + state.part > here + 'calendar';
    turnToMonthPage({ month: here, part: 'calendar' }, later ? 'prev' : 'next');
  }

  /** A day picked in the calendar: a page of the loaded days turns at once, a day beyond them is read first (the window stretches to it). */
  function turnToPicked(date) {
    if (L.pages.model.within(L.dates.windowWith(state.today, state.focus), date)) { turnTo(date); return; }
    if (!canTurn()) return;
    state.turn = date > shownPage().date ? 'next' : 'prev';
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

  var nav = { turn: turnBy, pick: openPicker, home: turnHome };

  /** The view switcher row. */
  function switcher() {
    return L.horizon.switcher.build({ view: state.view, onPick: switchView });
  }

  /** The page of the notebook on screen: a day, a month or the six months, with the leaf that slides in after a turn. */
  function pageNode(turn) {
    if (state.view !== 'daily') return horizonNode(turn);
    var shown = shownPage();
    var ready = state.status === 'ready';
    return L.pages.view.page({
      date: shown.date, ready: ready, isToday: shown.date === state.today, number: ready ? L.pages.model.numberOf(shown.days, shown.date) : 0,
      notebookNumber: ready ? L.pages.number.forDay(shown.date) : 0,
      around: ready ? L.pages.model.neighbours(shown.days, shown.date) : { prev: null, next: null },
      turn: turn, body: body(shown.date), nav: nav, view: 'daily', switcher: switcher()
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
      ready: state.status === 'ready', turn: turn, body: body(null), nav: nav, view: state.view, switcher: switcher(),
      around: around, number: 0
    };
    var month = shownMonth();
    var head = state.view === 'month'
      ? L.horizon.screen.monthHead({
        month: month, atHome: month === L.pages.model.monthOf(state.today) && state.part === 'calendar', around: around, nav: nav
      })
      : L.horizon.screen.futureHead({ around: around, nav: nav });
    return L.pages.view.shell(ctx, horizonKey(), head);
  }

  /** Opens the Inbox. The log is read again after a change, so a row's mark goes with the entry. The Add tab opens it with the add field ready. */
  function openInbox(focusAdd) {
    L.inbox.sheet.open({
      today: state.today, focusAdd: focusAdd === true, onCount: L.paper.count.set, onChanged: function () { load(true, 'plain'); }
    });
  }

  /** Reads the number of entries not on paper again, after the log changed. */
  function recount() {
    L.paper.count.refresh(state.today);
  }

  /** Puts the address in step with the view on screen. Not while the page of a link is still being found. */
  function syncAddress() {
    if (state.status !== 'ready' || state.arrival) return;
    L.pages.address.sync({ view: state.view, month: shownMonth(), date: shownPage().date, today: state.today });
  }

  /** Draws the whole page from the state, then inks its cards. The page is small, so nothing is patched in place. A redraw keeps the scroll of the sheet, a turn starts at the top. */
  function render() {
    var seen = L.pages.scroll.capture(root);
    var turn = state.turn;
    state.turn = null;
    state.drawnToday = state.today;
    root.replaceChildren.apply(root, topNodes().concat([pageNode(turn)]));
    L.pages.scroll.restore(root, seen, !!turn);
    L.ink.decorate.list(root);
    syncAddress();
  }

  /** Reads the window around today, stretched to the day of the last applied scan or picked day. */
  function fetchWindow() {
    state.today = L.dates.todayIso();
    var range = L.dates.windowWith(state.today, state.focus);
    var numbers = L.pages.number.load();
    return L.api.listWithTraces(range.from, range.to).then(function (list) { return numbers.then(function () { return list; }); });
  }

  /** Reads the span of Month and Future: the first of this month through the end of the sixth month. */
  function fetchSpan() {
    state.today = L.dates.todayIso();
    var range = L.horizon.model.span(state.today);
    return L.api.listWithTraces(range.from, range.to);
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
    var same = state.status === 'ready' && state.drawnToday === state.today && state.loadedKey === key && JSON.stringify([state.entries, state.traces]) === before;
    state.status = 'ready';
    state.loadedKey = key;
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

  /** The switcher: shows another view. The entries on screen belong to the view's own read, so a view whose read is not the one held starts loading. */
  function switchView(view) {
    if (view === state.view) return;
    state.view = view;
    state.turn = null;
    state.version += 1;
    if (state.loadedKey !== sourceOf(view).key) state.status = 'loading';
    render();
    if (state.status === 'loading') load(false, 'first').then(recount);
  }

  /** Reads the log again with the loading note. */
  function reload() {
    state.version += 1; // in-flight reads must not hide a just-applied or just-reloaded list
    state.status = 'loading';
    render();
    return load(false, 'plain').then(recount);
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

  /** One-time setup of the page: the install banner, the first rows (from the cache when there is one), what's new. */
  function boot(ctx) {
    booted = true;
    AppKit.installPrompt.init({ appName: 'bujo', iconUrl: '/icons/icon-192.png' });
    L.pages.turn.init({ root: root, active: canTurn, onTurn: turnBy });
    L.paper.count.init(root);
    L.scan.pending.init(root);
    var linked = ctx.open ? (land(ctx.open), true) : (arriveAtView() || arriveAtDay());
    render();
    load(false, 'first').then(recount);
    // The camera of a scan and the Inbox are not covered by the what's-new sheet: that waits for the next visit.
    var reviewId = ctx.review || reviewFromLink();
    if (ctx.scan || scanFromLink()) scanFor(ctx);
    else if (reviewId) reviewScan(reviewId);
    else if (ctx.add) addEntry();
    else if (!linked) BujoWhatsNew.boot.showUnseen(remindFuture);
  }

  /** The router shows the log (the first time, or again from another tab): boots once, then reads the rows again quietly.
   * ctx.open (from the notebook index) shows that place: a day, a month or the future log. */
  function show(ctx) {
    if (!booted) return boot(ctx);
    if (ctx.open) { applied(ctx.open); return; }
    syncAddress();
    if (ctx.scan) scanFor(ctx);
    else if (ctx.review) reviewScan(ctx.review);
    else if (ctx.add) addEntry();
    else remindFuture();
    load(true, 'cache').then(recount);
  }

  /** Reads the rows into the cache while another tab is on screen, so the first switch here can paint them at once. */
  function warm() {
    BujoNav.data.warm(BujoNav.data.KEYS.log, fetchWindow);
  }

  /** The device lost its connection: say so above the days (the rows stay). */
  function onOffline() {
    state.offline = true;
    if (booted && state.status === 'ready') render();
  }

  /** The device is back: read the log again quietly, which also takes the offline hint away. */
  function onOnline() {
    if (booted) load(true, 'plain').then(recount);
  }

  /** Follows the connection of the device from script load, so the offline hint is right when the log first draws. */
  function watchConnection() {
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    state.offline = navigator.onLine === false;
  }

  watchConnection();
  BujoNav.router.start('log', { show: show, scan: startScan, review: reviewScan, add: addEntry, warm: warm });
})();
