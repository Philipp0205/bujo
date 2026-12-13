/*
 * Starts the app once every tab script has registered with the router: the install banner, the tabs, and the what's-new sheet for entries
 * the person has not seen yet. A link that names a place or a scan (?day=, ?view=, ?scan=, ?review=) waits for the next visit with the sheet,
 * so it does not cover what the link opened. Loaded last on index.html.
 */
(function () {
  'use strict';

  var linked = /[?&](scan|review|day|view)=/.test(window.location.search);

  // The on/off switches of the removed Plugins page: nothing reads them, so drop the key once.
  try { window.localStorage.removeItem('bujo.plugins.enabled'); } catch (e) { /* a blocked store has nothing to drop */ }

  AppKit.installPrompt.init({ appName: 'bujo', iconUrl: '/icons/icon-192.png' });
  window.BujoNav.router.boot();
  if (linked) window.BujoLog.main.arm(true);
  else window.BujoWhatsNew.boot.showUnseen(function () { window.BujoLog.main.arm(false); });
})();
