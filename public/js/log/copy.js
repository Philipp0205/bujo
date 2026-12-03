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
    addEntry: '+ Add entry',
    notSynced: 'not synced',
    queued: 'waiting to send',
    done: {
      /** The accessible name of the bullet button, by the bullet kind the entry shows: what a tap on it does. */
      toggle: { task: 'Mark as done', agent: 'Mark agent task as done', done: 'Mark as not done' }
    },
    offline: {
      hint: 'You\u2019re offline. New entries will be sent when you are back.',
      dropped: function (title) { return 'Could not send \u201c' + title + '\u201d. The server refused it.'; },
      droppedChange: 'Could not send a change. The server refused it.'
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
      traceLabel: { migrated: 'Moved', scheduled: 'Scheduled' },
      chooserLabel: 'Choose where the entry goes',
      migrateTitle: 'Move on to',
      scheduleTitle: 'Schedule for',
      thisMonthly: 'This monthly log',
      nextMonthly: 'Next monthly log',
      collection: 'A collection',
      scheduleHint: 'Pick a month of the future log',
      pickDay: 'Or a date',
      pickDayLabel: 'Date to schedule for',
      futureHeading: 'Future months',
      /** The "Move to tomorrow" action: its own move, with no > or < mark. */
      tomorrow: 'Move to tomorrow',
      tomorrowHint: 'To the next daily log, no mark',
      /** The aria name of a future month chip: the full month name and year. */
      monthLabel: function (month) { return L.copy.horizon.monthName(month); }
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
      /** The toggle in the long-press type picker, and the spoken name of the * in the margin. */
      toggle: 'Important',
      mark: 'Important',
      hint: 'A * in the margin, like on paper'
    },
    paperPage: {
      /** The quiet break where the next physical page of a day starts, and its spoken name. */
      break: function (page) { return 'Page ' + page; },
      /** The quiet line under a page that is on paper: scan that page again to update its entries. */
      scanAgain: 'Scan this page again'
    },
    migrate: {
      /** The quiet line above today's log while earlier days still hold open tasks. */
      prompt: function (count) { return count === 1 ? '1 open task from earlier days' : count + ' open tasks from earlier days'; },
      promptAction: 'Migrate',
      /** The always-there line under the entries of a daily page. */
      link: 'Review earlier tasks',
      title: 'Migrate',
      progress: function (at, total) { return 'Task ' + at + ' of ' + total; },
      empty: 'Nothing to migrate. Every earlier task is dealt with.',
      emptySub: 'Nothing left to review',
      doneSub: 'Review finished',
      movedBefore: function (count) { return count === 1 ? 'Moved 1 time before' : 'Moved ' + count + ' times before'; },
      movedHint: 'Still worth doing? Monthly, Future or Drop may fit better.',
      choicesLabel: 'What to do with this task',
      daily: 'Daily',
      dailyHint: 'Move it to today',
      monthly: 'Monthly',
      monthlyHint: 'To this or next month\'s log',
      future: 'Future',
      futureHint: 'Schedule it for a month or a date',
      collection: 'Collection',
      collectionHint: 'Into one of your collections',
      drop: 'Drop',
      dropHint: 'Not relevant any more',
      dailyAll: 'Daily for all remaining',
      close: 'Close',
      dailyCount: function (count) { return count + ' to daily'; },
      monthlyCount: function (count) { return count + ' to monthly'; },
      futureCount: function (count) { return count + ' to future'; },
      collectionCount: function (count) { return count + ' moved to a collection'; },
      dropped: function (count) { return count + ' dropped'; }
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
    inline: {
      titleLabel: 'Entry title',
      sheetLabel: 'Entry editor',
      barLabel: 'Entry options',
      typeMarker: function (label) { return 'Entry type: ' + label; },
      typeChooser: 'Choose an entry type',
      keys: {
        done: 'Done',
        next: 'Next line',
        tag: 'Tag',
        date: 'Date',
        time: 'Time',
        copy: 'Copy entry',
        remove: 'Delete entry',
        up: 'Move up',
        down: 'Move down',
        indent: 'Indent',
        outdent: 'Indent back',
        details: 'Details'
      },
      popLabels: { tag: 'Tags', date: 'Day', time: 'Time (optional)' },
      clear: 'Clear',
      tagSearch: 'Find or add a tag',
      tagSearchLabel: 'Search tags',
      tagList: 'Your tags',
      tagNone: 'No tags yet. Type one to add it.',
      tagAdd: function (text) { return '+ #' + text; },
      tagsFull: 'An entry holds at most 10 tags.'
    },
    suggest: {
      label: 'Suggestions',
      useTag: function (text) { return 'use ' + text; },
      weekdays: ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'],
      monthHint: 'whole month',
      relative: { heute: 'heute', morgen: 'morgen', '\u00fcbermorgen': '\u00fcbermorgen' },
      weekdayNames: {
        montag: 'Montag', dienstag: 'Dienstag', mittwoch: 'Mittwoch', donnerstag: 'Donnerstag',
        freitag: 'Freitag', samstag: 'Samstag', sonntag: 'Sonntag'
      }
    },
    clip: {
      /** The German weekday of the day headers in copied text, in the order of Date.getUTCDay (Sunday first). */
      weekdays: ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'],
      /** The German month names of the headers of month and future entries in copied text. */
      months: ['Januar', 'Februar', 'M\u00e4rz', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'],
      copied: function (count) { return 'Copied ' + count; },
      failed: 'Could not copy. Try again.'
    },
    paper: {
      open: 'Not on paper',
      openLabel: function (count) { return count + ' not on paper yet. Open the list.'; },
      mark: 'Not on paper yet',
      heading: 'Not on paper',
      sub: function (count) { return count === 1 ? '1 entry to write down' : count + ' entries to write down'; },
      subEmpty: 'Nothing left to write down',
      empty: 'Everything is on paper.',
      offerPrompt: 'Scan the page to check it against the app?',
      offerScan: 'Scan the page',
      offerDismiss: 'Not now',
      failed: 'Could not load the list. Try again.',
      copyAll: 'Copy all',
      written: 'Mark as written',
      review: function (count) { return count === 1 ? '1 open task from an earlier day needs a decision' : count + ' open tasks from earlier days need a decision'; },
      reviewAction: 'Decide',
      writtenFailed: 'Could not mark it. Try again.'
    },
    select: {
      barLabel: 'Selection',
      count: function (count) { return count + ' selected'; },
      cancel: 'Cancel',
      day: 'Select day',
      copy: 'Copy',
      remove: 'Delete',
      deleteTitle: function (count) { return count === 1 ? 'Delete 1 entry?' : 'Delete ' + count + ' entries?'; },
      deleteBody: 'They are removed from the log.',
      deleteConfirm: 'Delete',
      deleteCancel: 'Cancel',
      deleteFailed: function (count) { return count === 1 ? 'Could not delete 1 entry. Try again.' : 'Could not delete ' + count + ' entries. Try again.'; }
    },
    sheet: {
      editTitle: 'Edit entry',
      type: 'Type',
      title: 'Title',
      tag: 'Tags (separated by spaces)',
      date: 'Date',
      time: 'Time (optional)',
      sync: 'Sync',
      save: 'Save',
      saving: 'Saving\u2026',
      retrySync: 'Retry sync',
      syncErrorFallback: 'The sync did not finish.'
    },
    errors: {
      titleRequired: 'Give the entry a title.',
      dateRequired: 'Pick a date.',
      saveFailed: 'Could not save. Try again.',
      lineFailed: 'Could not save this line. Try again.',
      actionFailed: 'Could not do that. Try again.',
      retryFailed: 'Could not retry the sync. Try again.'
    },
    into: {
      pickerLabel: 'Note',
      pickerHint: 'add as a line',
      title: 'Add as a line on a note',
      loading: 'Looking for your notes\u2026',
      empty: 'No free-form notes yet. Write a new note first, then add the task to it.',
      newNote: 'New note',
      loadFailed: 'Could not load your notes.',
      added: 'Added to the note',
      failed: 'Could not add it to the note. Try again.'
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
