/*
 * The move chooser: the compact paper card that opens when the type marker is set to Moved (>) or Scheduled (<).
 * Moved (>) asks where the entry goes on: the next monthly log, or a collection (which hands over to the collection chooser).
 * Scheduled (<) asks for the future-log month, and, optionally, a date. "Move to tomorrow" is not here: it is its own action.
 * It lives in the edit sheet like the type chooser, so a press on it keeps the title focused, or, with spec.overlay, on a paper
 * overlay over the log (a row swipe, no sheet). It builds nodes and calls back, it never changes a line.
 * Needs ak-dom.js, copy.js, glyph.js, edit-sheet.js and move/model.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.move = L.move || {};

  var node = null;
  var overlay = null;

  /** One choice: a labelled button for a place (key is its data-dest). */
  function option(label, key, selected, onPick) {
    return h('button', {
      class: 'move-option', type: 'button', 'data-dest': key, 'aria-pressed': key === selected ? 'true' : 'false', onclick: onPick
    }, label);
  }

  /** The optional date row of a schedule: a native date field, so the phone shows its own calendar. A chosen day is a pick. */
  function dayField(choices, selected, onPick) {
    var input = h('input', {
      class: 'move-date', type: 'date', name: 'move-date', 'aria-label': L.copy.move.pickDayLabel, 'data-testid': 'move-date',
      min: choices.minDay, value: selected && selected.indexOf('day:') === 0 ? selected.slice(4) : ''
    });
    input.addEventListener('change', function () { if (input.value) onPick(L.move.model.dayPlace(input.value)); });
    return h('label', { class: 'move-option move-day' }, h('span', { class: 'move-day-label' }, L.copy.move.pickDay), input);
  }

  /** The choices of a migration: this month's log (the migration step only), the next monthly log (left out when the entry is in it) and, when asked for, a collection. */
  function migrateRow(spec) {
    var copy = L.copy.move;
    var row = h('div', { class: 'move-quick' });
    [['thisMonth', copy.thisMonthly], ['nextMonth', copy.nextMonthly]].forEach(function (pair) {
      var place = spec.choices[pair[0]];
      if (place) row.appendChild(option(pair[1], place.key, spec.selected, function () { spec.onPick(place); }));
    });
    if (spec.onCollection) row.appendChild(h('button', { class: 'move-option', type: 'button', 'data-testid': 'move-collection', onclick: spec.onCollection }, copy.collection));
    return row;
  }

  /** One chip of the months grid: the short month name (with the year when it is not this year's), the full name for a screen reader. */
  function chip(place, selected, today, onPick) {
    var month = place.key.slice(6);
    return h('button', {
      class: 'move-chip', type: 'button', 'data-dest': place.key, 'aria-pressed': place.key === selected ? 'true' : 'false',
      'aria-label': L.copy.move.monthLabel(month), onclick: function () { onPick(place); }
    }, L.copy.horizon.chip(month, today.slice(0, 4)));
  }

  /** The future-log months as a grid of chips. */
  function monthGrid(choices, selected, today, onPick) {
    return h('div', { class: 'move-months', role: 'group', 'aria-label': L.copy.move.futureHeading },
      choices.months.map(function (place) { return chip(place, selected, today, onPick); }));
  }

  /** The body of a schedule card: the future-log months, then the optional date. */
  function scheduleBody(spec) {
    return [
      h('p', { class: 'move-hint' }, L.copy.move.scheduleHint),
      monthGrid(spec.choices, spec.selected, spec.today, spec.onPick),
      h('div', { class: 'move-quick move-quick-one' }, dayField(spec.choices, spec.selected, spec.onPick))
    ];
  }

  /** Hosts the chooser on the log, for a closed row: a paper backdrop over the page, and a tap on it closes the chooser with no pick. */
  function host(card) {
    overlay = h('div', { class: 'move-overlay', 'data-testid': 'move-overlay', onclick: function (event) { if (event.target === overlay) close(); } }, card);
    document.body.appendChild(overlay);
  }

  /** True while the chooser is open. */
  function isOpen() {
    return node !== null;
  }

  /** Closes the chooser, if one is open (and the overlay that hosts it on the log). */
  function close() {
    if (overlay) overlay.remove();
    if (node) node.remove();
    node = null;
    overlay = null;
    var marker = document.querySelector('.type-marker');
    if (marker) marker.setAttribute('aria-expanded', 'false');
  }

  /**
   * Opens the chooser above the sheet. spec: kind ('migrate' or 'schedule'), choices (L.move.model.options), selected (the key of the
   * place the line is filed in already, or null), today, onPick(place), onCollection() (migrate only: the collection choice),
   * overlay (true to host it on the log, not in the sheet).
   */
  function open(spec) {
    close();
    var schedule = spec.kind === 'schedule';
    var title = schedule ? L.copy.move.scheduleTitle : L.copy.move.migrateTitle;
    node = h('div', {
      class: 'move-chooser', role: 'group', 'aria-label': L.copy.move.chooserLabel, 'data-testid': 'move-chooser', 'data-kind': spec.kind
    }, h('div', { class: 'move-heading' }, L.glyph.typeGlyph(L.move.model.KINDS[spec.kind]), h('span', null, title)),
    schedule ? scheduleBody(spec) : migrateRow(spec));
    if (spec.overlay) host(node);
    else L.inline.editSheet.element().appendChild(node);
    var marker = document.querySelector('.type-marker');
    if (marker) marker.setAttribute('aria-expanded', 'true');
  }

  L.move.chooser = { open: open, close: close, isOpen: isOpen };
})();
