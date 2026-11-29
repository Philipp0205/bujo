/*
 * First-party built-in plugin "bujo.backlog": contributes the backlog as a 'page' view at /backlog. Switched off, the scan page draws
 * no backlog links and /backlog shows a short note that the feature is off. Needs plugins/registry.js.
 */
(function () {
  'use strict';

  var P = window.BujoPlugins;

  P.registry.register({
    manifest: {
      id: 'bujo.backlog',
      name: P.copy.backlog.name,
      version: 1,
      description: P.copy.backlog.description,
      permissions: [],
      contributes: { views: [{ id: 'bujo.backlog.page', slot: 'page', path: '/backlog', title: P.copy.backlog.title }] }
    }
  });
})();
