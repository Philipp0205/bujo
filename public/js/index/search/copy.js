/*
 * Index search copy: every string the person reads while searching the notebook from the index. Plain JS, no build step.
 */
(function () {
  'use strict';

  var I = window.BujoIndex = window.BujoIndex || {};

  I.searchCopy = {
    label: 'Search the notebook',
    placeholder: 'search the notebook',
    none: 'Nothing found.',
    loading: 'Searching\u2026',
    failed: 'Could not search. Try again.',
    offline: 'You\u2019re offline. Search works again when you are back.',
    note: 'Note',
    page: function (number) { return 'p. ' + number; },
    openLabel: function (title) { return 'Open ' + title; }
  };
})();
