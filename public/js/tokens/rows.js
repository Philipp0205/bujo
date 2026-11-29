/*
 * The token rows of the settings page: the panel of a token that was just made (shown once) and one row per token, with a revoke
 * that asks first. Needs ak-dom.js, tokens/copy.js and tokens/data.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var K = window.BujoTokens;

  function formatTime(ms) {
    if (!ms) return K.copy.never;
    return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  /** The panel with the token that was just made, or nothing. It is not shown again once dismissed. */
  function freshPanel() {
    var fresh = K.data.state.fresh;
    if (!fresh) return null;
    var copy = K.copy;
    var copied = h('span', { class: 'bj-copied', role: 'status' });
    return h('div', { class: 'bj-card bj-code-panel', 'data-panel': 'new-token' },
      h('p', null, copy.fresh(fresh.name, fresh.scope)),
      h('p', { class: 'bj-code', 'data-testid': 'new-token' }, fresh.token),
      h('div', { class: 'bj-actions' },
        h('button', { type: 'button', class: 'ak-btn ak-btn-accent', 'data-action': 'copy-token', onclick: function () {
          AppKit.copyText(fresh.token).then(function (ok) { copied.textContent = ok ? copy.copied : copy.copyFailed; });
        } }, copy.copy),
        h('button', { type: 'button', class: 'ak-btn ak-btn-secondary', 'data-action': 'dismiss-token', onclick: function () {
          K.data.set({ fresh: null });
        } }, copy.done)),
      copied);
  }

  /** The two buttons of a token that is about to be revoked: confirm or keep. */
  function confirmButtons(token) {
    return [
      h('button', { type: 'button', class: 'ak-btn ak-btn-danger', 'data-action': 'confirm-revoke', onclick: function () {
        K.data.revoke(token.id).then(function () { AppKit.toast(K.copy.revoked); })
          .catch(function (error) { AppKit.toast(error.message, { kind: 'error' }); });
      } }, K.copy.revoke),
      h('button', { type: 'button', class: 'ak-btn ak-btn-text', 'data-action': 'cancel-revoke', onclick: function () {
        K.data.set({ confirming: null });
      } }, K.copy.keep)
    ];
  }

  /** The single revoke button of a token. */
  function revokeButton(token) {
    return [h('button', { type: 'button', class: 'ak-btn ak-btn-text', 'data-action': 'revoke', 'aria-label': K.copy.revokeLabel(token.name), onclick: function () {
      K.data.set({ confirming: token.id });
    } }, K.copy.revoke)];
  }

  function tokenRow(token) {
    var actions = K.data.state.confirming === token.id ? confirmButtons(token) : revokeButton(token);
    return h('li', { class: 'ak-row', 'data-token-id': token.id },
      h('div', { class: 'ak-row-grow' },
        h('p', { class: 'ak-row-title' }, token.name),
        h('p', { class: 'ak-row-sub' }, K.copy.detail(token, formatTime(token.lastUsedAt)))),
      h('div', { class: 'bj-actions' }, actions));
  }

  /** The token list, an empty note when there is none, or nothing while the first read is still on its way. */
  function list() {
    var tokens = K.data.state.tokens;
    if (!tokens) return null;
    return tokens.length
      ? h('ul', { class: 'bj-list ak-list', 'data-list': 'tokens' }, tokens.map(tokenRow))
      : h('div', { class: 'ak-empty', 'data-state': 'no-tokens' }, K.copy.empty);
  }

  K.rows = { freshPanel: freshPanel, list: list };
})();
