/*
 * The sync sheet: opened from a row whose push to Nextcloud failed. It says why and offers Retry sync, the only thing a row of the log can
 * do (entries change on paper, not here). Needs ak-dom.js, ak-sheet.js, nav/overlays.js, copy.js, glyph.js and api.js.
 * options: entry (the failed entry), onRetried(entry) after the server queued the push again.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.sync = L.sync || {};

  /** Opens the sheet of one failed entry: its title, the reason, and the Retry sync button. Returns the kit's handle, or null when another sheet is open. */
  function open(options) {
    var entry = options.entry;
    var copy = L.copy.syncSheet;
    var slot = h('div', { class: 'sheet-slot', 'aria-live': 'polite' });
    var sheet = null;
    var retry = h('button', { class: 'ak-btn ak-btn-accent', type: 'button', 'data-action': 'retry-sync', onclick: function () {
      Bujo.say(slot, '');
      L.api.retrySync(entry.id).then(function (updated) {
        sheet.close();
        options.onRetried(updated);
      }, function (error) {
        Bujo.say(slot, error && error.message ? error.message : copy.retryFailed);
      });
    } }, copy.retry);
    var node = h('div', { class: 'ak-sheet sheet-entry', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sync-title', 'data-testid': 'sync-sheet' },
      h('div', { class: 'ak-sheet-head' },
        h('div', { class: 'ak-grabber' }),
        h('h2', { class: 'sheet-title', id: 'sync-title' }, copy.title),
        h('p', { class: 'sheet-sub' }, entry.title)),
      h('div', { class: 'ak-sheet-scroll' }, slot,
        h('div', { class: 'ak-field sync-failure' },
          h('div', { class: 'sync-line', 'data-testid': 'sync-line' }, L.glyph.syncMark(entry.sync), h('span', null, L.copy.sync[entry.sync])),
          h('p', { class: 'sync-reason', 'data-testid': 'sync-reason' }, entry.syncError || copy.reasonFallback))),
      h('div', { class: 'ak-sheet-dock' }, retry));
    sheet = BujoNav.overlays.showSheet(node);
    return sheet;
  }

  L.sync.sheet = { open: open };
})();
