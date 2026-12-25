/*
 * Index home copy: every string the person reads on the front page of the notebook (the index with its search). Plain JS, no build step.
 */
(function () {
  'use strict';

  var I = window.BujoIndex = window.BujoIndex || {};

  I.homeCopy = {
    title: 'Index',
    notebooks: 'Notebooks',
    notebookLabel: function (name) { return 'Notebook: ' + name + '. Switch, start or manage notebooks.'; },
    sections: { future: 'Future and monthly logs', daily: 'Daily logs', collections: 'Custom collections' },
    core: { title: 'Core collections', index: 'Index', future: 'Future log', monthly: 'Monthly log', daily: 'Daily log' },
    futureLog: 'Future log',
    today: 'today',
    open: function (count) { return count + ' open'; },
    page: function (number) { return 'p. ' + number; },
    pages: function (first, last) { return 'p. ' + first + '-' + last; },
    openLabel: function (label, mark) { return 'Open ' + label + (mark ? ', ' + mark : ''); },
    photoNote: 'with a photo',
    loading: 'Turning the page\u2026',
    loadFailed: 'Could not load the index. Try again.',
    retry: 'Try again',
    offline: 'You\u2019re offline. The index shows up here when you are back.'
  };
})();
