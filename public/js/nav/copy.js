/*
 * Copy of the bottom tab bar and the Settings link: the words the person reads, in one place. Plain JS, no build step.
 */
(function () {
  'use strict';

  var N = window.BujoNav = window.BujoNav || {};

  N.copy = {
    barLabel: 'Main',
    tabs: {
      inbox: 'Inbox',
      open: 'Open',
      scan: 'Scan',
      journal: 'Tageslog',
      heft: 'Heft'
    },
    settings: 'Settings'
  };
})();
