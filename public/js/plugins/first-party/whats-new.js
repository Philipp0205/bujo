/*
 * First-party core plugin "bujo.whats-new": contributes the What's new section to the settings page (order 60). The popup at boot
 * is not part of it. The section function is looked up when Settings asks for it, so a page without whats-new/settings-row.js can
 * load this file. Needs plugins/registry.js.
 */
(function () {
  'use strict';

  var P = window.BujoPlugins;

  /** Builds the What's new section, or nothing on a page that does not carry it. */
  function section() {
    var W = window.BujoWhatsNew;
    return W && W.settingsRow ? W.settingsRow.section() : null;
  }

  P.registry.register({
    manifest: {
      id: 'bujo.whats-new',
      name: P.copy.whatsNew.name,
      version: 1,
      description: P.copy.whatsNew.description,
      permissions: [],
      core: true,
      contributes: { settings: [{ id: 'bujo.whats-new.settings', order: 60, section: section }] }
    }
  });
})();
