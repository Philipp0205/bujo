/*
 * The card that picks where an other page of a migration files: Daily (with its day), Monthly (with its month), Future, or one of the person's
 * collections. The log kinds come from scan/kinds.js (the same choices as the type picker), the collections from the collection chooser the scan
 * already uses. A paper card on a veil like the collection chooser (a sheet would replace the migrate sheet under it). A tap on the veil, or
 * Cancel, closes it with no pick. Needs ak-dom.js, scan/copy.js, scan/kinds.js, scan/model.js, pages/model.js, dates.js and collections/chooser.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.scan = L.scan || {};

  var MONTHS_BACK = 1;
  var MONTHS_SHOWN = 14;

  var overlay = null;

  /** Closes the card, if it is open. */
  function close() {
    if (overlay) overlay.remove();
    overlay = null;
  }

  /** The months the Monthly choice offers: last month and the year ahead, plus the month the page holds. */
  function monthChoices(current) {
    var first = L.pages.model.shiftMonth(L.pages.model.monthOf(L.dates.todayIso()), -MONTHS_BACK);
    var months = [];
    for (var step = 0; step < MONTHS_SHOWN; step += 1) months.push(L.pages.model.shiftMonth(first, step));
    if (current && months.indexOf(current) < 0) months.push(current);
    return months.sort();
  }

  /** A choice of the card as a button. */
  function choice(label, field, onclick) {
    return h('button', { class: 'collection-choice', type: 'button', 'data-field': field, onclick: onclick }, h('span', { class: 'collection-choice-name' }, label));
  }

  /** The field under the choices for Daily (a date) or Monthly (a month), with the Use button that picks it. */
  function fieldFor(sub, page, onUse) {
    var copy = L.copy.scan.migrate.place;
    var input;
    if (sub === 'daily') {
      input = h('input', { class: 'scan-place', type: 'date', 'aria-label': copy.day, 'data-field': 'place-date', value: page.state.date });
    } else {
      input = h('select', { class: 'scan-place scan-place-month', 'aria-label': copy.month, 'data-field': 'place-month' },
        monthChoices(page.state.month).map(function (month) { return h('option', { value: month }, L.copy.scan.review.monthLabel(month)); }));
      input.value = page.state.month;
    }
    var use = h('button', { class: 'collection-choice', type: 'button', 'data-field': 'place-use', onclick: function () { if (input.value) onUse(input.value); } }, h('span', { class: 'collection-choice-name' }, copy.use));
    return h('div', { class: 'scan-mplace-field', 'data-testid': 'migrate-place-field' }, input, use);
  }

  /** Opens the card for a page. onPick(place) runs with { kind, date | month | collection } once a place is chosen. */
  function open(page, onPick) {
    var copy = L.copy.scan.migrate.place;
    var slot = h('div', { class: 'scan-mplace-slot' });
    var picked = function (place) { close(); onPick(place); };
    var choices = L.scan.kinds.subs('log').map(function (item) {
      return choice(item.label, 'place-' + item.sub, function () {
        if (item.sub === 'future') { picked({ kind: 'future' }); return; }
        slot.replaceChildren(fieldFor(item.sub, page, function (value) { picked(item.sub === 'daily' ? { kind: 'daily', date: value } : { kind: 'month-task', month: value }); }));
      });
    });
    if (L.scan.kinds.types().indexOf('collection') >= 0) {
      choices.push(choice(copy.collection, 'place-collection', function () {
        close();
        L.collections.chooser.askExisting(function (collection) { onPick({ kind: 'collection', collection: { id: collection.id, name: collection.name } }); });
      }));
    }
    var cancel = h('button', { class: 'collection-leave', type: 'button', 'data-field': 'place-cancel', onclick: close }, copy.cancel);
    close();
    overlay = h('div', { class: 'move-overlay collection-overlay', 'data-testid': 'migrate-place-overlay', onclick: function (event) { if (event.target === overlay) close(); } },
      h('div', { class: 'move-chooser collection-chooser', role: 'dialog', 'aria-label': copy.title, 'data-testid': 'migrate-place' },
        [h('p', { class: 'collection-title' }, copy.title)].concat(choices, [slot, cancel])));
    document.body.appendChild(overlay);
  }

  L.scan.migratePlace = { open: open, close: close };
})();
