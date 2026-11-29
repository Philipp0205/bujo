/*
 * First-party built-in plugin "bujo.gap": contributes the missing-page banner as a logNudges item that runs after a scan is
 * applied. Switched off, there is no banner and the scan review shows no "pages left unscanned" hint (they ask L.gap.on()).
 * The banner code is looked up when the hook runs, so a page without log/gap/banner.js can load this file.
 * Needs plugins/registry.js.
 */
(function () {
  'use strict';

  var P = window.BujoPlugins;

  /** Names the pages a freshly applied paper number left unscanned. */
  function onApplied(result) {
    var L = window.BujoLog;
    if (!L || !L.gap || !L.gap.banner) return;
    L.gap.banner.after(result.paperNumber);
  }

  P.registry.register({
    manifest: {
      id: 'bujo.gap',
      name: P.copy.gap.name,
      version: 1,
      description: P.copy.gap.description,
      permissions: [],
      contributes: { logNudges: [{ id: 'bujo.gap.missing-pages', order: 10, onApplied: onApplied }] }
    }
  });
})();
