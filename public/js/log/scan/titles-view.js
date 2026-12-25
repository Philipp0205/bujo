/*
 * The day title headings of a daily scan review: a handwritten heading between the lines for each later day title of the page, like the
 * paper page. Tap one to change that day (a date input laid over it); the lines under it move with it. Needs ak-dom.js, scan/copy.js, scan/titles.js and dates.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.scan = L.scan || {};

  /** One heading for a later day title. onPick() runs after the person picked another day. refresh() redraws it from the state. */
  function heading(state, title, onPick) {
    var day = h('span', { class: 'scan-title-day', 'data-testid': 'scan-title-day' });
    var input = h('input', { class: 'scan-title-input', type: 'date', 'aria-label': L.copy.scan.review.goes.titleLabel, 'data-field': 'title-date', value: title.date });
    input.addEventListener('change', function () {
      if (!input.value) return;
      L.scan.titles.setDate(state, title.id, input.value);
      onPick();
    });
    var node = h('label', { class: 'scan-title', 'data-testid': 'scan-title', 'data-title': title.id }, day, input);
    return {
      node: node,
      refresh: function () {
        day.textContent = L.dates.dayHeading(title.date);
        input.value = title.date;
      }
    };
  }

  L.scan.titlesView = { heading: heading };
})();
