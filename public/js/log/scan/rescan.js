/*
 * Rescan these pages: the scan of the pages the summary named after an apply, one page at a time. Each page opens the scan targeted at its
 * notebook page number (the camera names the page, the review starts on that number); once the scan of a page is reviewed, applied or not,
 * the next page is offered with a "Page 2 of 3" line. Closing the camera by hand stops the run. The pages come from scan/moved.js.
 * It builds no nodes: open(options) starts the scan flow (log/main.js adds where an apply lands). Needs scan/moved.js.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.scan = L.scan || {};

  var run = null;

  /** Forgets the pages still to go (the camera was closed by hand, or the pages are done). */
  function stop() {
    run = null;
  }

  /** The scan options of one page of a day: the day is named on purpose, so a photo files on it and matches its entries. */
  function pageOptions(date, target, more, tap) {
    return { day: date, view: 'daily', pinned: true, picked: true, autoCapture: tap, target: target, sequence: more, onStopped: stop };
  }

  /** Opens the scan of the page the run is at. Only the first one may open the phone camera at once: it runs inside the tap. */
  function step(open, tap) {
    var page = run.pages[run.at];
    var more = run.at + 1 < run.pages.length;
    var target = { number: page.number, at: run.at + 1, of: run.pages.length, skipped: run.at === 0 ? run.skipped : 0 };
    open(pageOptions(page.date, target, more, tap));
  }

  /** Starts the run for the places of the summary. Places with no page number are skipped (the camera says so); with none left to target, the
   * first place is scanned on its day alone. */
  function begin(places, open) {
    var plan = L.scan.moved.targets(places);
    if (!plan.pages.length) {
      stop();
      open(pageOptions(places[0].date, { number: null, at: 1, of: 1, skipped: plan.skipped }, false, true));
      return;
    }
    run = { pages: plan.pages, at: 0, skipped: plan.skipped };
    step(open, true);
  }

  /** The review of a scan of the run ended (applied or skipped): offers the next page, or finishes the run. params are the scan's stored params. */
  function reviewed(params, open) {
    if (!run || !params.sequence) return;
    run.at += 1;
    if (run.at < run.pages.length) step(open, false);
    else stop();
  }

  L.scan.rescan = { begin: begin, reviewed: reviewed };
})();
