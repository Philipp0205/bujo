/*
 * The migrate review sheet: one review for yesterday's page and the pages its tasks went to. From the top: the pages as a strip of photos with
 * their role (a tap opens the photo), "Moved" (each > line of yesterday with where it went, or what to do about it), "Done" (the x lines),
 * "New" (lines to add, a tap on Keep leaves one out), a line for what is unchanged, and the sticky Apply button with the counts.
 * Rows are updated in place, never rebuilt, so a title keeps focus while the person types. The rules are in scan/migrate.js, the words in scan/copy.js.
 * Needs ak-dom.js, ak-sheet.js, nav/overlays.js, copy.js, scan/copy.js, scan/migrate.js, scan/review.js (keepToggle), scan/suggest-view.js (option),
 * scan/moved-view.js, scan/marker.js, scan/note.js, scan/thumb-url.js, scan/migrate-place.js, note/photo.js, ink/bullet model, dates.js and glyph.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.scan = L.scan || {};

  /** How long after the last keystroke in a title the row is matched again. */
  var REMATCH_DELAY = 300;
  /** The marker colour of a row by what it counts as: paired in ink, a row that needs a look in ochre, a left-open row dashed. */
  var MARKS = { matched: 'matched', ambiguous: 'updated', unmatched: 'updated', kept: 'skipped' };

  /** The place a line goes to in words: Today, a day, a month of the monthly tasks, a month of the future log or the name of a collection. */
  function placeText(state, spot) {
    var copy = L.copy.scan.migrate;
    var page = state.pages.filter(function (candidate) { return candidate.draftId === spot.draftId; })[0];
    var place = spot.place;
    if (place.kind === 'collection') return page.place.collection.name;
    if (place.kind === 'month-task') return copy.month(L.copy.scan.review.monthLabel(place.month));
    if (place.kind === 'future') return copy.future(L.copy.scan.review.monthLabel(place.month));
    return page && page.role === 'today' ? copy.today : copy.day(L.dates.dayHeading(place.date));
  }

  /** Where a page files, in a few words: its day, its month, Future, the name of its collection, or "pick a place". */
  function placeLabel(page) {
    var copy = L.copy.scan.migrate;
    var kind = page.place.kind;
    if (kind === 'none') return copy.placeNone;
    if (kind === 'collection') return page.place.collection.name;
    if (kind === 'future') return copy.placeFuture;
    if (kind === 'daily') return copy.placeDaily(L.dates.dayHeading(page.state.date));
    return copy.placeMonthly(L.copy.scan.review.monthLabel(page.state.month));
  }

  /** One page of the strip: a small photo (a tap opens it over the sheet), its role and, for another page, where it files with a Change link. */
  function pageItem(page, at, hooks) {
    var copy = L.copy.scan.migrate;
    var img = h('img', { alt: '', hidden: true });
    var button = h('button', { class: 'scan-mthumb', type: 'button', 'data-testid': 'migrate-thumb', 'data-role': page.role, 'aria-label': copy.thumb(copy.roles[page.role], at + 1) }, img);
    L.scan.thumbUrl.dataUrl(page.file).then(function (url) {
      img.src = url;
      img.hidden = false;
      button.addEventListener('click', function () { L.note.photo.openView(url, button); });
    }, function () { img.hidden = true; });
    var role = h('span', { class: 'scan-mrole', 'data-testid': 'migrate-role' });
    var change = page.role === 'other'
      ? h('button', { class: 'scan-mchange', type: 'button', 'data-testid': 'migrate-change', 'aria-label': copy.changeLabel(at + 1), onclick: function () { hooks.change(page); } }, copy.change)
      : null;
    return {
      node: h('li', { class: 'scan-mpage' }, button, role, change),
      refresh: function () { role.textContent = page.role === 'other' ? copy.otherAt(placeLabel(page)) : copy.roles[page.role]; }
    };
  }

  /** The strip of the pages. Returns its node and refresh(), which words the places again after a Change. */
  function strip(state, hooks) {
    var items = state.pages.map(function (page, at) { return pageItem(page, at, hooks); });
    items.forEach(function (item) { item.refresh(); });
    var node = h('ul', { class: 'scan-mstrip', 'aria-label': L.copy.scan.migrate.strip, 'data-testid': 'migrate-strip' }, items.map(function (item) { return item.node; }));
    return { node: node, refresh: function () { items.forEach(function (item) { item.refresh(); }); } };
  }

  /** The glyph column of a row: the bullet of the line. */
  function glyphOf(kind) {
    return h('span', { class: 'scan-sym' }, h('span', { class: 'scan-glyph' }, L.glyph.typeGlyph(kind)));
  }

  /** A small text action of a row (the look of the suggestion actions). */
  function action(label, field, onclick) {
    return h('button', { class: 'scan-suggest-action', type: 'button', 'data-field': field, onclick: onclick }, label);
  }

  /** The lines a row can be paired with, as the list of choices: its candidates when it is ambiguous, else every line no other row holds. */
  function choicesOf(state, row) {
    if (L.scan.migrate.effective(row) === 'ambiguous') return row.candidates;
    var held = {};
    state.rows.forEach(function (other) {
      var spot = other !== row && L.scan.migrate.effective(other) === 'matched' ? L.scan.migrate.destinationOf(state, other) : null;
      if (spot) held[spot.draftId + '|' + spot.lineId] = true;
    });
    return state.spots.filter(function (spot) { return !held[spot.draftId + '|' + spot.lineId]; });
  }

  /** The list of choices of a row: a tap picks a line. show(open) fills or hides it. */
  function choiceList(state, row, onPick) {
    var copy = L.copy.scan.migrate;
    var list = h('ul', { class: 'scan-suggest-list', 'data-testid': 'migrate-choices' });
    return {
      node: list,
      show: function (open) {
        list.hidden = !open;
        if (!open) return;
        list.setAttribute('aria-label', L.scan.migrate.effective(row) === 'ambiguous' ? copy.candidates : copy.freeLines);
        var nodes = choicesOf(state, row).map(function (spot) {
          return L.scan.suggestView.option({ entryId: spot.draftId + '|' + spot.lineId, title: spot.title }, function () { onPick(spot); }, placeText(state, spot));
        });
        list.replaceChildren.apply(list, nodes.length ? nodes : [h('li', { class: 'scan-mnone' }, copy.noFreeLines)]);
      }
    };
  }

  /**
   * One > line of yesterday: its title (editable, the pairing is asked again after a pause or on leaving the field), where it went or what to do,
   * "Moved n times before", and Pick a line, Leave open or Match again. Returns its node and refresh().
   */
  function movedRow(state, row, hooks) {
    var copy = L.copy.scan.migrate;
    var input = h('input', { class: 'scan-input-title', type: 'text', autocomplete: 'off', value: row.title, 'aria-label': copy.titleLabel, 'data-field': 'migrate-title' });
    input.addEventListener('input', function () { L.scan.migrate.setTitle(state, row.id, input.value); hooks.typed(); });
    input.addEventListener('change', function () { hooks.recheck(); });
    var pill = h('div', { class: 'scan-pill', role: 'group', 'data-testid': 'scan-pill' }, L.scan.marker.pill('migrate:' + row.id), input);
    var where = h('p', { class: 'scan-mwhere', 'data-testid': 'migrate-where' });
    var status = h('span', { class: 'scan-mstatus', 'data-testid': 'migrate-status' });
    var earlier = { movedFrom: null, unmatched: false };
    var before = L.scan.movedView.build(earlier);
    var pickLine = action(copy.pickLine, 'migrate-pick', function () { L.scan.migrate.toggleList(state, row.id); hooks.changed(false); });
    var leave = action(copy.leaveOpen, 'migrate-leave', function () { L.scan.migrate.leaveOpen(state, row.id); hooks.changed(true); });
    var again = action(copy.matchAgain, 'migrate-again', function () { L.scan.migrate.reopen(state, row.id); hooks.changed(true); });
    var choices = choiceList(state, row, function (spot) { L.scan.migrate.pick(state, row.id, spot); hooks.changed(true); });
    var node = h('div', { class: 'scan-row scan-mrow', 'data-id': row.id, 'data-testid': 'migrate-row' }, glyphOf('migrated'),
      h('div', { class: 'scan-main' }, pill, h('div', { class: 'scan-mnote' }, status, where), before.node,
        h('div', { class: 'scan-suggest-actions' }, pickLine, leave, again), choices.node));

    function refresh() {
      var kind = L.scan.migrate.effective(row);
      var spot = L.scan.migrate.destinationOf(state, row);
      node.setAttribute('data-status', kind);
      pill.className = 'scan-pill scan-pill-' + MARKS[kind];
      status.textContent = copy.status[kind];
      where.textContent = kind === 'matched' && spot ? copy.to(placeText(state, spot), spot.title) : ({ ambiguous: copy.which, kept: copy.leftOpen }[kind] || copy.notFound);
      earlier.movedFrom = row.entry;
      before.show();
      pickLine.hidden = kind === 'kept' || kind === 'ambiguous';
      leave.hidden = kind === 'kept';
      again.hidden = kind !== 'kept';
      choices.show(kind === 'ambiguous' || (row.listOpen && kind !== 'kept'));
      if (document.activeElement !== input) input.value = row.title;
    }
    refresh();
    return { node: node, refresh: refresh };
  }

  /** A line of the Done or New list: its bullet, its title and a note. A New line also has the Keep tick. */
  function lineRow(entry, withKeep, hooks) {
    var copy = L.copy.scan.migrate;
    var item = entry.item;
    var title = h('p', { class: 'scan-mtitle' });
    var note = h('p', { class: 'scan-mwhere' });
    var keep = withKeep ? L.scan.review.keepToggle(item, function () { hooks.changed(false); }) : null;
    var node = h('div', { class: 'scan-row scan-mrow', 'data-testid': withKeep ? 'migrate-new-row' : 'migrate-done-row' },
      glyphOf(L.ink.bulletModel.kindOf(item)), h('div', { class: 'scan-main' }, title, note), keep ? keep.node : null);
    return {
      node: node,
      refresh: function () {
        title.textContent = item.title;
        note.textContent = withKeep ? L.scan.note.note(item) : copy.doneNote;
        node.setAttribute('data-include', item.include ? 'true' : 'false');
        if (keep) keep.show();
      }
    };
  }

  /** The Done and New lists: a row is kept per line, and only the lines that belong to the section are put in it. */
  function listView(heading, withKeep, hooks) {
    var cache = new Map();
    var rows = h('div', { class: 'scan-mrows' });
    var node = h('section', { class: 'scan-msection', 'data-testid': 'migrate-' + (withKeep ? 'new' : 'done') }, h('h3', { class: 'scan-group' }, heading), rows);
    return {
      node: node,
      refresh: function (entries) {
        node.hidden = entries.length === 0;
        var views = entries.map(function (entry) {
          if (!cache.has(entry.item)) cache.set(entry.item, lineRow(entry, withKeep, hooks));
          cache.get(entry.item).refresh();
          return cache.get(entry.item).node;
        });
        rows.replaceChildren.apply(rows, views);
      }
    };
  }

  /** Lists the exact migration effects, leaving the identity rule in the note above. */
  function previewList(state) {
    var copy = L.copy.scan.migrate;
    var found = L.scan.migrate.sections(state);
    var changes = [];
    L.scan.migrate.movingRows(state).forEach(function (row) {
      var spot = L.scan.migrate.destinationOf(state, row);
      changes.push(h('li', { class: 'scan-preview-item' },
        h('span', {}, copy.to(placeText(state, spot), spot.title))));
    });
    found.done.concat(found.created).filter(function (entry) { return entry.item.include; }).forEach(function (entry) {
      changes.push(h('li', { class: 'scan-preview-item' },
        h('strong', {}, entry.item.status === 'edited' ? L.copy.scan.review.previewAction.update : L.copy.scan.review.previewAction.create),
        h('span', {}, entry.item.title)));
    });
    return changes.length ? h('ul', { class: 'scan-preview-list', 'data-testid': 'migrate-preview-list' }, changes)
      : h('p', { class: 'scan-preview-empty' }, copy.previewEmpty);
  }

  /** The Moved section: one row per > line. */
  function movedView(state, hooks) {
    var copy = L.copy.scan.migrate;
    var rows = state.rows.map(function (row) { return movedRow(state, row, hooks); });
    var body = rows.length ? rows.map(function (view) { return view.node; }) : [h('p', { class: 'scan-mnone' }, copy.noMoves)];
    var node = h('section', { class: 'scan-msection', 'data-testid': 'migrate-moved' }, [h('h3', { class: 'scan-group' }, copy.moved)].concat(body));
    return { node: node, refresh: function () { rows.forEach(function (view) { view.refresh(); }); } };
  }

  /**
   * Opens the sheet. state is the migrate state (scan/migrate.js). handlers.check(state) asks the server again, handlers.apply(state) applies and
   * handlers.place(page, place) reads an other page for its new place, all return promises; handlers.done(place) runs after an apply and
   * handlers.closed() when the sheet closes, however it closes.
   */
  function open(state, handlers) {
    var copy = L.copy.scan.migrate;
    var slot = h('div', { class: 'sheet-slot', 'aria-live': 'polite' });
    var subtitle = h('p', { class: 'sheet-sub', 'data-testid': 'migrate-sub' });
    var apply = h('button', { class: 'ak-btn ak-btn-accent', type: 'button', 'data-action': 'apply' });
    var back = h('button', { class: 'ak-btn ak-btn-quiet', type: 'button', 'data-action': 'back-to-review', hidden: true, onclick: function () { showReview(); } }, copy.previewBack);
    var previewBody = h('div', { class: 'scan-preview', hidden: true, 'data-testid': 'migrate-preview' });
    var tally = h('p', { class: 'scan-mcounts', 'data-testid': 'migrate-counts' });
    var dock = h('div', { class: 'ak-sheet-dock' }, tally, back, apply);
    var footer = h('p', { class: 'scan-mfoot', 'data-testid': 'migrate-unchanged' });
    var filed = h('p', { class: 'scan-mfoot', 'data-testid': 'migrate-not-filed' });
    var busy = false;
    var previewing = false;
    var timer = null;
    var checkWait = Promise.resolve();
    var sheet = null;

    var hooks = { typed: function () { schedule(); }, recheck: function () { recheck(); }, changed: function (ask) { if (ask) recheck(); else refreshAll(); } };
    var moved = movedView(state, hooks);
    var done = listView(copy.done, false, hooks);
    var created = listView(copy.created, true, hooks);

    /** Waits REMATCH_DELAY ms after the last keystroke, then matches again (leaving the field does it at once). */
    function schedule() {
      clearTimeout(timer);
      timer = setTimeout(recheck, REMATCH_DELAY);
      refreshAll();
    }

    /** Redraws the subtitle, the sections, the footer and the Apply button from the state, and says why Apply waits. */
    function refreshAll() {
      var counts = L.scan.migrate.counts(state);
      var found = L.scan.migrate.sections(state);
      var why = L.scan.migrate.blocked(state);
      subtitle.textContent = copy.sub(L.dates.dayHeading(L.scan.migrate.pageOfRole(state, 'yesterday').state.date), state.pages.length);
      moved.refresh();
      pages.refresh();
      done.refresh(found.done);
      created.refresh(found.created);
      filed.hidden = found.notFiled === 0;
      filed.textContent = found.notFiled ? copy.notFiled(found.notFiled) : '';
      footer.hidden = found.unchanged === 0;
      footer.textContent = found.unchanged ? copy.unchanged(found.unchanged) : '';
      apply.textContent = busy ? copy.applying : previewing ? copy.approve : copy.apply;
      apply.setAttribute('data-step', previewing ? 'approve' : 'preview');
      dock.setAttribute('data-preview', previewing ? 'true' : 'false');
      tally.textContent = copy.counts(counts);
      apply.disabled = busy || why !== '' || counts.moved + counts.done + counts.created === 0;
      Bujo.say(slot, { pending: copy.waiting, place: copy.placeFirst, ambiguous: copy.pickFirst }[why] || '');
    }

    /** Returns to editable migration review without changing the paired choices. */
    function showReview() {
      previewing = false;
      back.hidden = true;
      reviewBody.hidden = false;
      previewBody.hidden = true;
      refreshAll();
    }

    /** Summarizes the paired moves and selected lines; the server's apply is reserved for explicit approval. */
    function showPreview() {
      if (busy || L.scan.migrate.blocked(state)) return;
      previewing = true;
      previewBody.replaceChildren(
        h('h3', { class: 'scan-preview-title' }, copy.previewTitle),
        h('p', { class: 'scan-preview-summary', 'data-testid': 'migrate-preview-summary' }, copy.counts(L.scan.migrate.counts(state))),
        h('p', { class: 'scan-preview-identity' }, copy.identity),
        previewList(state)
      );
      reviewBody.hidden = true;
      previewBody.hidden = false;
      back.hidden = false;
      refreshAll();
      previewBody.scrollIntoView({ block: 'start' });
    }

    /** Asks the server about the whole set again and redraws. Apply waits meanwhile. A pick kept after a title edit is asked once more, now with the pick. */
    function recheck() {
      clearTimeout(timer);
      var asked = L.scan.migrate.askedOf(state);
      state.inflight += 1;
      refreshAll();
      checkWait = handlers.check(state).then(function (answer) {
        state.inflight -= 1;
        var again = L.scan.migrate.merge(state, answer, asked);
        refreshAll();
        if (again) return recheck();
      }, function () {
        state.inflight -= 1;
        state.rows.forEach(function (row) { row.pending = false; });
        refreshAll();
      });
      return checkWait;
    }

    /** Opens the card that picks where an other page files. The page is read as that kind (the flow asks the server), then the whole set is paired again. */
    function changePlace(page) {
      L.scan.migratePlace.open(page, function (place) {
        state.inflight += 1;
        refreshAll();
        handlers.place(page, place).then(function () {
          state.inflight -= 1;
          recheck();
        }, function (error) {
          state.inflight -= 1;
          refreshAll();
          Bujo.say(slot, error && error.message ? error.message : copy.failed);
        });
      });
    }

    /** Sends the set. Apply is disabled while a rematch is on the way, so the answer it sends is the one on screen. */
    function submit() {
      if (busy) return;
      if (L.scan.migrate.blocked(state) === 'pending') {
        checkWait.then(function () { if (!busy && !L.scan.migrate.blocked(state)) submit(); });
        return;
      }
      if (L.scan.migrate.blocked(state)) return;
      if (!previewing) {
        showPreview();
        return;
      }
      busy = true;
      refreshAll();
      handlers.apply(state).then(function (place) {
        sheet.close();
        handlers.done(place);
      }, function (error) {
        busy = false;
        refreshAll();
        Bujo.say(slot, error && error.message ? error.message : copy.failed);
      });
    }

    apply.addEventListener('click', submit);
    var pages = strip(state, { change: changePlace });
    var reviewBody = h('div', { class: 'scan-migrate-content' }, pages.node, moved.node, done.node, created.node, filed, footer);
    var node = h('div', { class: 'ak-sheet sheet-entry sheet-scan sheet-migrate', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'migrate-title', 'data-testid': 'migrate-review' },
      h('div', { class: 'ak-sheet-head' }, h('div', { class: 'ak-grabber' }), h('h2', { class: 'sheet-title', id: 'migrate-title' }, copy.title), subtitle),
      h('div', { class: 'ak-sheet-scroll' }, slot, reviewBody, previewBody),
      dock);
    refreshAll();
    sheet = BujoNav.overlays.showSheet(node, { onClose: function () {
      clearTimeout(timer);
      handlers.closed();
    } });
    return sheet;
  }

  L.scan.migrateView = { open: open };
})();
