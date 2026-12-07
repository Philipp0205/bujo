/*
 * Open tab copy: every string the person reads on the Open list, in one place. Plain JS, no build step.
 */
(function () {
  'use strict';

  var O = window.BujoOpen = window.BujoOpen || {};

  O.copy = {
    title: 'Open',
    sub: function (count) { return count === 1 ? '1 thing still open' : count + ' things still open'; },
    groups: { today: 'Today', yesterday: 'Yesterday', week: 'This week', older: 'Older' },
    inbox: 'Inbox',
    pageMark: function (n) { return 'p. ' + n; },
    close: 'Close',
    closeLabel: function (title) { return 'Close ' + title; },
    confirm: 'Close it?',
    keep: 'Keep',
    closed: 'Closed',
    undo: 'Undo',
    closeFailed: 'Could not close it. Try again.',
    undoFailed: 'Could not undo. Try again.',
    empty: 'Nothing is open. Everything is done or moved on.',
    loading: 'Turning the page\u2026',
    failed: 'Could not load the open list. Try again.',
    retry: 'Try again',
    offline: 'You\u2019re offline. The open list shows up here when you are back.'
  };
})();
