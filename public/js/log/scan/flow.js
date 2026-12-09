/*
 * The scan flow: camera, then the photos go to the background queue (scanq/), one OCR read per page, then the review session, then apply (log page)
 * or save (note or collection) per page. The camera hands the photos over and closes at once, so the person can use the app while the page is read;
 * the queue keeps the photos on this device, reads them one scan at a time and keeps each answer until the review (see scanq/queue.js).
 * review() opens the review of a finished scan. The review starts on the guessed type and the person can switch it, so the same
 * read shows as log lines or as a note. A page that cannot be read stays in the batch as a failed page (scan/session.js lets the person retry it)
 * so it never costs the others; a lone photo that fails fails the whole scan in the indicator, with Retry.
 * Each page starts its own shrink of its photo (keep.begin) when its review opens: a note keeps the shrunk photo in its sheet, and after a log apply
 * the session uploads that page's photo for its own paper page (keep.js), so every page of a batch keeps its own photo. A Retry reads and shrinks anew.
 * It joins camera.js, session.js, keep.js and api.js. Needs every scan/ file (kinds.js for the starting type), note/ and photo/, and scanq/.
 * A migrate job (params.mode 'migrate': one role per photo, see scan/migrate-roles.js) is read the same way, one draft per page, but its review is
 * the one migrate review of scan/migrate-flow.js instead of the session of pages.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.scan = L.scan || {};

  function messageOf(error, fallback) {
    return error && error.message ? error.message : fallback;
  }

  /** The message of a failed read. The server being unable to read the page (502, 503: the reader is off, slow or failed) gets the friendly
   * sentence, never the server's own words; a problem with the photo itself keeps its message. */
  function scanMessage(error) {
    var unavailable = error && (error.status === 502 || error.status === 503);
    return unavailable ? L.copy.scan.errors.scanFailed : messageOf(error, L.copy.scan.errors.scanFailed);
  }

  /** The photo checks: a wrong type or size rejects with a message for the camera screen. */
  function checkedPhoto(file) {
    var problem = L.scan.model.photoProblem(file);
    if (problem) return Promise.reject(new Error(L.copy.scan.errors[problem]));
    return Promise.resolve(L.scan.model.uploadable(file));
  }

  /** The message of the first photo that cannot be sent, or '' when all can. */
  function photoMessage(files) {
    for (var i = 0; i < files.length; i++) {
      var problem = L.scan.model.photoProblem(files[i]);
      if (problem) return L.copy.scan.errors[problem];
    }
    return '';
  }

  /** The type a page starts on: the guess, except that a page the scan guessed as a note starts as a log page while no plugin offers a
   * collection kind (bujo.notes off), so nothing is lost: the page can still be applied to the log. A rescan of a saved note or a page
   * added to a note keeps note, since the person asked for that note. */
  function startType(guess) {
    var asked = guess.source === 'rescan' || guess.source === 'picked';
    return guess.type === 'note' && !asked && L.scan.kinds.types().indexOf('collection') < 0 ? 'log' : guess.type;
  }

  /** The page of one answer: the log draft and its review state, the note reading and its shrunk photo (and the shrink promise, for keeping a
   * log page), the file it came from, and the type the review starts on (a rescan of a saved note starts on note). */
  function pageOf(answer, photo, file, options, shrunk) {
    var guess = options.replaceNote ? { type: 'note', source: 'rescan' } : options.addTo ? { type: 'note', source: 'picked' } : answer.draft.guess;
    return {
      draft: answer.draft, note: answer.note, match: answer.match, photo: photo, shrunk: shrunk, file: file, guess: guess, type: startType(guess), noteKind: null,
      state: stateOf(answer.draft, options), sheet: null, status: 'pending', error: '', noteValues: null
    };
  }

  /** The review state of a draft. A targeted rescan (options.targetPage) fills the notebook page number with its page when the photo shows none. */
  function stateOf(draft, options) {
    var state = L.scan.model.fromDraft(draft);
    if (options.targetPage && state.paperText === '') L.scan.model.setPaperText(state, String(options.targetPage));
    return state;
  }

  /** A page that could not be read: it keeps its file and the message, and shows as a failed page in the review. */
  function failedPage(file, error) {
    return { draft: null, note: null, match: null, photo: null, shrunk: null, file: file, guess: null, type: 'log', noteKind: null, state: null, sheet: null, status: 'failed', error: error.message, noteValues: null };
  }

  /** What is wrong with an answer that has nothing to review (no lines and no text), as a message; '' when it is fine.
   * A one-line page has its line as the note title and an empty body, so titled lines alone are enough to review. */
  function answerProblem(answer) {
    var titled = answer.draft.items.some(function (item) { return item.title.trim() !== ''; });
    if (titled || answer.note.body.trim()) return '';
    return L.copy.scan.note.noText;
  }

  /** Reads one photo once, for the Try again of a failed page. Resolves with a page that holds both readings (log lines and note), or rejects with a message.
   * The photo is shrunk meanwhile (keep.begin); if that fails the page is saved without a photo. */
  function readPage(file, day, options, picked) {
    return checkedPhoto(file).then(function (photo) {
      var shrunk = L.scan.keep.begin(file);
      return L.scan.api.scan(photo, day, options.view, options.pinned, picked).then(function (answer) {
        var problem = answerProblem(answer);
        if (problem) throw new Error(problem);
        return shrunk.then(function (kept) { return pageOf(answer, kept, file, options, shrunk); });
      }, function (error) {
        throw new Error(scanMessage(error));
      });
    });
  }

  /** The page of one photo of a finished scan: its stored answer as a page to review, or a failed page when the answer is an error or has nothing in it. */
  function pageOfResult(file, result, options) {
    if (result.error) return Promise.resolve(failedPage(file, new Error(scanMessage(result.error))));
    var answer = L.scan.api.answerOf(result.body);
    var problem = answerProblem(answer);
    if (problem) return Promise.resolve(failedPage(file, new Error(problem)));
    var shrunk = L.scan.keep.begin(file);
    return shrunk.then(function (kept) { return pageOf(answer, kept, file, options, shrunk); });
  }

  /** What the review of a stored scan runs with: the options the scan was started with, where the lines land, and what to do once the review ends.
   * onEnded (optional) runs after the review of the scan is over, whether it was applied or not (the next page of a targeted rescan opens from it). */
  function reviewOptions(job, onApplied, onEnded) {
    var params = job.params;
    return {
      day: params.day, view: params.view, pinned: params.pinned, picked: params.picked, replaceNote: params.replaceNote, addTo: params.addTo, targetPage: params.targetPage,
      onApplied: onApplied,
      onFinished: function () {
        BujoScanq.queue.finishReview(job.id);
        if (onEnded) onEnded(job.params);
      }
    };
  }

  /**
   * Opens the review of a finished scan of the queue (a job that beginReview gave out). onApplied({ view, date, month }) runs once after the review
   * is done and says where the lines landed. The stored photos and answers go when the review ends. A lone page that has nothing to review fails the
   * scan instead (the indicator shows it with Retry), since a review of nothing helps no one. onEnded(params) (optional) runs when the review ends.
   */
  function review(job, onApplied, onEnded) {
    var options = reviewOptions(job, onApplied, onEnded);
    var read = function (file) { return readPage(file, job.params.day, options, job.params.picked); };
    return Promise.all(job.files.map(function (file, index) { return pageOfResult(file, job.results[index], options); })).then(function (pages) {
      if (job.params.mode === 'migrate') {
        pages.forEach(function (page, index) { page.role = job.params.roles[index]; });
        L.scan.migrateFlow.open(pages, { today: job.params.day, yesterday: job.params.yesterday, read: read, onApplied: onApplied, onFinished: options.onFinished });
        return;
      }
      if (pages.length === 1 && pages[0].status === 'failed') {
        BujoScanq.queue.fail(job.id, { status: 422, message: pages[0].error });
        return;
      }
      L.scan.session.open(pages, options, read);
    });
  }

  /** Puts the photos in the background queue. Resolves with { ok: true } or { ok: false, reason } ('jobs', 'bytes' or 'storage').
   * pickedDay is the day the person picked on the camera screen (it beats the date on the page), else null.
   * migrate ({ roles, yesterday }) makes the job a migration: one role per photo, and the day of yesterday's page. */
  function enqueue(files, pickedDay, options, migrate) {
    var day = pickedDay || options.day;
    var picked = !!pickedDay || !!options.picked;
    return BujoScanq.queue.add({
      kind: 'log',
      path: L.scan.api.scanPath(day, options.view, options.pinned, picked),
      files: files.map(L.scan.model.uploadable),
      params: {
        day: day, view: options.view || null, pinned: !!options.pinned, picked: picked, replaceNote: options.replaceNote || null, addTo: options.addTo || null,
        targetPage: options.target ? options.target.number : null, sequence: !!options.sequence,
        mode: migrate ? 'migrate' : 'pages', roles: migrate ? migrate.roles : null, yesterday: migrate ? migrate.yesterday : null
      }
    });
  }

  /**
   * Opens the camera screen. options.day is the day to use when a page names none, options.view the open log view ('daily', 'future'
   * or 'month', a hint for the page kind), options.onApplied({ view, date, month }) runs once after the scan is reviewed and says where the lines landed.
   * options.pinned (a rescan of a day) keeps a page with no date on options.day, never on an earlier day it might continue.
   * options.picked (a rescan of a day) files on options.day even when the page shows another date.
   * options.autoCapture opens the phone camera at once, so the tab needs no second tap. options.replaceNote ({ id, title, date }) is a saved
   * note being scanned again: the review opens on the note type and has that note chosen as the one to update. options.addTo ({ id, name }) is a
   * collection the pages are added to: the review opens on the Collection type with that collection chosen, and the camera keeps its tray.
   * The photos go to the queue and the camera closes; the review opens later from the indicator (review above), with these options kept in the job.
   * options.target ({ number, at, of, skipped }) is a targeted rescan of a notebook page: the camera names it and the review's page number starts on it.
   * options.sequence marks a scan with more pages to rescan after it (its review ends with onEnded, see review), options.onStopped() runs when the camera is closed by hand.
   */
  function start(options) {
    var camera = null;
    var working = false;

    function onPhotos(files, pickedDay, migrate) {
      if (working) return;
      if (L.scan.batch.exceeds(files.length)) {
        camera.error(L.copy.scan.errors.tooMany(L.scan.batch.MAX_PAGES));
        return;
      }
      var message = photoMessage(files);
      if (message) {
        camera.error(message);
        return;
      }
      working = true;
      camera.error('');
      enqueue(files, pickedDay, options, migrate).then(function (outcome) {
        if (outcome.ok) {
          camera.close();
          return;
        }
        camera.error(BujoScanq.copy.refused[outcome.reason]);
        working = false;
      });
    }

    camera = L.scan.camera.open({
      day: options.day, onPhotos: onPhotos, autoCapture: !!options.autoCapture, target: options.target || null,
      onClose: function () {
        camera.close();
        if (options.onStopped) options.onStopped();
      },
      single: !!(options.pinned || options.replaceNote),
      modes: !(options.pinned || options.replaceNote || options.addTo || options.target)
    });
  }

  L.scan.flow = { start: start, review: review };
})();
