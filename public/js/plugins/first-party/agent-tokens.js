/*
 * First-party built-in plugin "bujo.agent-tokens": contributes the Agent tokens section to the settings page (order 50). Switched
 * off, the section is gone; the server API and the tokens stay as they are. The section function is looked up when Settings asks
 * for it, so a page without tokens/section.js can load this file. Needs plugins/registry.js.
 */
(function () {
  'use strict';

  var P = window.BujoPlugins;

  /** Builds the Agent tokens section, or nothing on a page that does not carry it. */
  function section() {
    var K = window.BujoTokens;
    return K && K.section ? K.section.section() : null;
  }

  P.registry.register({
    manifest: {
      id: 'bujo.agent-tokens',
      name: P.copy.agentTokens.name,
      version: 1,
      description: P.copy.agentTokens.description,
      permissions: [],
      contributes: { settings: [{ id: 'bujo.agent-tokens.settings', order: 50, section: section }] }
    }
  });
})();
