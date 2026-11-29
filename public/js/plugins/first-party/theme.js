/*
 * First-party core plugin "bujo.theme": contributes the theme choice to the settings page (order 10). The section function is looked
 * up when Settings asks for it, so a page without theme/section.js can load this file. Needs plugins/registry.js.
 */
(function () {
  'use strict';

  var P = window.BujoPlugins;

  /** Builds the theme section, or nothing on a page that does not carry it. */
  function section() {
    var T = window.BujoTheme;
    return T && T.section ? T.section.section() : null;
  }

  P.registry.register({
    manifest: {
      id: 'bujo.theme',
      name: P.copy.theme.name,
      version: 1,
      description: P.copy.theme.description,
      permissions: [],
      core: true,
      contributes: { settings: [{ id: 'bujo.theme.settings', order: 10, section: section }] }
    }
  });
})();
