/*
 * The snooze choice of a log reminder: "Next month" (the 1st of next month) or "Pick a date" (a native date field, tomorrow to 90 days
 * ahead, confirmed with a dock button). A day outside the bounds is refused with a short message, never clamped. It builds nodes and calls
 * back with the chosen day; it stores nothing. Needs ak-dom.js, copy.js and remind/snooze.js.
 * options: today, onPick(day).
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.remind = L.remind || {};

  /** The date field row: the native input within the bounds and the inline message. Hidden until "Pick a date". */
  function pickRow(options) {
    var words = L.copy.remind.snooze;
    var snooze = L.remind.snooze;
    var input = h('input', {
      class: 'remind-date', type: 'date', name: 'remind-date', 'aria-label': words.dateLabel, 'data-testid': 'remind-date',
      min: snooze.earliest(options.today), max: snooze.latest(options.today)
    });
    var message = h('p', { class: 'remind-error', role: 'alert', hidden: true, 'data-testid': 'remind-date-error' }, words.outOfRange);
    input.addEventListener('input', function () { message.hidden = true; });
    var row = h('div', { class: 'remind-pick', hidden: true, 'data-testid': 'remind-pick' }, input, message);
    row.input = input;
    row.message = message;
    return row;
  }

  /** The confirm button: takes the picked day when it is within the bounds, else shows the inline message. */
  function confirmButton(row, options) {
    return h('button', { class: 'ak-btn', type: 'button', hidden: true, 'data-testid': 'remind-date-confirm', onclick: function () {
      if (L.remind.snooze.inBounds(row.input.value, options.today)) options.onPick(row.input.value);
      else row.message.hidden = false;
    } }, L.copy.remind.snooze.confirm);
  }

  /** The choice: the text and date row for the sheet body, and the two buttons for its dock. */
  function build(options) {
    var words = L.copy.remind.snooze;
    var row = pickRow(options);
    var next = h('button', { class: 'ak-btn', type: 'button', 'data-testid': 'remind-next-month', onclick: function () { options.onPick(L.remind.snooze.nextMonth(options.today)); } }, words.nextMonth);
    var confirm = confirmButton(row, options);
    var pick = h('button', { class: 'ak-btn ak-btn-quiet', type: 'button', 'data-testid': 'remind-pick-date', onclick: function () {
      row.hidden = false;
      confirm.hidden = false;
      pick.hidden = true;
      row.input.focus();
    } }, words.pick);
    return {
      body: [h('p', { class: 'remind-text', 'data-testid': 'remind-snooze' }, words.prompt), row],
      dock: [next, confirm, pick]
    };
  }

  L.remind.snoozeView = { build: build };
})();
