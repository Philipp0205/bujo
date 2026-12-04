/*
 * The read-only note sheet: a saved note is viewed here, never typed into. It shows the title, the rendered markdown and the photo,
 * and offers Copy, Scan again (a rescan goes through the scan review), Move to notebook and Delete as management actions.
 * Text changes only enter through a scan and its review (note/review.js).
 * Needs ak-dom.js, nav/overlays.js, copy.js, dates.js, api.js, note/render.js, note/photo.js, note/remove.js and note/notebook.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.note = L.note || {};

  var COPIED_MS = 2000;

  /** The head: grabber, the note's title, and under it its day (a collection page has no day of its own, so it says where it is saved). */
  function head(options) {
    var copy = L.copy.note;
    var values = options.values;
    var collectionPage = !!values.noteKind || !!values.collectionId;
    var sub = collectionPage ? copy.savedSub : L.dates.dayHeading(values.date);
    return h('div', { class: 'ak-sheet-head' },
      h('div', { class: 'ak-grabber' }),
      h('h2', { class: 'sheet-title', id: 'note-title', 'data-testid': 'note-title' }, values.title || copy.untitled),
      h('p', { class: 'sheet-sub', 'data-testid': 'note-sub' }, sub));
  }

  /** The markdown of the note, rendered by the safe renderer (it escapes text and keeps only safe link schemes). */
  function body(values) {
    var node = h('div', { class: 'note-preview', 'data-testid': 'note-preview' });
    node.innerHTML = L.note.render(values.body);
    return node;
  }

  /** The Copy button: copies the markdown and says "Copied" for a moment. */
  function copyButton(values) {
    var copy = L.copy.note;
    var button = h('button', { class: 'paper-link note-copy', type: 'button', 'data-action': 'copy-note', 'aria-live': 'polite' }, copy.copy);
    var timer = null;
    function say(text) {
      button.textContent = text;
      window.clearTimeout(timer);
      timer = window.setTimeout(function () { button.textContent = copy.copy; }, COPIED_MS);
    }
    button.addEventListener('click', function () {
      AppKit.copyText(values.body).then(function (ok) { say(ok ? copy.copied : copy.copyFailed); });
    });
    return button;
  }

  /** The stored photo of the note, or nothing. */
  function photoField(values) {
    return values.hasPhoto ? L.note.photo.field(L.api.photoUrl(values.id)) : null;
  }

  /** The Scan again button: closes the sheet and starts the note camera for this note, through options.onRescan(values) or, off the log, the log's scan. */
  function rescanButton(options, close) {
    if (!options.onRescan && !(window.BujoNav && BujoNav.router)) return null;
    var rescan = options.onRescan || function (values) { BujoNav.router.scan({ replaceNote: values }); };
    return h('button', {
      class: 'paper-link note-rescan', type: 'button', 'data-action': 'rescan-note',
      onclick: function () { close(); rescan(options.values); }
    }, L.copy.note.scanAgain);
  }

  /** The Delete note link: asks first (note/remove.js), then removes the note on the server, closes the sheet and tells the host. */
  function deleteButton(options, close) {
    var values = options.values;
    var done = options.onDeleted || options.onSaved;
    function run() {
      return L.api.remove(values.id).then(function () {
        close();
        done(values);
      });
    }
    return h('button', {
      class: 'paper-link note-delete', type: 'button', 'data-action': 'delete-note', 'data-testid': 'note-delete',
      onclick: function () { L.note.remove.open({ title: values.title, discard: false, onConfirm: run }); }
    }, L.copy.note.delete);
  }

  /**
   * Opens the read-only sheet for a saved note. options.values come from the model (L.note.model.fromEntry).
   * options.onSaved(values) runs after a delete or a move (the host reads its list again); options.onDeleted and options.onMoved
   * (optional) replace it for those. options.onRescan(values) (optional) starts the note camera. options.onClosed() (optional) runs when the sheet closes.
   */
  function open(options) {
    var sheet = null;
    function close() { sheet.close(); }
    var column = h('div', { class: 'detail-form' },
      body(options.values), photoField(options.values), copyButton(options.values),
      rescanButton(options, close), L.note.notebook.saved(options, close), deleteButton(options, close));
    var node = h('div', { class: 'ak-sheet sheet-entry sheet-scan sheet-note', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'note-title', 'data-testid': 'note-sheet', 'data-mode': 'saved' },
      head(options),
      h('div', { class: 'ak-sheet-scroll' }, column),
      h('div', { class: 'ak-sheet-dock' }, h('button', { class: 'ak-btn ak-btn-accent', type: 'button', 'data-action': 'note-close', onclick: close }, L.copy.note.close)));
    sheet = BujoNav.overlays.showSheet(node, { onClose: options.onClosed });
    return sheet;
  }

  L.note.read = { open: open };
})();
