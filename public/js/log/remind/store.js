/*
 * The log reminders' memory, kept on this device only (localStorage). The monthly-log nudge after a migration shows at most once a
 * day, the future-log nudge at most once a calendar month. Each stores the day (YYYY-MM-DD) or month (YYYY-MM) it was dismissed on.
 * A snooze is a third value per reminder: one day (YYYY-MM-DD, at most 90 days ahead, see snooze.js). While today is before it the nudge
 * stays away; on that day or later it is due once, and the snooze is cleared as it shows, so it never repeats by itself.
 * A blocked storage never throws: nothing is remembered, so the nudge simply shows again. No DOM, no fetch. Needs remind/snooze.js.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.remind = L.remind || {};

  var MONTHLY_KEY = 'bujo-remind-month';
  var FUTURE_KEY = 'bujo-remind-future';
  var MONTHLY_SNOOZE_KEY = 'bujo-remind-month-snooze';
  var FUTURE_SNOOZE_KEY = 'bujo-remind-future-snooze';

  /** The stored value of a key, or '' when there is none or storage is blocked. */
  function read(key) {
    try { return window.localStorage.getItem(key) || ''; } catch (e) { return ''; }
  }

  /** Keeps a value on this device. Blocked storage is ignored. */
  function write(key, value) {
    try { window.localStorage.setItem(key, value); } catch (e) { /* the nudge will just show again */ }
  }

  /** The month (YYYY-MM) of a day (YYYY-MM-DD). */
  function monthOf(today) {
    return String(today).slice(0, 7);
  }

  /** Forgets a stored value. Blocked storage is ignored. */
  function clear(key) {
    try { window.localStorage.removeItem(key); } catch (e) { /* nothing was kept */ }
  }

  /** True while a snooze holds the reminder back: one is stored and its day has not come. */
  function snoozed(key, today) {
    var day = read(key);
    return !!day && !L.remind.snooze.isDue(day, today);
  }

  /** True when the monthly-log nudge may show: not snoozed, and not dismissed today. A snooze that has come due decides alone. */
  function monthlyDue(today) {
    var day = read(MONTHLY_SNOOZE_KEY);
    if (day) return !snoozed(MONTHLY_SNOOZE_KEY, today);
    return read(MONTHLY_KEY) !== today;
  }

  /** True when the future-log nudge may show: not snoozed, and not dismissed in this calendar month. A snooze that has come due decides alone. */
  function futureDue(today) {
    var day = read(FUTURE_SNOOZE_KEY);
    if (day) return !snoozed(FUTURE_SNOOZE_KEY, today);
    return read(FUTURE_KEY) !== monthOf(today);
  }

  /** Records that the monthly-log nudge is done for today. */
  function dismissMonthly(today) {
    write(MONTHLY_KEY, today);
  }

  /** Records that the future-log nudge is done for this month. */
  function dismissFuture(today) {
    write(FUTURE_KEY, monthOf(today));
  }

  /** Postpones the monthly-log nudge to a day within the bounds. Returns false, storing nothing, for a day outside them. */
  function snoozeMonthly(today, day) {
    if (!L.remind.snooze.inBounds(day, today)) return false;
    write(MONTHLY_SNOOZE_KEY, day);
    dismissMonthly(today);
    return true;
  }

  /** Postpones the future-log nudge to a day within the bounds. Returns false, storing nothing, for a day outside them. */
  function snoozeFuture(today, day) {
    if (!L.remind.snooze.inBounds(day, today)) return false;
    write(FUTURE_SNOOZE_KEY, day);
    dismissFuture(today);
    return true;
  }

  /** The monthly-log nudge is on screen: a snooze that brought it back is used up. */
  function shownMonthly() {
    clear(MONTHLY_SNOOZE_KEY);
  }

  /** The future-log nudge is on screen: a snooze that brought it back is used up. */
  function shownFuture() {
    clear(FUTURE_SNOOZE_KEY);
  }

  L.remind.store = {
    monthlyDue: monthlyDue, futureDue: futureDue, dismissMonthly: dismissMonthly, dismissFuture: dismissFuture,
    snoozeMonthly: snoozeMonthly, snoozeFuture: snoozeFuture, shownMonthly: shownMonthly, shownFuture: shownFuture
  };
})();
