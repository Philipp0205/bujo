/*
 * Render functions of the Open tab: the title, the groups by age and a row (bullet, title, where it is written, a Close button with its
 * confirm). They build nodes and call back through state.onAsk, onKeep and onClose. Needs ak-dom.js, log/copy.js, log/dates.js, log/ink/bullet*.js, open/copy.js, open/model.js
 * and nav/tabs.js (the Settings link).
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var O = window.BujoOpen = window.BujoOpen || {};
  var L = window.BujoLog;

  /** The words at the right of a row: "Inbox" while not on paper, else the notebook page ("p. 12") or, when no page number is known, the day ("Sat 14.11"). */
  function placeText(place) {
    if (place.inbox) return O.copy.inbox;
    return place.number > 0 ? O.copy.pageMark(place.number) : L.dates.weekdayShort(place.date) + ' ' + place.date.slice(8, 10) + '.' + place.date.slice(5, 7);
  }

  /** A small underlined text button with a 44px tap target. */
  function action(text, testid, onclick, label) {
    return h('button', { class: 'open-action', type: 'button', 'data-testid': testid, 'aria-label': label || text, onclick: onclick }, text);
  }

  /** The right edge of a row: where it stands and a Close button, or, once Close is tapped, the question with Close and Keep. */
  function trailing(entry, place, state) {
    if (state.confirming === entry.id) {
      return h('span', { class: 'open-confirm', role: 'group', 'aria-label': O.copy.confirm },
        h('span', { class: 'open-ask' }, O.copy.confirm),
        action(O.copy.close, 'open-close-confirm', function () { state.onClose(entry); }, O.copy.closeLabel(entry.title)),
        action(O.copy.keep, 'open-close-keep', function () { state.onKeep(); }));
    }
    return h('span', { class: 'open-end' },
      h('span', { class: 'open-place', 'data-testid': 'open-place', 'data-place': place.inbox ? 'inbox' : 'page' }, placeText(place)),
      action(O.copy.close, 'open-close', function () { state.onAsk(entry.id); }, O.copy.closeLabel(entry.title)));
  }

  /** One open entry as a row: the bullet, the title, where it stands and the way to close it. */
  function row(entry, state) {
    var kind = L.ink.bulletModel.kindOf(entry);
    var place = O.model.placeOf(entry, state.numberOfDay);
    return h('div', { class: 'todo-row open-row', 'data-id': entry.id, 'data-type': entry.type, 'data-testid': 'open-row' },
      h('span', { class: 'paper-sym', role: 'img', 'aria-label': L.copy.bulletName(kind) }, L.ink.bullet.node(kind, entry.id)),
      h('span', { class: 'paper-body' }, h('span', { class: 'paper-title' }, entry.title)),
      trailing(entry, place, state));
  }

  /** A group: its heading and its rows. */
  function group(item, state) {
    return h('section', { class: 'todo-day open-group', 'data-group': item.key, 'data-testid': 'open-group' },
      h('h3', { class: 'todo-day-head' }, O.copy.groups[item.key]),
      item.entries.map(function (entry) { return row(entry, state); }));
  }

  /** A quiet line: the loading note, the failure with a retry, the offline note, or the empty state. */
  function note(kind, onRetry) {
    var text = { loading: O.copy.loading, error: O.copy.failed, offline: O.copy.offline, empty: O.copy.empty }[kind];
    var retry = kind === 'error' ? h('button', { class: 'paper-link', type: 'button', onclick: onRetry }, O.copy.retry) : null;
    return h('p', { class: 'todo-note', 'data-state': kind, role: kind === 'error' ? 'alert' : 'status' }, text, retry ? ' ' : null, retry);
  }

  /** The body for a state: { status, entries, today, numberOfDay, confirming, onRetry, onAsk, onKeep, onClose }. */
  function body(state) {
    if (state.status !== 'ready') return note(state.status, state.onRetry);
    if (!state.entries.length) return note('empty');
    return O.model.groups(state.entries, state.today).map(function (item) { return group(item, state); });
  }

  /** The whole tab: the italic title with the Settings link, then the page. */
  function page(state) {
    var count = state.status === 'ready' && state.entries.length ? O.copy.sub(state.entries.length) : null;
    return [
      h('div', { class: 'paper-head' }, h('h1', { 'data-testid': 'open-title' }, O.copy.title), BujoNav.tabs.settingsLink()),
      L.capture.navigation(),
      h('div', { class: 'paper-page', 'data-testid': 'open-page' }, count ? h('p', { class: 'inbox-sub', 'data-testid': 'open-sub' }, count) : null, body(state))
    ];
  }

  O.view = { page: page };
})();
