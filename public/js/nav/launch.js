/*
 * The cold start rule: an installed app (home screen icon) that is restored on the address of the Open or Journal tab opens on the Inbox
 * instead, because most visits start with something to jot down. iOS and Android can reopen the last address of the app, not its start_url.
 * Only a plain tab address in the first document load of a session (sessionStorage marker) is changed, and only in the installed app, so
 * a browser tab, a reload, a deep link (?day=, ?scan=, ?review=, ?view=, ?month=) and the sign-in fragment (#t=) keep their address.
 * decide() is pure; apply() is the DOM side that router.boot() calls once, before it reads the address. Needs nav/tabs.js.
 */
(function () {
  'use strict';

  var N = window.BujoNav = window.BujoNav || {};

  var MARKER = 'bujo-nav:session';

  /** What tab a cold start should begin on: 'inbox' for a plain tab address of the installed app, null to leave things as they are. */
  function decide(input) {
    if (!input.standalone || !input.coldStart || input.search || input.hash) return null;
    var path = input.pathname.replace(/\/+$/, '') || '/';
    var plain = [N.tabs.PATHS.inbox, N.tabs.PATHS.open, N.tabs.PATHS.journal];
    return plain.indexOf(path) >= 0 ? 'inbox' : null;
  }

  /** True in the installed app: iOS navigator.standalone or a standalone display mode (Android, desktop). A browser tab is never installed. */
  function isInstalled() {
    return window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  }

  /** True for the first document load of this session. It sets the marker as it goes. Blocked storage counts as not a cold start. */
  function claimColdStart() {
    try {
      if (window.sessionStorage.getItem(MARKER)) return false;
      window.sessionStorage.setItem(MARKER, '1');
      return true;
    } catch (e) {
      return false;
    }
  }

  /** Applies the rule to this load: the address becomes the Inbox's (replaceState, so Back does not return to the old tab). True if it changed. */
  function apply() {
    var loc = window.location;
    var coldStart = claimColdStart();
    var tab = decide({ standalone: isInstalled(), coldStart: coldStart, pathname: loc.pathname, search: loc.search, hash: loc.hash });
    if (tab !== 'inbox' || loc.pathname === N.tabs.PATHS.inbox) return false;
    window.history.replaceState(window.history.state, '', N.tabs.PATHS.inbox);
    return true;
  }

  N.launch = { decide: decide, apply: apply };
})();
