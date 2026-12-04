/*
 * Journal search copy: every string the person reads on the search pane, in one place. Plain JS, no build step.
 */
(function () {
  'use strict';

  var J = window.BujoJournal = window.BujoJournal || {};

  J.searchCopy = {
    title: 'Search',
    label: 'Search entries and notes',
    placeholder: 'Search entries and notes',
    hint: 'Type to find an entry or a note.',
    none: 'Nothing found.',
    loading: 'Searching\u2026',
    failed: 'Could not search. Try again.',
    offline: 'You\u2019re offline. Search works again when you are back.',
    note: 'Note',
    openLabel: function (title) { return 'Open ' + title; }
  };
})();
