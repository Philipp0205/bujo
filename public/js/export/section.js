/*
 * The export entry on the settings page and what its button does: send the lines waiting on this phone to the server (the Inbox queue),
 * fetch the ZIP from /api/export with the local migration plans, and save it. When the lines cannot be sent nothing is downloaded, so an
 * export is never partial. Needs core.js, log/dates.js, log/api.js, inbox/queue.js, inbox/outbox.js, open/store.js, export/copy.js and export/model.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var E = window.BujoExport = window.BujoExport || {};

  /** Fails with the offline message unless the server now holds every waiting line. */
  function flushLines() {
    var outbox = window.BujoLog.inbox.outbox;
    return outbox.flush().then(function () {
      if (outbox.items().length) throw new Error(E.copy.offline);
    }, function () { throw new Error(E.copy.offline); });
  }

  /** The request path with the migration plans of this phone. Fails when there are too many to send. */
  function requestPath() {
    var today = window.BujoLog.dates.todayIso();
    var json = E.model.encode(E.model.rows(window.BujoOpen.store.load(), today));
    if (json === null) throw new Error(E.copy.tooMany);
    return E.model.path(json);
  }

  /** The file name the server chose, read from Content-Disposition. */
  function fileName(response) {
    var match = /filename="([^"]+)"/.exec(response.headers.get('content-disposition') || '');
    return match ? match[1] : 'bujo-export.zip';
  }

  /** Hands the ZIP to the browser as a download. */
  function save(blob, name) {
    var url = URL.createObjectURL(blob);
    var link = h('a', { href: url, download: name });
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
  }

  /** Fetches the export and saves it. A 401 sends the person to sign in. */
  function fetchZip(path) {
    return fetch(path, { credentials: 'same-origin' }).then(function (response) {
      if (response.status === 401) { window.location.replace('/signin'); throw new Error('Signed out.'); }
      if (!response.ok) throw new Error(E.copy.failed);
      return response.blob().then(function (blob) { save(blob, fileName(response)); });
    }, function () { throw new Error(E.copy.offline); });
  }

  /** The whole export: lines first, then the download. */
  function run() {
    return flushLines().then(function () { return fetchZip(requestPath()); });
  }

  /** The settings section: a title, one line of hint and the download button, with a slot for the result. */
  function section() {
    var copy = E.copy;
    var slot = h('div', { class: 'bj-slot', 'data-testid': 'export-status' });
    var button = h('button', { type: 'button', class: 'ak-btn ak-btn-secondary', 'data-action': 'download-export', onclick: function () {
      button.disabled = true;
      button.textContent = copy.working;
      Bujo.say(slot, '');
      run().then(function () { Bujo.say(slot, copy.done, 'ok'); }, function (error) { Bujo.say(slot, error.message); })
        .then(function () { button.disabled = false; button.textContent = copy.button; });
    } }, copy.button);
    return h('section', { class: 'bj-section', 'data-section': 'export' },
      h('h2', { class: 'bj-group-title' }, copy.title),
      h('div', { class: 'bj-card', 'data-card': 'export' },
        h('div', { class: 'bj-form' }, h('p', { class: 'bj-note' }, copy.hint), slot, button)));
  }

  E.section = { section: section };
})();
