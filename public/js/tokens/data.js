/*
 * The agent token list and the state of its section (fresh token, revoke confirm, scope, typed name). It reads /api/tokens through
 * the cache under its own key, and tells its listeners (Settings) when something changed so the page draws again.
 * Needs core.js and nav/data.js (cache key KEYS.tokens).
 */
(function () {
  'use strict';

  var K = window.BujoTokens = window.BujoTokens || {};
  var state = { tokens: null, fresh: null, confirming: null, scope: 'read', nameDraft: '' };
  var listeners = [];

  function req(method, path, body) {
    return Bujo.request(method, path, body, { guarded: true });
  }

  function fetchTokens() {
    return req('GET', '/api/tokens').then(function (result) { return result.tokens; });
  }

  /** Tells every listener that the section has to be drawn again. */
  function changed() {
    listeners.forEach(function (fn) { fn(); });
  }

  /** Takes a read of the list. The page is only drawn again when it differs from what is on screen. */
  function accept(tokens) {
    var same = !!state.tokens && JSON.stringify(state.tokens) === JSON.stringify(tokens);
    state.tokens = tokens;
    if (!same) changed();
  }

  /** Reads the list through the cache: the last read is drawn at once, the fresh one replaces it only when it changed. */
  function loadCached() {
    var stale = function (tokens) { if (!state.tokens) accept(tokens); };
    return BujoNav.data.load(BujoNav.data.KEYS.tokens, fetchTokens, { stale: stale, fresh: accept, fail: function () { /* keeps what is shown */ } });
  }

  /** Reads the list from the server alone after a change, so it cannot be an older shared read. */
  function reload() {
    return BujoNav.data.fresh(BujoNav.data.KEYS.tokens, fetchTokens).then(accept);
  }

  /** Reads the list into the cache while another tab is on screen. */
  function warm() {
    return BujoNav.data.warm(BujoNav.data.KEYS.tokens, fetchTokens);
  }

  /** Makes a token and keeps it as the fresh one, shown once. */
  function create(name, scope) {
    return req('POST', '/api/tokens', { name: name, scope: scope }).then(function (result) {
      state.fresh = { token: result.token, name: result.info.name, scope: result.info.scope };
      state.nameDraft = '';
      return reload();
    });
  }

  /** Revokes a token, then reads the list again. */
  function revoke(id) {
    return req('POST', '/api/tokens/' + encodeURIComponent(id) + '/revoke').then(function () {
      state.confirming = null;
      return reload();
    });
  }

  /** Changes one field of the state and draws the section again. */
  function set(patch) {
    Object.keys(patch).forEach(function (key) { state[key] = patch[key]; });
    changed();
  }

  K.data = {
    state: state,
    loadCached: loadCached,
    warm: warm,
    create: create,
    revoke: revoke,
    set: set,
    onChange: function (fn) { listeners.push(fn); }
  };
})();
