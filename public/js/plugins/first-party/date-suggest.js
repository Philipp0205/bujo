/*
 * First-party built-in plugin "bujo.date-suggest": contributes the date and month options of the suggestion strip. Switched off,
 * an "@" word shows no strip; typed @dates still parse and save. The option code is looked up when the strip asks, so a page
 * without log/suggest/options.js can load this file. Needs plugins/registry.js.
 */
(function () {
  'use strict';

  var P = window.BujoPlugins;

  /** The date and month options for the word at the caret, or none on a page that does not carry the suggest code. */
  function options(token, ctx) {
    var L = window.BujoLog;
    if (!L || !L.suggest || !L.suggest.options) return [];
    return L.suggest.options.dates(token.query, ctx.today);
  }

  P.registry.register({
    manifest: {
      id: 'bujo.date-suggest',
      name: P.copy.dateSuggest.name,
      version: 1,
      description: P.copy.dateSuggest.description,
      permissions: [],
      contributes: { suggestions: [{ id: 'bujo.date-suggest.dates', kind: 'date', options: options }] }
    }
  });
})();
