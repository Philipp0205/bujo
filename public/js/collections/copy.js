/*
 * Collection copy: every string the person reads about collections (named pages), in one place. Plain JS, no build step.
 * Used by the Notes index, the collection page, the collection chooser and the type picker.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.collections = L.collections || {};

  L.collections.copy = {
    indexHeading: 'Collections',
    newNote: 'New note',
    newCollection: 'New collection',
    openLabel: 'Open collection',
    count: function (n) { return n === 1 ? '1 entry' : n + ' entries'; },

    back: 'Notes',
    backLabel: 'Back to the notes',
    addPlaceholder: 'Add an entry',
    addSave: 'Add',
    empty: 'Nothing on this page yet. Add an entry, or file a task from the log.',
    loading: 'Turning the page\u2026',
    loadFailed: 'Could not load this collection. Try again.',
    retry: 'Try again',
    addFailed: 'Could not add the entry. Try again.',

    pickerLabel: 'Collection',
    hintFile: 'file on a page',
    hintMove: 'change or leave',

    chooserTitle: 'File on a collection',
    chooserEmpty: 'No collections yet. Name the first one below.',
    chooserLoadFailed: 'Could not load your collections.',
    backToLog: 'Back to the daily log',
    nameTitle: 'New collection',
    namePlaceholder: 'Name a new collection',
    nameLabel: 'Collection name',
    nameCreate: 'Create',
    nameRequired: 'Give the collection a name.',
    nameFailed: 'Could not create the collection. Try again.',

    rename: 'Rename',
    renameTitle: 'Rename collection',
    renameSave: 'Save',
    nameTaken: 'Another collection already has that name.',
    renameFailed: 'Could not rename the collection. Try again.',
    delete: 'Delete page',
    deleteTitle: function (name) { return 'Delete \u201c' + name + '\u201d?'; },
    deleteBody: 'This page, its entries and its photos will be deleted from bujo. Nothing in Nextcloud is touched.',
    deleteConfirm: 'Delete page',
    deleteCancel: 'Cancel',
    deleteFailed: 'Could not delete the page. Try again.',
    move: 'Move to notebook',
    moveTitle: 'Move page to notebook',
    moveFailed: 'Could not move the page. Try again.',

    pageMarks: function (numbers) { return numbers.length === 1 ? 'p. ' + numbers[0] : 'pp. ' + numbers.join(', '); },
    pageChip: function (page, number) { return number === null ? 'Page ' + page + ': no number' : 'Page ' + page + ': p. ' + number; },
    pagesLabel: 'Pages of this collection',
    scanLabel: 'Scans of this collection',
    scanThumb: function (page, pages) { return pages > 1 ? 'Open the scan of page ' + page : 'Open the scan of this page'; },
    pageAction: 'Add to index',
    pageTitle: 'Add to the index of your notebook',
    pageNumberTitle: function (page) { return 'Notebook number of page ' + page; },
    pageLabel: 'Notebook page number (1 to 9999)',
    pagePlaceholder: 'Page 1 to 9999',
    pageSave: 'Add to index',
    pageClear: 'Remove from index',
    pageInvalid: 'Use a whole number from 1 to 9999.',
    pageFailed: 'Could not save the page number. Try again.',

    addPage: 'Add page',
    addPageTitle: 'Add a page to this collection',
    addPageScan: 'Scan a page',
    addPageNumberLabel: 'Notebook page number (optional)',
    addPageNumberPlaceholder: 'Page number, or leave empty',
    addPageSave: 'Add page',
    addPageFailed: 'Could not add the page. Try again.',

    target: {
      group: 'Where the page goes',
      modeNew: 'New collection',
      modeExisting: 'Add to existing collection',
      nameLabel: 'Name of the new collection',
      choose: 'Choose a collection',
      chooseTitle: 'Add the page to',
      numberLabel: 'Notebook page number',
      numberPlaceholder: 'Page number, or leave empty',
      nameRequired: 'Give the collection a name.',
      pickRequired: 'Choose the collection this page goes to.',
      filedFailed: 'Could not file the page on the collection. Try again.'
    }
  };
})();
