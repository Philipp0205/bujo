/*
 * Tells a failed call that never reached the server (the device is offline) from one the server answered. No DOM, no fetch, no words.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};

  /** True when a failed call never reached the server (a rejected fetch, or the device says it is offline). A server answer is not one. */
  function isNetworkMiss(error, online) {
    if (online === false) return true;
    return !!error && !error.status && error.name === 'TypeError' && /fetch|network|load failed/i.test(error.message || '');
  }

  L.offline = { isNetworkMiss: isNetworkMiss };
})();
