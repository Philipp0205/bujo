/*
 * First-party core plugin "bujo.calendar": the calendar events (an event entry goes to your Nextcloud calendar). It contributes nothing on the
 * client; it is listed so Settings shows it as Always on, matching the server plugin of the same id (src/plugins/first-party/calendar.ts).
 * Needs plugins/registry.js.
 */
(function () {
  'use strict';

  var P = window.BujoPlugins;

  P.registry.register({
    manifest: {
      id: 'bujo.calendar',
      name: P.copy.calendar.name,
      version: 1,
      description: P.copy.calendar.description,
      permissions: [],
      core: true,
      contributes: {}
    }
  });
})();
