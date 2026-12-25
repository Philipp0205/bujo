/*
 * Collection copy: every string the person reads about collections (named pages), in one place. Plain JS, no build step.
 * Used by the Notes index, the collection page and the collection chooser.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.collections = L.collections || {};

  L.collections.copy = {
    indexHeading: 'Collections',
    newCollection: 'New collection',
    openLabel: 'Open collection',
    count: function (n) { return n === 1 ? '1 entry' : n + ' entries'; },

    back: 'Notes',
    backLabel: 'Back to the notes',
    empty: 'Nothing on this page yet. Scan a page to fill it.',
    loading: 'Turning the page\u2026',
    loadFailed: 'Could not load this collection. Try again.',
    retry: 'Try again',

    chooserEmpty: 'No collections yet.',
    chooserLoadFailed: 'Could not load your collections.',
    nameTitle: 'New custom collection',
    nameExamples: ['Goals', 'Challenges', 'Tasks'],
    nameExamplesLabel: 'Usual custom collections',
    coreNames: ['Index', 'Future log', 'Monthly log', 'Daily log'],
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
      modeNew: 'New custom collection',
      modeExisting: 'Add to existing custom collection',
      nameLabel: 'Name of the new custom collection',
      choose: 'Choose a custom collection',
      chooseTitle: 'Add the page to',
      numberLabel: 'Notebook page number',
      numberPlaceholder: 'Page number, or leave empty',
      nameRequired: 'Give the collection a name.',
      pickRequired: 'Choose the collection this page goes to.',
      filedFailed: 'Could not file the page on the collection. Try again.'
    }
  };
})();
