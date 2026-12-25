/*
 * Handwritten index copy: every string the person reads on the index lines, the Index | Pages switch and the review of a scanned index page.
 * Plain JS, no build step.
 */
(function () {
  'use strict';

  var I = window.BujoIndex = window.BujoIndex || {};

  I.writtenCopy = {
    empty: 'Your index is empty. Scan your index page or add a line.',
    addLine: '+ Add line',
    scan: 'Scan index page',
    topic: 'Topic',
    pages: 'Pages',
    save: 'Save',
    cancel: 'Cancel',
    remove: 'Delete',
    edit: 'Edit',
    editLabel: function (topic) { return 'Edit ' + topic; },
    openLabel: function (topic, pages) { return 'Open ' + topic + (pages ? ', pages ' + pages : ''); },
    notScanned: function (pages) { return (pages.indexOf('-') >= 0 || pages.indexOf(',') >= 0 ? 'Those pages are' : 'This page is') + ' not scanned yet.'; },
    saveFailed: 'Could not save the line. Try again.',
    views: { label: 'Index views', index: 'Index', pages: 'Pages' },
    review: {
      title: 'Index page',
      sub: 'Goes to the Index',
      lines: 'Lines of the index',
      add: function (count) { return count === 1 ? 'Add 1 line to the Index' : 'Add ' + count + ' lines to the Index'; },
      none: 'Nothing to add',
      removeLine: function (topic) { return 'Leave out ' + topic; },
      failed: 'Could not add the lines. Try again.'
    }
  };
})();
