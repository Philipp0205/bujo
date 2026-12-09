/*
 * The flow of a migration review: the pages of a finished migrate scan (yesterday's page with the > marks, today's page, other pages) come in
 * read or failed. A failed page waits on the status sheet (scan/status.js, with the page steps of scan/steps.js) for Retry or Skip; once every page
 * is read or skipped, yesterday's and today's pages are read as daily pages of their days, the server pairs the > lines (migrate/check) and the one
 * migrate review opens (scan/migrate-view.js). Apply sends the whole set at once (migrate/apply), keeps the photos like a normal scan and lands once.
 * A dismissed sheet ends the flow, which drops the stored photos (options.onFinished), as in scan/session.js.
 * Needs scan/migrate.js, scan/migrate-view.js, scan/status.js, scan/steps.js, scan/api.js, scan/model.js, scan/picker/model.js and scan/keep.js.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.scan = L.scan || {};

  /** Drops the sheet that is still animating out, so only one sheet is ever in the DOM. */
  function dropOldLayer() {
    var layer = document.querySelector('.ak-sheet-layer');
    if (layer) layer.remove();
  }

  /** Closes the sheet on screen at once, and forgets the token of its close. */
  function leave(run) {
    run.token = null;
    if (run.sheet) run.sheet.close();
    dropOldLayer();
  }

  /** Ends the flow once: closes what is open and tells the flow that the scan is reviewed, so its stored photos can go. */
  function finish(run) {
    if (run.ended) return;
    run.ended = true;
    run.token = null;
    if (run.sheet) run.sheet.close();
    run.context.onFinished();
  }

  /** The close handler of the sheet about to open. A close that no step of the flow made is a dismissal, which ends it (the check waits a tick so an apply can finish first). */
  function watch(run) {
    var token = {};
    run.token = token;
    return function () {
      Promise.resolve().then(function () { if (run.token === token) finish(run); });
    };
  }

  /** True for a page that was read and is part of the migration. */
  function isRead(page) {
    return page.status === 'pending';
  }

  /** Opens the sheet of a page that is not read: its message, Retry (reads it again) and the page steps (not for the failed first pairing, which is no page). `again` puts a skipped page back. */
  function openStatus(run, page, handlers) {
    var index = run.pages.indexOf(page);
    var steps = index < 0 ? null : L.scan.steps.row(run.pages, index, {
      go: function (at) { showPage(run, run.pages[at]); },
      skip: function () { skip(run, page); }
    });
    leave(run);
    run.sheet = L.scan.status.open(page, steps, { retry: handlers.retry, again: handlers.again, closed: watch(run) });
  }

  /** Shows the sheet of one page that is not read. */
  function showPage(run, page) {
    openStatus(run, page, {
      retry: function () { return retry(run, page); },
      again: function () { page.status = 'pending'; show(run); }
    });
  }

  /** Skips a page. Yesterday's page and the last page to move items to cannot be skipped: the migration needs them, and the page says so. */
  function skip(run, page) {
    var copy = L.copy.scan.migrate;
    var others = run.pages.filter(function (other) { return other !== page && other.role !== 'yesterday' && other.status !== 'skipped'; });
    if (page.role === 'yesterday' || others.length === 0) {
      page.error = page.role === 'yesterday' ? copy.noSource : copy.noDestination;
      showPage(run, page);
      return;
    }
    page.status = 'skipped';
    show(run);
  }

  /** Reads the photo of a failed page again. A fresh page replaces it in place, and the flow looks at the pages again. */
  function retry(run, page) {
    return run.context.read(page.file).then(function (fresh) {
      if (run.ended) return;
      Object.assign(page, fresh);
      show(run);
    });
  }

  /** Makes yesterday's page and today's page daily pages of their days: the person said which day each one is. Other pages keep what they were read as. */
  function dailyPage(run, page) {
    var date = page.role === 'yesterday' ? run.context.yesterday : run.context.today;
    var daily = page.state.kind === 'daily' ? Promise.resolve() : L.scan.api.setKind(page.draft.id, 'daily').then(function (draft) { L.scan.model.replaceDraft(page.state, draft); });
    return daily.then(function () { L.scan.model.setDate(page.state, date); });
  }

  /** Reads the pages as the migration needs them and asks the server for the first pairing. Resolves with the migrate state. */
  function prepare(run) {
    var live = run.pages.filter(isRead);
    live.forEach(function (page) { page.draftId = page.draft.id; });
    return Promise.all(live.filter(function (page) { return page.role !== 'other'; }).map(function (page) { return dailyPage(run, page); })).then(function () {
      var bare = L.scan.migrate.create({ migrations: [], spots: [] }, live);
      return checkSet(bare).then(function (answer) {
        var state = L.scan.migrate.create(answer, live);
        L.scan.migrate.merge(state, answer, L.scan.migrate.askedOf(state));
        return state;
      });
    });
  }

  /** Asks the server to pair the set. A page with no place is left out of the request, and with no page placed at all nothing can be paired. */
  function checkSet(state) {
    var body = L.scan.migrate.requestBody(state, false);
    return body.destinations.length ? L.scan.api.migrateCheck(body) : Promise.resolve(L.scan.migrate.nothingPaired(state));
  }

  /** Reads an other page again for the place the person picked: a log kind needs the draft read as that kind (a collection or no place keeps its lines as read). */
  function placePage(page, place) {
    var kind = L.scan.migrate.logKindOf(place);
    var read = !kind || page.state.kind === kind ? Promise.resolve() : L.scan.api.setKind(page.draft.id, kind).then(function (draft) { L.scan.model.replaceDraft(page.state, draft); });
    return read.then(function () {
      L.scan.migrate.setPlace(page, place);
      // A future page files its lines that name no month on the current month, as the type picker does.
      if (place.kind === 'future') L.scan.picker.model.setTarget(page.state, L.pages.model.monthOf(L.dates.todayIso()));
    });
  }

  /** Keeps the photo of every log page that was applied, for the paper page its apply wrote (it never blocks or fails the apply). A collection page keeps none. */
  function keepPhotos(state, answer) {
    answer.pages.forEach(function (result) {
      var page = state.pages.filter(function (candidate) { return candidate.draftId === result.draftId; })[0];
      if (page && !L.scan.migrate.onCollection(page)) L.scan.keep.upload(page.shrunk, page.state, result);
    });
  }

  /** The handlers of the migrate review: ask the server again, apply the set, read a page for a new place and land once. */
  function handlersOf(run) {
    return {
      check: checkSet,
      place: placePage,
      apply: function (state) {
        return L.scan.api.migrateApply(L.scan.migrate.requestBody(state, true)).then(function (answer) {
          keepPhotos(state, answer);
          return L.scan.migrate.landing(state, answer);
        });
      },
      done: function (place) {
        run.ended = true;
        run.token = null;
        run.context.onApplied(place);
        run.context.onFinished();
      },
      closed: watch(run)
    };
  }

  /** The sheet that waits for a failed first pairing: its message and Retry, which asks again. */
  function showCheckFailed(run, error) {
    var page = { status: 'failed', draft: null, error: error && error.message ? error.message : L.copy.scan.migrate.failed };
    openStatus(run, page, { retry: function () { return open(run); }, again: function () { show(run); } });
  }

  /** Opens the migrate review for the pages that were read. */
  function open(run) {
    return prepare(run).then(function (state) {
      if (run.ended) return;
      leave(run);
      run.sheet = L.scan.migrateView.open(state, handlersOf(run));
    }, function (error) {
      if (!run.ended) showCheckFailed(run, error);
    });
  }

  /** Looks at the pages: one that waits for Retry or Skip is shown, a migration with no page to read says so, else the review opens. */
  function show(run) {
    var gate = L.scan.migrate.gate(run.pages);
    if (gate === 'failed') showPage(run, run.pages.filter(function (page) { return page.status === 'failed'; })[0]);
    else if (gate === 'ready') open(run);
    else showPage(run, run.pages.filter(function (page) { return page.role === (gate === 'noSource' ? 'yesterday' : 'today'); })[0] || run.pages[0]);
  }

  /** Starts the flow. pages are the pages of the scan (flow.js gives each its role), context is { today, yesterday, read(file), onApplied(place), onFinished() }. */
  function start(pages, context) {
    show({ pages: pages, context: context, sheet: null, token: null, ended: false });
  }

  L.scan.migrateFlow = { open: start };
})();
