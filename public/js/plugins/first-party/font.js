/*
 * First-party core plugin "bujo.font": contributes the font choice to the settings page (order 20). The section function is looked
 * up when Settings asks for it, so a page without font/section.js can load this file. Needs plugins/registry.js.
 */
(function () {
  'use strict';

  var P = window.BujoPlugins;

  /** Builds the font section, or nothing on a page that does not carry it. */
  function section() {
    var F = window.BujoFont;
    return F && F.section ? F.section.section() : null;
  }

  P.registry.register({
    manifest: {
      id: 'bujo.font',
      name: P.copy.font.name,
      version: 1,
      description: P.copy.font.description,
      permissions: [],
      core: true,
      contributes: { settings: [{ id: 'bujo.font.settings', order: 20, section: section }] }
    }
  });
})();
