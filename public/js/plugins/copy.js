/*
 * Plugin copy: every string of the Plugins page (and its Settings link) and of the first-party plugins' manifests, in one place. Plain JS, no build step.
 */
(function () {
  'use strict';

  var P = window.BujoPlugins = window.BujoPlugins || {};

  P.copy = {
    title: 'Plugins',
    hint: 'Switch features on or off. Saved on this phone only.',
    settingsHint: 'Switch features on or off on their own page.',
    open: 'Open Plugins',
    back: 'Settings',
    coreTitle: 'Core plugins',
    communityTitle: 'Community plugins',
    communityEmpty: 'No community plugins yet.',
    on: 'On',
    off: 'Off',
    alwaysOn: 'Always on',
    toggleLabel: function (name) { return name + ' on or off'; },
    theme: { name: 'Theme', description: 'Light, dark or follow the phone.' },
    font: { name: 'Font', description: 'The handwriting font of the paper.' },
    feel: { name: 'Sound and haptics', description: 'A pen tick, a page turn sound and a short buzz.' },
    whatsNew: { name: 'What\'s new', description: 'The list of recent changes, and the notice after an update.' },
    agentTokens: { name: 'Agent tokens', description: 'Tokens for scripts and AI agents to use /api/v1 and /mcp.' },
    remind: { name: 'Future log reminder', description: 'A monthly nudge to check the Future log.' },
    gap: { name: 'Missed page reminder', description: 'Names pages you skipped scanning, after a scan and in the review.' },
    tagSuggest: { name: 'Tag suggestions', description: 'Offers your tags in a strip while you type a # word.' },
    dateSuggest: { name: 'Date suggestions', description: 'Offers days and months in a strip while you type an @ word.' },
    horizon: { name: 'Monthly and future log', description: 'The Month and Future views of the log, where migrated and scheduled entries go.' },
    collections: { name: 'Collections', description: 'Named pages for what does not fit a day, where entries filed away by migrate and scans live.' },
    bullets: { name: 'Bullets', description: 'The bullet of every entry: dot, caret, dash, circle, x, and the two arrows.' },
    calendar: { name: 'Calendar events', description: 'Events go to your Nextcloud calendar.' },
    index: { name: 'Notebook page list', description: 'The page list row on a notebook, with every scanned page in order.' },
    backlog: { name: 'Backlog', title: 'Backlog', description: 'The page of open tasks, reached from the scan page.' },
    notes: {
      name: 'Notes',
      description: 'Free notes in your notebooks, filing a task into one and collection pages from a scan. Turned off, your notes stay saved and come back when you turn it on.',
      newNote: 'New note'
    },
    pageOff: {
      text: function (title) { return title + ' is switched off. You can turn it on on the Plugins page.'; },
      link: 'Open Plugins'
    },
    bulkDelete: {
      name: 'Bulk delete',
      description: 'Delete several entries at once from the daily log\'s select mode.'
    },
    reorder: {
      name: 'Drag to reorder',
      description: 'Hold a row and drag it to put the entries of a day in a new order.'
    }
  };
})();
