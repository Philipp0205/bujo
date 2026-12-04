/*
 * First-party built-in plugin "bujo.backlog": contributes the backlog as a 'page' view at /backlog, and the Settings section that links to it.
 * Switched off, Settings draws no link and /backlog shows a short note that the feature is off. Needs plugins/registry.js.
 */
(function () {
  'use strict';

  var P = window.BujoPlugins;

  /** The Settings section: a title, one line of hint and the link row that opens /backlog. */
  function section() {
    var h = AppKit.h;
    return h('section', { class: 'bj-section', 'data-section': 'backlog' },
      h('h2', { class: 'bj-group-title' }, P.copy.backlog.title),
      h('div', { class: 'bj-card', 'data-card': 'backlog' },
        h('div', { class: 'bj-form' }, h('p', { class: 'bj-note' }, P.copy.backlog.hint),
          h('a', { class: 'bj-link', href: '/backlog', 'data-action': 'open-backlog' }, P.copy.backlog.open))));
  }

  P.registry.register({
    manifest: {
      id: 'bujo.backlog',
      name: P.copy.backlog.name,
      version: 1,
      description: P.copy.backlog.description,
      permissions: [],
      contributes: {
        views: [{ id: 'bujo.backlog.page', slot: 'page', path: '/backlog', title: P.copy.backlog.title }],
        settings: [{ id: 'bujo.backlog.settings', order: 30, section: section }]
      }
    }
  });
})();
