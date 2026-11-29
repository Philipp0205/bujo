/*
 * First-party built-in plugin "bujo.tag-suggest": contributes the tag options (existing tags, "use #new") of the suggestion strip.
 * Switched off, a "#" word shows no strip; typing and saving tags is unchanged. The option code is looked up when the strip asks,
 * so a page without log/suggest/options.js can load this file. Needs plugins/registry.js.
 */
(function () {
  'use strict';

  var P = window.BujoPlugins;

  /** The tag options for the word at the caret, or none on a page that does not carry the suggest code. */
  function options(token, ctx) {
    var L = window.BujoLog;
    if (!L || !L.suggest || !L.suggest.options) return [];
    return L.suggest.options.tags(token.query, ctx.line, ctx.pool());
  }

  P.registry.register({
    manifest: {
      id: 'bujo.tag-suggest',
      name: P.copy.tagSuggest.name,
      version: 1,
      description: P.copy.tagSuggest.description,
      permissions: [],
      contributes: { suggestions: [{ id: 'bujo.tag-suggest.tags', kind: 'tag', options: options }] }
    }
  });
})();
