/*
 * Agent token copy: every string of the token section on the settings page, in one place. Plain JS, no build step.
 */
(function () {
  'use strict';

  var K = window.BujoTokens = window.BujoTokens || {};

  K.copy = {
    title: 'Agent tokens',
    hint: 'A token lets a script or an AI agent use /api/v1 and /mcp. A read token cannot change anything. A token can never manage tokens.',
    nameLabel: 'Name',
    namePlaceholder: 'For example: Claude',
    accessLabel: 'Access',
    scopeGroup: 'Scope',
    scopes: { read: 'Read only', write: 'Read and write' },
    create: 'Create token',
    empty: 'No agent tokens yet.',
    never: 'never',
    fresh: function (name, scope) { return 'Token for ' + name + ' (' + scope + '). Copy it now. It is not shown again.'; },
    copy: 'Copy token',
    copied: 'Copied',
    copyFailed: 'Could not copy. Select the token and copy it by hand.',
    done: 'Done',
    revoke: 'Revoke',
    revokeLabel: function (name) { return 'Revoke ' + name; },
    keep: 'Keep',
    revoked: 'Token revoked',
    detail: function (token, last) { return token.tokenPrefix + '... , ' + token.scope + ', last used ' + last; }
  };
})();
