/*
 * Calls of the scan flow: read a photo (log review and note reading in one answer), check the lines against a day, apply the kept lines. Needs core.js.
 * Every function resolves with the parsed body and rejects with an Error that is safe to show.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.scan = L.scan || {};

  function post(path, body) {
    return Bujo.request('POST', path, body, { guarded: true });
  }

  function draftPath(id, step) {
    return '/api/log/scan/' + encodeURIComponent(id) + '/' + step;
  }

  /** The address a photo is sent to. day is the day open in the log: the date to use when the page names none. view ('daily', 'future' or 'month') is the open log view, a hint for the page kind.
   * pinned says the day was named on purpose (a rescan of a day), so a page with no date is never taken as the continuation of an earlier day.
   * picked says the person chose the day on the scan screen, so it beats a date read from the page header. */
  function scanPath(day, view, pinned, picked) {
    return '/api/log/scan?date=' + encodeURIComponent(day) + (view ? '&view=' + encodeURIComponent(view) : '') + (pinned ? '&pinned=1' : '') + (picked ? '&picked=1' : '');
  }

  /** Sends the photo (see scanPath for the arguments).
   * Resolves with { draft, note, match }: the log review, the free-note suggestion { title, date, dateFromPage, body } read from the same text,
   * and the saved note the page most likely is (or null). */
  function scan(file, day, view, pinned, picked) {
    return Bujo.upload(scanPath(day, view, pinned, picked), file, { guarded: true }).then(answerOf);
  }

  /** The answer of a photo as the flow uses it, from the body the server sent. index is { lines: [{ topic, pages }] } for a page titled Index or Inhalt, else null. */
  function answerOf(body) {
    return { draft: body.draft, note: body.note, match: body.match || null, index: body.index || null };
  }

  /** Reads the draft again as another page kind. Resolves with the new review. Writes nothing. */
  function setKind(id, kind) {
    return post(draftPath(id, 'kind'), { kind: kind }).then(function (body) {
      return body.draft;
    });
  }

  /** Asks which lines are new, edited (with before and after) or unchanged on a day. Writes nothing. */
  function check(id, body) {
    return post(draftPath(id, 'check'), body);
  }

  /** Writes the kept lines and records the unchanged ones. Resolves with { kind, date, month, results }. */
  function apply(id, body) {
    return post(draftPath(id, 'apply'), body);
  }

  /** Pairs the > lines of yesterday's page with lines of the pages its tasks went to. body is { source, destinations, pairs } (see scan/migrate.js requestBody).
   * Resolves with { migrations, spots, pages }. Writes nothing. */
  function migrateCheck(body) {
    return post('/api/log/scan/migrate/check', body);
  }

  /** Applies a migration: the destination pages first, yesterday's page last. Resolves with { migrations, pages: [{ draftId, kind, date, month, page, results }] }. */
  function migrateApply(body) {
    return post('/api/log/scan/migrate/apply', body);
  }

  L.scan.api = { scanPath: scanPath, scan: scan, answerOf: answerOf, setKind: setKind, check: check, apply: apply, migrateCheck: migrateCheck, migrateApply: migrateApply };
})();
