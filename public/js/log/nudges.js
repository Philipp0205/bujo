/*
 * The log nudges: the log asks for them at two moments (the log opened, a scan applied). On open the future-log reminder may show;
 * after an apply the missing-page banner names the pages left unscanned. A throwing nudge is reported to the console and never
 * stops the log. No DOM of its own. Needs log/remind/future.js and log/gap/banner.js.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};

  /** Runs one nudge; one that throws is reported and skipped. */
  function run(name, nudge) {
    try { nudge(); } catch (e) { console.error('Nudge ' + name + ' failed', e); }
  }

  /** The log opened: the future-log reminder shows once a month; its open button switches the log to the Future view. */
  function open(ctx) {
    run('future-reminder', function () {
      L.remind.future.maybeShow({ today: ctx.today, onOpenFuture: function () { ctx.openView('future'); } });
    });
  }

  /** A scan was applied: names the pages a freshly applied paper number left unscanned. */
  function applied(result) {
    run('missing-pages', function () { L.gap.banner.after(result.paperNumber); });
  }

  L.nudges = { open: open, applied: applied };
})();
