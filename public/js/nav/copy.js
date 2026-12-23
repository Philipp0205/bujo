/*
 * Copy of the bottom tab bar and the Settings link: the words the person reads, in one place. Plain JS, no build step.
 */
(function () {
  'use strict';

  var N = window.BujoNav = window.BujoNav || {};

  N.copy = {
    barLabel: 'Main',
    tabs: {
      heft: 'Index',
      journal: 'Today',
      scan: 'Scan',
      open: 'Migrate'
    },
    settings: 'Settings'
  };
})();
