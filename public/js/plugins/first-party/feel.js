/*
 * First-party built-in plugin "bujo.feel": sound and haptics. It contributes the settings section (order 30) and a cue item, which is
 * the only way log/feel/feedback.js reaches the sound and the buzz. Switched off, the section is gone and every cue is quiet, whatever
 * the stored choice is. Functions are looked up when called, so a page without those scripts can load this file.
 * Needs plugins/registry.js.
 */
(function () {
  'use strict';

  var P = window.BujoPlugins;

  /** Builds the Sound and haptics section, or nothing on a page that does not carry it. */
  function section() {
    var L = window.BujoLog;
    return L && L.feel && L.feel.section ? L.feel.section.section() : null;
  }

  /** Plays one cue through the feedback module, when this page has it. */
  function cue(kind) {
    var L = window.BujoLog;
    if (L && L.feel && L.feel.feedback) L.feel.feedback.perform(kind);
  }

  P.registry.register({
    manifest: {
      id: 'bujo.feel',
      name: P.copy.feel.name,
      version: 1,
      description: P.copy.feel.description,
      permissions: [],
      contributes: {
        settings: [{ id: 'bujo.feel.settings', order: 30, section: section }],
        cues: [{ id: 'bujo.feel.cue', cue: cue }]
      }
    }
  });
})();
