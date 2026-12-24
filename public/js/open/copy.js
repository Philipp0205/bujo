/*
 * Migrate tab copy: every string the person reads on the Migrate page, in one place. Plain JS, no build step.
 */
(function () {
  'use strict';

  var O = window.BujoOpen = window.BujoOpen || {};

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  /** A month (YYYY-MM) in words, like "December 2026". */
  function monthName(month) {
    return MONTHS[Number(month.slice(5, 7)) - 1] + ' ' + month.slice(0, 4);
  }

  O.copy = {
    title: 'Migrate',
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
    offline: 'You\u2019re offline. The open list shows up here when you are back.',
    hint: 'Tap a bullet: x done, > tomorrow, < later. Nothing changes until the scan sees it on paper.',
    allToNext: 'All open to >',
    markedAll: function (count) { return count === 1 ? 'Marked 1 to >' : 'Marked ' + count + ' to >'; },
    marked: function (mark) { return 'Marked ' + mark; },
    cleared: 'Plan cleared',
    bulletLabel: function (title, mark) { return title + ', ' + (mark ? 'planned ' + mark : 'open') + '. Tap to change.'; },
    targetLabel: function (title) { return 'Change where ' + title + ' goes'; },
    crossOff: 'cross off on paper',
    target: function (to) {
      if (to === 'tomorrow') return 'tomorrow\u2019s daily';
      if (to === 'month') return 'the monthly';
      if (to === 'tasks') return 'tasks / calendar';
      return monthName(to);
    },
    writeDown: 'Write down',
    writeGroups: { tomorrow: 'Tomorrow\u2019s daily', month: 'The monthly', future: 'The future log', tasks: 'Tasks / calendar', done: 'Cross off' },
    monthName: monthName
  };
})();
