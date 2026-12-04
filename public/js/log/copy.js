/*
 * Daily log copy: every string the person reads, in one place. Plain JS, no build step.
 * Logic files take their words from here.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};

  L.copy = {
    title: 'Daily Log',
    today: 'Today',
    notSynced: 'not synced',
    offline: {
      hint: 'You\u2019re offline. The log shows what was saved last.'
    },
    pages: {
      prev: 'Previous page',
      next: 'Next page',
      folio: function (number) { return 'Page ' + number; },
      notebookPage: function (number) { return 'Notebook page ' + number; },
      pickDay: 'Choose a day',
      picker: {
        label: 'Choose a day',
        prevMonth: 'Previous month',
        nextMonth: 'Next month',
        months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
        weekdays: ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'],
        hasEntries: 'has entries'
      }
    },
    horizon: {
      switcherLabel: 'Log view',
      views: { future: 'Future', month: 'Month', daily: 'Daily' },
      titles: { daily: 'Daily Log', month: 'Monthly Log', future: 'Future Log' },
      futureHeading: 'Next six months',
      thisMonth: 'This month',
      thisMonthLabel: 'Back to this month',
      monthTasks: 'Month tasks',
      /** The English weekday initials in the order of Date.getUTCDay (Sunday first): Tuesday and Thursday are both T, Saturday and Sunday both S. */
      weekdayInitials: ['S', 'M', 'T', 'W', 'T', 'F', 'S'],
      /** The day number of a day on the monthly calendar, with no leading zero ("1", "22"). */
      dayNumber: function (iso) { return String(Number(iso.slice(8, 10))); },
      /** The single English weekday initial of a day on the monthly calendar ("M" for a Monday). */
      dayInitial: function (iso) { return L.copy.horizon.weekdayInitials[L.dates.weekdayIndex(iso)]; },
      bucketEmpty: 'Nothing here yet.',
      /** "December 2026": the month name is English, the year follows it. */
      monthName: function (month) {
        return L.copy.pages.picker.months[Number(month.slice(5, 7)) - 1] + ' ' + month.slice(0, 4);
      },
      /** The chip of a line filed under a month: the month name, with the year when it is not the year of its home. */
      chip: function (month, homeYear) {
        var name = L.copy.pages.picker.months[Number(month.slice(5, 7)) - 1];
        return month.slice(0, 4) === homeYear ? name : name + ' ' + month.slice(0, 4);
      }
    },
    move: {
      /** The accessible name of a trace row's glyph: what the line on this page says happened to the entry. */
      traceLabel: { migrated: 'Moved', scheduled: 'Scheduled' }
    },
    loading: 'Turning the page\u2026',
    loadFailed: 'Could not load the log. Try again.',
    retry: 'Try again',
    typeLabels: {
      task: 'Task',
      agent: 'Agent',
      note: 'Note',
      event: 'Event',
      done: 'Done',
      migrated: 'Moved',
      scheduled: 'Scheduled',
      dropped: 'Dropped'
    },
    /** The spoken name of a bullet on a row, by bullet kind. An open agent task is named as one; every other kind uses its type label. */
    bulletName: function (kind) { return kind === 'agent' ? 'Agent task' : L.copy.typeLabels[kind]; },
    important: {
      /** The spoken name of the * in the margin. */
      mark: 'Important'
    },
    paperPage: {
      /** The quiet break where the next physical page of a day starts, and its spoken name. */
      break: function (page) { return 'Page ' + page; },
      /** The quiet line under a page that is on paper: scan that page again to update its entries. */
      scanAgain: 'Scan this page again'
    },
    remind: {
      snooze: {
        action: 'Remind me later',
        prompt: 'Remind me again',
        nextMonth: 'Next month',
        pick: 'Pick a date',
        dateLabel: 'Remind me on',
        confirm: 'Remind me',
        outOfRange: 'Pick a day from tomorrow up to 90 days ahead.'
      },
      monthly: {
        text: 'Migration is done. Take a look at the monthly log too.',
        open: 'Open the monthly log',
        later: 'Not now'
      },
      future: {
        title: 'A new month',
        sub: 'First open this month',
        text: 'Take a moment to check the future log.',
        open: 'Open the future log',
        later: 'Not now'
      }
    },
    sync: {
      local: 'Not synced',
      pending: 'Waiting to sync',
      synced: 'Synced',
      error: 'Sync failed'
    },
    /** The sheet of an entry whose sync failed: the reason and the retry (the only thing a row of the log can do). */
    syncSheet: {
      title: 'Sync failed',
      retry: 'Retry sync',
      reasonFallback: 'The sync did not finish.',
      retryFailed: 'Could not retry the sync. Try again.'
    },
    clip: {
      /** The German weekday of the day headers in copied text, in the order of Date.getUTCDay (Sunday first). */
      weekdays: ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'],
      /** The German month names of the headers of month and future entries in copied text. */
      months: ['Januar', 'Februar', 'M\u00e4rz', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'],
      copied: function (count) { return 'Copied ' + count; },
      failed: 'Could not copy. Try again.'
    },
    scanReady: {
      row: function (count) { return count === 1 ? 'Scan ready to review' : count + ' scans ready to review'; }
    },
    paper: {
      open: 'Inbox',
      openLabel: function (count) { return count ? 'Inbox, ' + (count === 1 ? '1 entry' : count + ' entries') + ' to write down' : 'Inbox'; },
      mark: 'Not on paper yet'
    },
    /** The phone inbox: things added during the day, to copy to paper later. */
    inbox: {
      heading: 'Inbox',
      sub: function (count) { return count === 1 ? '1 entry to write down' : count + ' entries to write down'; },
      subEmpty: 'Nothing left to write down',
      empty: 'Everything is on paper.',
      failed: 'Could not load the inbox. Try again.',
      addLabel: 'Add to the inbox',
      placeholder: 'Something to write down later',
      add: 'Add',
      copyAll: 'Copy all',
      edit: 'Edit',
      editLabel: 'Entry text',
      save: 'Save',
      cancel: 'Cancel',
      remove: 'Delete',
      written: 'Written down',
      addFailed: 'Could not add it. Try again.',
      saveFailed: 'Could not save it. Try again.',
      removeFailed: 'Could not delete it. Try again.',
      writtenFailed: 'Could not mark it. Try again.'
    },
    /** The notebook chooser shared by the note sheet and the collection page. */
    notebookChoice: {
      active: 'Active notebook',
      ended: function (day) { return 'Ended ' + day; },
      cancel: 'Cancel'
    },
    note: {
      untitled: 'Untitled note',
      savedHeading: 'Note',
      savedSub: 'Saved in your notes',
      newHeading: 'New note',
      newSub: 'Write as many lines as you like.',
      dayHint: 'Tap to change the day',
      title: 'Title',
      date: 'Date',
      body: 'Markdown',
      saving: 'Saving\u2026',
      copy: 'Copy markdown',
      copied: 'Copied',
      copyFailed: 'Could not copy. Select the text and copy it by hand.',
      photoLabel: 'Scanned page',
      photoAlt: 'Photo of the scanned page',
      photoOpen: 'Open the photo full size',
      photoClose: 'Close the photo',
      photoFailed: 'The note is saved, but its photo could not be stored. Tap Save to try again.',
      titleRequired: 'Give the note a title.',
      dateRequired: 'Pick a date.',
      bodyRequired: 'Write something in the note.',
      saveFailed: 'Could not save the note. Try again.',
      scanAgain: 'Scan again',
      delete: 'Delete note',
      deleteTitle: function (title) { return 'Delete \u201c' + title + '\u201d?'; },
      deleteBody: 'This note and its photo will be deleted from bujo. Nothing in Nextcloud is touched.',
      deleteConfirm: 'Delete note',
      deleteCancel: 'Cancel',
      deleteFailed: 'Could not delete the note. Try again.',
      discardTitle: function (title) { return 'Discard \u201c' + title + '\u201d?'; },
      discardBody: 'This scan will not be saved. Nothing in Nextcloud is touched.',
      discardConfirm: 'Discard note',
      move: 'Move to notebook',
      moveTitle: 'Move to notebook',
      moveFailed: 'Could not move the note. Try again.',
      goesTo: function (name) { return 'Goes to ' + name; },
      save: 'Save',
      editor: {
        modes: 'Note view',
        edit: 'Edit',
        preview: 'Preview',
        toolbar: 'Formatting',
        tools: { heading: 'Heading', bold: 'Bold', italic: 'Italic', list: 'List', checkbox: 'Checkbox', link: 'Link' },
        marks: { heading: 'H', bold: 'B', italic: 'I', list: '\u2022', checkbox: '\u2610', link: '\u21aa' },
        boldHint: 'bold',
        italicHint: 'italic',
        linkText: 'text',
        linkUrl: 'https://'
      }
    }
  };
})();
