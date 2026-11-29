/*
 * The suggestion dispatcher: asks every enabled `suggestions` contribution of the token's kind for options, in registration order,
 * and joins them. A throwing provider is reported to the console and skipped, so typing never breaks. No DOM. Needs
 * plugins/registry.js.
 *
 * options(token, line, pool, today): pool() returns the tag pool items and is only called when a provider asks for it.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.suggest = L.suggest || {};

  /** The enabled suggestion items that serve one token kind. */
  function itemsFor(kind) {
    return window.BujoPlugins.registry.contributions('suggestions').filter(function (item) { return item.kind === kind; });
  }

  /** The options of one provider, or none when it throws or answers something else than a list. */
  function ask(item, token, ctx) {
    try {
      var list = item.options(token, ctx);
      return Array.isArray(list) ? list : [];
    } catch (e) {
      console.error('Suggestions ' + item.id + ' failed', e);
      return [];
    }
  }

  /** The options for a token ({ kind: 'tag' | 'date', query }) from every enabled provider of its kind. */
  function options(token, line, pool, today) {
    var ctx = { line: line, pool: pool, today: today };
    return itemsFor(token.kind).reduce(function (all, item) { return all.concat(ask(item, token, ctx)); }, []);
  }

  L.suggest.providers = { options: options };
})();
