/*
 * Render functions of the daily log: header, the entries of a day, ink cards. They build nodes and call back, they never fetch.
 * Rows are read-only: the paper is where entries change, the app learns of it through a scan. Only two rows can be tapped: a note
 * with a body (opens the note sheet) and an entry whose sync failed (opens the retry sheet).
 * actions: openNote(entry), openSync(entry), rescan(date).
 * Needs ak-dom.js, copy.js, dates.js, glyph.js, days.js, note/model.js, paper/recent.js and paper/view.js (the row mark and the header button).
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};

  /** The page header: the italic title of the view and the Settings link. The Scan button lives in the tab bar. */
  function header(title) {
    return h('div', { class: 'paper-head' }, h('h1', null, title || L.copy.title), BujoNav.tabs.settingsLink());
  }

  /** The "Today" mark next to the date of today. Its pen underline is drawn by the ink decorator. */
  function todayMark() {
    return h('span', { class: 'today', 'data-testid': 'today-mark' }, L.copy.today);
  }

  /** The inked words after a title: tags, time, "not synced", then the sync dot (local or failed only) and the not-on-paper page mark. Null when there is nothing to show. */
  function pills(entry, off) {
    var items = L.days.entryPills(entry).map(L.glyph.pill);
    var marks = [L.days.showsMark(entry) ? L.glyph.syncMark(entry.sync) : null, off ? L.paper.view.rowMark() : null].filter(Boolean);
    if (!items.length && !marks.length) return null;
    var last = items.pop();
    return h('span', { class: 'paper-meta' }, spaced(items), ' ', h('span', { class: 'paper-tail' }, last || null, spaced(marks)));
  }

  /** A plain space before each word, so the words can wrap onto the next line one by one (margins give no break). */
  function spaced(words) {
    return words.reduce(function (parts, word) { return parts.concat(' ', word); }, []);
  }

  /** The symbol column: the labelled bullet of the entry. A plain glyph, never a control. */
  function symbol(entry) {
    var kind = L.ink.bulletModel.kindOf(entry);
    return h('span', { class: 'paper-sym', 'aria-label': L.copy.bulletName(kind), role: 'img' }, L.ink.bullet.node(kind, entry.id));
  }

  /** What a tap on a row opens, or null: a note with a body opens the note sheet, a failed sync opens the retry sheet. Every other row does nothing. */
  function openerOf(entry, actions) {
    if (L.note.model.isNote(entry)) return function () { actions.openNote(entry); };
    if (entry.sync === 'error') return function () { actions.openSync(entry); };
    return null;
  }

  /** The title with its inked words: a button for the two rows that open something, plain text for every other row. */
  function rowBody(entry, off, open) {
    var body = h('span', { class: 'paper-body' }, h('span', { class: 'paper-title' }, entry.title), pills(entry, off));
    if (!open) return h('div', { class: 'paper-open' }, body);
    return h('button', { class: 'paper-open', type: 'button', 'data-action': 'open-entry', onclick: open }, body);
  }

  /** The handwritten * in the margin before the bullet of an important entry, or null. It is a drawing only and takes no touches. */
  function star(entry) {
    if (!entry.important) return null;
    return h('span', { class: 'paper-star', 'data-testid': 'important-star', role: 'img', 'aria-label': L.copy.important.mark }, '*');
  }

  /** One entry as a row: the bullet, the title and the inked words. It has no controls of its own. */
  function entryRow(entry, actions, indent, today) {
    return h('div', {
      class: 'paper-row',
      'data-id': entry.id,
      'data-type': entry.type,
      'data-horizon': entry.horizon || 'day',
      'data-sync': entry.sync,
      'data-on-paper': entry.onPaper ? 'true' : 'false',
      'data-origin': entry.origin === 'scan' ? 'scan' : 'app',
      'data-important': entry.important ? 'true' : null,
      'data-agent': entry.agent ? 'true' : null,
      'data-indent': String(indent),
      'data-page': entry.page == null ? null : String(entry.page)
    },
      star(entry),
      symbol(entry),
      h('div', { class: 'capture-row-body' },
        rowBody(entry, L.paper.recent.shows(entry, today), openerOf(entry, actions)),
        !entry.onPaper && actions.changed ? L.capture.actions(entry, actions.changed) : null));
  }

  /** One card: the entry on top, its nested entries inside the same card, each with its own pen outline (drawn by the ink decorator). */
  function entryCard(card, actions, today) {
    return h('article', { class: 'entry-card' },
      entryRow(card.entry, actions, 0, today),
      card.children.map(function (child) {
        return h('div', { class: 'card-child' }, entryRow(child, actions, 1, today));
      }));
  }

  /**
   * What a move left on a page: a muted row with the ">" or "<" glyph and the title as it was. It is no entry: no id, no tap,
   * and it has no sync state.
   */
  function traceRow(trace) {
    return h('div', {
      class: 'paper-row paper-trace', 'data-type': trace.type, 'data-horizon': trace.horizon || 'day', 'data-testid': 'trace-row', 'data-trace': trace.type, 'data-entry': trace.entryId
    },
      h('span', { class: 'paper-sym', 'aria-label': L.copy.move.traceLabel[trace.type], role: 'img' }, L.ink.bullet.node(trace.type, trace.id)),
      h('span', { class: 'paper-body' }, h('span', { class: 'paper-title' }, trace.title)));
  }

  /** The traces of a page as quiet rows after its cards. Null when there are none. */
  function traceList(traces) {
    return traces.length ? h('div', { class: 'paper-traces' }, traces.map(traceRow)) : null;
  }

  /** The quiet line under a page that is on paper: scans that page again, so its entries are updated instead of repeated. */
  function rescanLink(onOpen) {
    return h('button', { class: 'paper-migrate', type: 'button', 'data-action': 'rescan-page', 'data-testid': 'rescan-page', onclick: onOpen },
      h('span', { class: 'paper-migrate-text' }, L.copy.paperPage.scanAgain));
  }

  /** The quiet break where the next physical page of the day starts: a dashed ink line with the page number. It is a drawing only and takes no touches. */
  function pageBreak(page) {
    var text = L.copy.paperPage.break(page);
    return h('div', { class: 'page-break', 'data-testid': 'page-break', 'data-page': String(page), role: 'separator', 'aria-label': text },
      h('span', { class: 'page-break-text' }, text));
  }

  /** One card of a day, with the page break above it when it is the first line of a later physical page. */
  function dayCard(card, actions, today) {
    return [card.startsPage ? pageBreak(card.startsPage) : null, entryCard(card, actions, today)];
  }

  /** The entries of one day: a card per top-level entry, the traces of moves, then the rescan link when the day is on paper, and the sticky note on Today. The date heading is on the page's date row. */
  function dayPage(date, entries, actions, today) {
    var dayEntries = L.days.dayEntries(entries, date);
    var onPaper = dayEntries.some(function (entry) { return entry.onPaper; });
    return h('section', { class: 'paper-day-group', 'data-date': date },
      L.days.cardsOf(dayEntries).map(function (card) { return dayCard(card, actions, today); }),
      traceList(L.days.tracesOf(entries, 'day', date)),
      onPaper ? rescanLink(function () { actions.rescan(date); }) : null,
      date === today && actions.sticky ? actions.sticky() : null);
  }

  /** The next day title on a paper page that holds several days: a handwritten heading above that day's entries. A drawing only. */
  function dayTitle(date) {
    return h('h3', { class: 'paper-day-title', 'data-testid': 'day-title', 'data-date': date }, L.dates.dayHeading(date));
  }

  /**
   * The days of one paper page, in paper order: the first day's entries (its title is the page heading), then each next day title with its entries.
   * A day that shares its page with no other is the plain day page, as it always was.
   */
  function sharedPage(dates, entries, actions, today) {
    if (dates.length < 2) return dayPage(dates[0], entries, actions, today);
    return h('div', { class: 'paper-shared', 'data-testid': 'shared-page' }, dates.map(function (date, at) {
      return [at === 0 ? null : dayTitle(date), dayPage(date, entries, actions, today)];
    }));
  }

  /** The quiet line above the days while the device is offline. */
  function offlineHint() {
    return h('p', { class: 'paper-hint', 'data-testid': 'offline-hint', role: 'status' }, L.copy.offline.hint);
  }

  /** A quiet line for loading, with a retry button after a failed load. */
  function stateNote(kind, onRetry) {
    var text = kind === 'error' ? L.copy.loadFailed : L.copy.loading;
    var note = h('p', { class: 'paper-state', 'data-state': kind, role: kind === 'error' ? 'alert' : 'status' }, text);
    if (kind !== 'error') return note;
    return h('div', null, note,
      h('button', { class: 'paper-link', type: 'button', 'data-action': 'retry', onclick: onRetry }, L.copy.retry));
  }

  L.view = { header: header, todayMark: todayMark, dayPage: dayPage, sharedPage: sharedPage, stateNote: stateNote, offlineHint: offlineHint, entryCard: entryCard, traceList: traceList };
})();
