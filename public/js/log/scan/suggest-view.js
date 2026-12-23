/*
 * The suggested-match block of a review row: 'same as "..."?' with Confirm, Pick another and New, or 'Which one?' with the
 * open tasks to pick from. Needs ak-dom.js, scan/copy.js and scan/suggest.js. Its look is in log-scan.css.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.scan = L.scan || {};

  /** A small text action of the block. */
  function action(label, field, onclick) {
    return h('button', { class: 'scan-suggest-action', type: 'button', 'data-field': field, onclick: onclick }, label);
  }

  /** One open task of the list: its title and day (or the `side` text given instead of the day), a tap confirms it. */
  function option(candidate, onPick, side) {
    var copy = L.copy.scan.review.suggest;
    var aside = side === undefined ? copy.dated(candidate.date) : side;
    return h('li', { class: 'scan-suggest-item' },
      h('button', { class: 'scan-suggest-option', type: 'button', 'data-field': 'suggest-option', 'data-id': candidate.entryId, 'aria-label': candidate.title + ', ' + aside, onclick: function () { onPick(candidate.entryId); } },
        h('span', { class: 'scan-suggest-title' }, candidate.title),
        h('span', { class: 'scan-suggest-date' }, aside)));
  }

  /** The block of one row. onChange(true) asks the server again (a confirmed or dismissed suggestion changes the row). Returns its node and show(). */
  function build(item, onChange) {
    var copy = L.copy.scan.review.suggest;
    var suggest = L.scan.suggest;
    var question = h('p', { class: 'scan-suggest-q', 'data-testid': 'scan-suggest-q' });
    var confirm = action(copy.confirm, 'suggest-confirm', function () { suggest.confirm(item, item.suggestion.entryId); onChange(true); });
    var pick = action(copy.pick, 'suggest-pick', function () { suggest.pick(item); onChange(false); });
    var keepNew = action(copy.keepNew, 'suggest-new', function () { suggest.keepNew(item); onChange(false); });
    var list = h('ul', { class: 'scan-suggest-list', 'aria-label': copy.list, 'data-testid': 'scan-suggest-list' });
    var node = h('div', { class: 'scan-suggest', role: 'group', 'aria-label': copy.group, 'data-testid': 'scan-suggest' },
      question, h('div', { class: 'scan-suggest-actions' }, confirm, pick, keepNew), list);

    function show() {
      var state = suggest.stateOf(item);
      node.hidden = state === 'none';
      node.setAttribute('data-state', state);
      if (state === 'none') return;
      question.textContent = state === 'suggest' ? copy.same(item.suggestion.title) : copy.which;
      confirm.hidden = pick.hidden = state !== 'suggest';
      keepNew.textContent = state === 'ambiguous' || state === 'picking' ? copy.skipMatch : copy.keepNew;
      list.hidden = !suggest.listOpen(state);
      list.replaceChildren.apply(list, list.hidden ? [] : item.candidates.map(function (candidate) {
        return option(candidate, function (id) { suggest.confirm(item, id); onChange(true); });
      }));
    }
    return { node: node, show: show };
  }

  L.scan.suggestView = { build: build, option: option };
})();
