/*
 * The "goes to" box at the top of the scan review (mock 04): the page kind, the day with its year, the notebook page number and, when
 * something looks off, a warning, so the person sees where the lines will land before they apply. A view only: the rules are in scan/where.js.
 * Needs ak-dom.js, scan/copy.js, scan/model.js, scan/titles.js, scan/where.js and dates.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.scan = L.scan || {};

  /** The page a review files on, in words: the day with its year (every day when the page has several day titles), the future log, or the month. */
  function placeText(state) {
    var copy = L.copy.scan.review;
    if (state.kind === 'daily') return copy.goes.days(L.scan.titles.daysOf(state).map(L.dates.dateWithYear));
    return state.kind === 'future' ? copy.futureSubject : copy.monthLabel(state.month);
  }

  /** The words of one far day: how far it is, led by the day when the page holds several days. */
  function farText(state, far) {
    var copy = L.copy.scan.review.goes;
    var text = far.days < 0 ? copy.farBack(-far.days) : copy.farAhead(far.days);
    return L.scan.titles.daysOf(state).length > 1 ? copy.farDay(L.dates.dateWithYear(far.date), text) : text;
  }

  /** The warning words for a review: each far day and a page number that does not fit, joined. Empty when all is well. */
  function warningText(state) {
    var copy = L.copy.scan.review.goes;
    var off = L.scan.where.pageOff(state);
    var parts = L.scan.where.farDays(state).map(function (far) { return farText(state, far); });
    if (off) parts.push(copy.pageOff(off.last));
    return parts.join(' ');
  }

  /** The box. onChange() takes the person to the controls that change the page. refresh() redraws it from the state. */
  function build(state, onChange) {
    var copy = L.copy.scan.review.goes;
    var label = h('div', { class: 'scan-goes-label', 'data-testid': 'scan-goes-kind' });
    var date = h('span', { class: 'scan-goes-date', 'data-testid': 'scan-goes-date' });
    var page = h('span', { class: 'scan-goes-page', 'data-testid': 'scan-goes-page' });
    var change = h('button', { class: 'scan-goes-change', type: 'button', 'data-testid': 'scan-goes-change', 'aria-label': copy.changeLabel, onclick: onChange }, copy.change);
    var warning = h('p', { class: 'scan-goes-warning', 'data-testid': 'scan-goes-warning', role: 'alert' });
    var node = h('div', { class: 'scan-goes', 'data-testid': 'scan-goes' }, label, h('div', { class: 'scan-goes-big' }, date, page, change), warning);
    return {
      node: node,
      refresh: function () {
        var number = L.scan.model.paperNumberOf(state).value;
        var text = warningText(state);
        label.textContent = copy.label(state.kind);
        date.textContent = placeText(state);
        page.textContent = number === null ? copy.noPage : copy.page(number);
        warning.textContent = text;
        warning.hidden = text === '';
        node.setAttribute('data-warn', text === '' ? 'false' : 'true');
      }
    };
  }

  L.scan.goes = { build: build, placeText: placeText };
})();
