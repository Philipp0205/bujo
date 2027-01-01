/*
 * Export copy: every string the person reads on the settings entry. Plain JS, no build step.
 */
(function () {
  'use strict';

  var E = window.BujoExport = window.BujoExport || {};

  E.copy = {
    title: 'Export',
    hint: 'Download your journal as a ZIP file, to import into Obsidian.',
    button: 'Download export',
    working: 'Preparing export\u2026',
    done: 'Export downloaded.',
    offline: 'Could not send your waiting lines to the server, so nothing was downloaded. Check your connection and try again.',
    failed: 'Could not make the export. Try again.',
    tooMany: 'Too many migration plans to export at once. Write some down on paper first, then try again.'
  };
})();
