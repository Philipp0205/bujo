/*
 * The scan review sheet (mock 05): the day, then one editable row per scanned line, then the apply button.
 * Rows are updated in place, never rebuilt, so a field keeps focus while the person types.
 * Needs ak-dom.js, ak-sheet.js, nav/overlays.js, copy.js, scan/copy.js, scan/model.js, scan/note.js, scan/suggest.js, scan/suggest-view.js, scan/moved-view.js, scan/marker.js, scan/kind.js, scan/number.js, ink/tick.js, dates.js and glyph.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.scan = L.scan || {};

  var ICON = { viewBox: '0 0 16 16', width: 16, height: 16 };
  /** How long after the last keystroke in a title the line is matched again. */
  var REMATCH_DELAY = 300;

  /** The un-match control: a small pen icon ending the note line. Turns a matched line into a new entry, or a line that was un-matched back into a match. */
  function matchToggle(item, onToggle) {
    var copy = L.copy.scan.review;
    var button = h('button', { class: 'scan-unmatch', type: 'button', 'data-field': 'unmatch', onclick: function () {
      if (item.unmatched) L.scan.model.rematch(item);
      else L.scan.model.unmatch(item);
      onToggle();
    } });
    return {
      node: button,
      show: function (visible) {
        button.hidden = !visible;
        button.setAttribute('data-state', item.unmatched ? 'unmatched' : 'matched');
        button.setAttribute('aria-label', item.unmatched ? copy.rematch : copy.unmatch);
        button.replaceChildren(L.scan.marker.icon(item.unmatched ? 'again' : 'cross', item.id));
      }
    };
  }

  /** The type picker: a native select laid transparently over the glyph, so the phone's own picker opens. Events are only offered where the page files on days.
   * The glyph sits in a fixed square box with a hand-drawn ring around it, shown while the type is changed; the box centers both. */
  function typePicker(item, events, onChange) {
    var bullet = L.glyph.typeGlyph(L.ink.bulletModel.kindOf(item));
    var glyph = h('span', { class: 'scan-glyph' }, L.scan.marker.ring(item.id), bullet);
    var star = h('span', { class: 'scan-star', 'aria-hidden': 'true', 'data-testid': 'scan-star' }, '*');
    var types = L.glyph.SCAN_TYPES.filter(function (type) { return events || type !== 'event' || item.type === 'event'; });
    var select = h('select', { class: 'scan-type', 'aria-label': L.copy.scan.review.type, 'data-field': 'type' },
      types.map(function (type) {
        return h('option', { value: type, selected: type === L.ink.bulletModel.kindOf(item) }, L.copy.typeLabels[type]);
      }));
    select.value = L.ink.bulletModel.kindOf(item);
    select.addEventListener('change', function () {
      Object.assign(item, L.ink.bulletModel.fieldsOf(select.value));
      onChange();
    });
    return {
      node: h('label', { class: 'scan-sym' }, star, glyph, select),
      show: function () {
        star.hidden = !item.important;
        var next = L.glyph.typeGlyph(L.ink.bulletModel.kindOf(item));
        glyph.replaceChild(next, bullet);
        bullet = next;
        select.value = L.ink.bulletModel.kindOf(item);
      }
    };
  }

  /** A text input that writes into the item as the person types and asks for a check when they leave it. */
  function textInput(item, field, attrs, onChange) {
    var input = h('input', Object.assign({ type: 'text', autocomplete: 'off', value: item[field] }, attrs, { class: 'scan-input-' + (attrs['data-field'] || field) }));
    if (!attrs['data-field']) input.setAttribute('data-field', field);
    input.addEventListener('input', function () { item[field] = input.value; onChange(false); });
    input.addEventListener('change', function () { onChange(true); });
    return input;
  }

  /** The title field inside its hand-drawn loop: a pen scribble behind the input, colored by the row's marker state.
   * Typing also tells onTyped(), which rematches the line once the person pauses. */
  function titlePill(item, onChange, onTyped) {
    var input = textInput(item, 'title', { 'aria-label': L.copy.scan.review.titleLabel }, onChange);
    input.addEventListener('input', function () {
      L.scan.suggest.edited(item);
      onTyped();
    });
    return { node: h('div', { class: 'scan-pill', role: 'group', 'data-testid': 'scan-pill' }, L.scan.marker.pill(item.id), input) };
  }

  /** The legend under the header: a sample scribble per state and the circled bullet, each with its word. */
  function legend() {
    var copy = L.copy.scan.review.legend;
    var items = ['matched', 'new', 'updated', 'skipped'].map(function (state) {
      return h('li', { class: 'scan-legend-item', 'data-state': state }, h('span', { class: 'scan-swatch scan-pill-' + state, 'aria-hidden': 'true' }, L.scan.marker.pill('legend-' + state)), copy[state]);
    });
    items.push(h('li', { class: 'scan-legend-item', 'data-state': 'type-changed' },
      h('span', { class: 'scan-swatch-bullet', 'aria-hidden': 'true' }, L.scan.marker.ring('legend'), h('i', { class: 'scan-swatch-dot' })), copy.typeChanged));
    return h('ul', { class: 'scan-legend', 'data-testid': 'scan-legend', 'aria-label': copy.group }, items);
  }

  /** Colors the pill and the bullet for the row's marker state, with a spoken label so color is never the only signal. */
  function markRow(node, pill, marker) {
    var copy = L.copy.scan.review;
    node.setAttribute('data-marker', marker.state);
    node.setAttribute('data-type-changed', marker.typeChanged ? 'true' : 'false');
    pill.className = 'scan-pill scan-pill-' + marker.state;
    pill.setAttribute('aria-label', copy.marker[marker.state] + (marker.typeChanged ? copy.marker.typeChanged : ''));
  }

  /** The keep check at the end of a row: a hand-drawn tick box (ticked while the line is kept) with the word "Keep" under it, so it reads as a control. */
  function keepToggle(item, onToggle) {
    var copy = L.copy.scan.review;
    var button = h('button', { class: 'scan-keep', type: 'button', role: 'checkbox', 'data-field': 'include', 'aria-label': copy.keep, onclick: function () {
      item.include = !item.include;
      item.touched = true;
      onToggle();
    } }, h('span', { class: 'scan-keep-box', 'aria-hidden': 'true' }, L.ink.tick.box(item.id)),
    h('span', { class: 'scan-keep-label', 'aria-hidden': 'true', 'data-testid': 'scan-keep-label' }, copy.keepLabel));
    return {
      node: button,
      show: function () {
        button.setAttribute('aria-checked', item.include ? 'true' : 'false');
      }
    };
  }

  /** One line of the page as an editable row. Returns its node and a refresh that redraws the changing parts. hooks.showUnchanged() says whether unchanged rows are open. */
  function row(state, item, hooks) {
    var note = h('span', { class: 'scan-note', 'data-role': 'note' });
    var original = h('p', { class: 'scan-original', 'data-testid': 'scan-original' });
    var past = h('span', { class: 'scan-past', 'data-testid': 'scan-past', role: 'note', 'aria-label': L.copy.scan.review.pastLabel }, L.copy.scan.review.past);
    var unmatch = matchToggle(item, function () { hooks.changed(true); });
    var picker = typePicker(item, L.scan.model.allowsEvent(state.kind), function () { hooks.changed(true); });
    var keep = keepToggle(item, function () { hooks.changed(false); });
    var place = L.scan.kind.placeField(state, item, hooks.moved, hooks.typed);
    var title = titlePill(item, hooks.changed, hooks.typedTitle);
    var suggest = L.scan.suggestView.build(item, hooks.changed);
    var moved = L.scan.movedView.build(item);
    var under = h('div', { class: 'scan-under' }, note, past, unmatch.node);
    var node = h('div', { class: 'scan-row', 'data-id': item.id },
      picker.node,
      h('div', { class: 'scan-main' }, title.node, original, under, moved.node, suggest.node, place.node),
      keep.node);

    function refresh() {
      var marker = L.scan.model.markerOf(item);
      markRow(node, title.node, marker);
      node.classList.toggle('is-type-changed', marker.typeChanged);
      node.setAttribute('data-include', item.include ? 'true' : 'false');
      node.setAttribute('data-indent', String(L.scan.model.indentOf(state, item)));
      node.setAttribute('data-status', item.status);
      node.setAttribute('data-match', item.unmatched ? 'unmatched' : (L.scan.model.matchOf(item) ? 'matched' : 'none'));
      node.setAttribute('data-low', L.scan.model.isLowConfidence(item) ? 'true' : 'false');
      note.textContent = L.scan.note.note(item);
      original.hidden = !item.originalTitle || item.originalTitle === item.title;
      original.textContent = original.hidden ? '' : L.copy.scan.review.originalReading + ': ' + item.originalTitle;
      unmatch.show(L.scan.note.hasMatch(item));
      past.hidden = !L.scan.model.isPast(item);
      note.hidden = note.textContent === '';
      under.hidden = note.hidden && past.hidden && unmatch.node.hidden;
      node.setAttribute('data-quiet', under.hidden ? 'true' : 'false');
      picker.show();
      moved.show();
      suggest.show();
      place.show();
      keep.show();
    }
    refresh();
    return { node: node, refresh: refresh };
  }

  /** The day row: a mini page icon, the day, where it came from, and an invisible date input over all of it. */
  function dateRow(state, onPick) {
    var copy = L.copy.scan.review;
    var day = h('span', { class: 'scan-day', 'data-testid': 'scan-date' });
    var source = h('span', { class: 'scan-source', 'data-testid': 'scan-date-source' });
    var input = h('input', { class: 'scan-date-input', type: 'date', 'aria-label': copy.date, 'data-field': 'date', value: state.date });
    input.addEventListener('change', function () {
      if (!input.value) return;
      L.scan.model.setDate(state, input.value);
      onPick();
    });
    var node = h('label', { class: 'scan-date' }, L.glyph.use('g-scan-page', { viewBox: '0 0 40 52', width: 40, height: 52 }),
      h('span', { class: 'scan-date-text' }, day, source), input);
    var today = h('button', { class: 'scan-continue-today', type: 'button', 'data-testid': 'scan-continue-today', onclick: function () {
      L.scan.model.setDate(state, state.fallbackDate);
      onPick();
    } }, copy.useToday);
    return {
      node: h('div', { class: 'scan-date-block' }, node, today),
      refresh: function () {
        var texts = { page: copy.dateFromPage, fallback: state.fallbackDate === L.dates.todayIso() ? copy.dateFallback : copy.dateOpenDay, picked: copy.datePicked };
        day.textContent = L.dates.dayHeading(state.date);
        source.textContent = state.dateSource === 'continues' ? copy.dateContinues(L.dates.dayHeading(state.continues)) : texts[state.dateSource];
        today.hidden = state.dateSource !== 'continues';
        input.value = state.date;
      }
    };
  }

  /** The rows of the page and their group headings. relayout() puts them in page order again. */
  function rowsView(state, hooks) {
    var node = h('div', { class: 'scan-rows', 'data-testid': 'scan-rows' });
    var rows = [];

    function build() {
      rows = state.items.map(function (item) { return { item: item, view: row(state, item, hooks) }; });
      relayout();
    }

    /** Puts the rows in order, with a heading above each group (a month or a day), and moves nothing else. */
    function relayout() {
      var nodes = [];
      var last = null;
      L.scan.model.ordered(state).forEach(function (entry) {
        if (entry.group !== last && (state.kind === 'future' || state.kind === 'calendar')) nodes.push(L.scan.kind.groupHeading(state, entry.group));
        last = entry.group;
        nodes.push(rows.filter(function (candidate) { return candidate.item === entry.item; })[0].view.node);
      });
      node.replaceChildren.apply(node, nodes);
    }

    function refresh() { rows.forEach(function (entry) { entry.view.refresh(); }); }
    function add(item) {
      rows.push({ item: item, view: row(state, item, hooks) });
      relayout();
    }
    build();
    return { node: node, refresh: refresh, relayout: relayout, add: add };
  }

  /** Shows the actual source page without pretending the reader returned line coordinates. */
  function photoEvidence(file) {
    if (!file) return null;
    var img = h('img', { class: 'scan-source-photo-image', alt: L.copy.scan.review.photoLabel, 'data-testid': 'scan-source-photo' });
    var button = h('button', { class: 'scan-source-photo', type: 'button', 'aria-label': L.copy.scan.review.photoLabel }, img);
    L.scan.thumbUrl.dataUrl(file).then(function (url) {
      img.src = url;
      button.addEventListener('click', function () { L.note.photo.openView(url, button); });
    }, function () {
      button.disabled = true;
      img.alt = L.copy.scan.errors.photoPreviewFailed;
    });
    return button;
  }

  /** Describes every write from the current reviewed state before the person approves it. */
  function previewList(state) {
    var copy = L.copy.scan.review;
    var items = L.scan.model.keptItems(state).map(function (item) {
      var action = item.movedFrom ? copy.previewAction.move
        : item.status === 'edited' ? copy.previewAction.update
          : copy.previewAction.create;
      return h('li', { class: 'scan-preview-item' }, h('strong', {}, action), h('span', {}, item.title));
    });
    state.items.filter(function (item) { return item.status === 'unchanged' && item.offPaper && !item.unmatched; }).forEach(function (item) {
      items.push(h('li', { class: 'scan-preview-item' }, h('strong', {}, copy.previewAction.confirm), h('span', {}, item.title)));
    });
    state.items.filter(function (item) { return item.moveTo && !item.unmatched; }).forEach(function (item) {
      items.push(h('li', { class: 'scan-preview-item' }, h('strong', {}, copy.previewAction.move), h('span', {}, item.title)));
    });
    return items.length ? h('ul', { class: 'scan-preview-list', 'data-testid': 'scan-preview-list' }, items)
      : h('p', { class: 'scan-preview-empty' }, copy.previewEmpty);
  }

  /** The words under the sheet title: the page (a day, a month, or the future log) and what will be written. */
  function subtitleText(state, counts) {
    var copy = L.copy.scan.review;
    var page = { daily: function () { return L.dates.dayHeading(state.date); }, future: function () { return copy.futureSubject; } }[state.kind];
    return (page ? page() : copy.monthLabel(state.month)) + ' \u00b7 ' + copy.writes(counts);
  }

  /** The trouble line for a problem key ('' says nothing). A day problem names the line, and says so when the typed day is not in the month. */
  function problemText(state, problem) {
    var errors = L.copy.scan.errors;
    if (problem === 'day') return dayText(errors, L.scan.model.dayProblemOf(state));
    return { paper: errors.paperInvalid, title: errors.titleRequired, month: errors.monthRequired }[problem] || '';
  }

  /** The alert for a kept line with no usable day: it names the line (a blank title reads as "this line"). */
  function dayText(errors, found) {
    var title = found && found.title ? found.title : L.copy.scan.review.thisLine;
    return found && found.day ? errors.dayMissing(title, found.day) : errors.dayRequired(title);
  }

  /** Opens the sheet. handlers.check(state) and handlers.apply(state) return promises, handlers.done(result) runs after a save,
   * handlers.closed() (optional) runs when the sheet closes, however it closes.
   * handlers.typeRow is the type picker node shown on top, handlers.picker its handle (the sheet redraws it when the page changes).
   * The returned sheet has refresh() (redraw the rows and ask the server again) and say(message) for the type picker to use. */
  function open(state, handlers) {
    var copy = L.copy.scan.review;
    var subtitle = h('p', { class: 'sheet-sub', 'data-testid': 'scan-sub' });
    var slot = h('div', { class: 'sheet-slot', 'aria-live': 'polite' });
    var reviewBody;
    var apply = h('button', { class: 'ak-btn ak-btn-accent', type: 'button', 'data-action': 'apply' });
    var back = h('button', { class: 'ak-btn ak-btn-quiet', type: 'button', 'data-action': 'back-to-review', hidden: true, onclick: function () { showReview(); } }, copy.previewBack);
    var previewBody = h('div', { class: 'scan-preview', hidden: true, 'data-testid': 'scan-preview' });
    var dock = h('div', { class: 'ak-sheet-dock' }, back, apply);
    var addMissed = h('button', { class: 'scan-add-missed', type: 'button', 'data-action': 'add-missed', onclick: function () {
      var item = L.scan.model.addMissed(state);
      if (!item) {
        say(L.copy.scan.errors.tooManyLines);
        return;
      }
      rows.add(item);
      refreshAll();
      var input = node.querySelector('[data-id="' + item.id + '"] [data-field="title"]');
      if (input) input.focus();
    } }, copy.addMissed);
    var photo = photoEvidence(handlers.photo);
    var date = dateRow(state, function () { recheck(); });
    var number = L.scan.number.row(state, function () { refreshAll(); });
    var rows = rowsView(state, {
      changed: function (check, leave) { if (check || leave) recheck(); else refreshAll(); },
      typed: function () { refreshAll(); },
      typedTitle: function () { refreshAll(); scheduleRematch(); },
      moved: function () { rows.relayout(); recheck(); }
    });
    var busy = false;
    var checking = false;
    var previewing = false;
    var sheet = null;
    var rematchTimer = null;

    function say(message) { Bujo.say(slot, message); }

    var rematchDue = false;
    var checkWait = null;

    /** Rematches the edited lines REMATCH_DELAY ms after the last keystroke (the blur does it at once, see recheck). */
    function scheduleRematch() {
      clearTimeout(rematchTimer);
      rematchDue = true;
      rematchTimer = setTimeout(recheck, REMATCH_DELAY);
    }

    /** Redraws the counts, the rows, the period and the apply button from the state. */
    function refreshAll() {
      var counts = L.scan.model.counts(state);
      var problem = L.scan.model.problem(state);
      subtitle.textContent = subtitleText(state, counts);
      apply.textContent = busy ? copy.applying : previewing ? copy.approve : copy.apply(counts);
      apply.setAttribute('data-step', previewing ? 'approve' : 'preview');
      apply.disabled = busy || checking || problem !== '';
      dock.setAttribute('data-preview', previewing ? 'true' : 'false');
      say(problemText(state, problem));
      date.node.hidden = state.kind !== 'daily';
      handlers.picker.show();
      date.refresh();
      number.refresh();
      rows.refresh();
    }

    /** Returns from the write preview to editable review without changing the state. */
    function showReview() {
      previewing = false;
      back.hidden = true;
      reviewBody.hidden = false;
      previewBody.hidden = true;
      refreshAll();
    }

    /** Replaces editing controls with an exact summary; no write happens until the second explicit action. */
    function showPreview() {
      if (busy || checking || L.scan.model.problem(state)) return;
      previewing = true;
      previewBody.replaceChildren(
        h('h3', { class: 'scan-preview-title' }, copy.previewTitle),
        h('p', { class: 'scan-preview-summary', 'data-testid': 'scan-preview-summary' }, subtitleText(state, L.scan.model.counts(state))),
        previewList(state)
      );
      reviewBody.hidden = true;
      previewBody.hidden = false;
      back.hidden = false;
      refreshAll();
      previewBody.scrollIntoView({ block: 'start' });
    }

    /** Asks the server about the page and the edited lines, then redraws. A failed check keeps what is on screen.
     * An answer is applied to the lines whose title is still the one asked about. A confirmed match kept after an edit is asked once more, bound. */
    function recheck() {
      clearTimeout(rematchTimer);
      rematchDue = false;
      checking = true;
      refreshAll();
      var asked = L.scan.model.titlesOf(state);
      checkWait = handlers.check(state).then(function (answer) {
        checking = false;
        var again = L.scan.model.mergeChecks(state, answer, asked);
        refreshAll();
        if (again) return recheck();
      }, function () {
        checking = false;
        refreshAll();
      });
      return checkWait;
    }

    /** Apply waits for a pending rematch, so a tap during the pause does not write the line as a new entry. */
    function submit() {
      if (busy || L.scan.model.problem(state)) return;
      if (checking) {
        (checkWait || Promise.resolve()).then(function () { if (!busy && !L.scan.model.problem(state)) submit(); });
        return;
      }
      if (!previewing) {
        showPreview();
        return;
      }
      busy = true;
      refreshAll();
      var ready = rematchDue ? recheck() : (checkWait || Promise.resolve());
      ready.then(function () {
        return handlers.apply(state);
      }).then(function (result) {
        sheet.close();
        handlers.done(result);
      }, function (error) {
        busy = false;
        refreshAll();
        say(error && error.message ? error.message : L.copy.scan.errors.applyFailed);
      });
    }

    apply.addEventListener('click', submit);
    var node = h('div', { class: 'ak-sheet sheet-entry sheet-scan', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'scan-review-title', 'data-testid': 'scan-review' },
      h('div', { class: 'ak-sheet-head' }, h('div', { class: 'ak-grabber' }), h('h2', { class: 'sheet-title', id: 'scan-review-title' }, copy.title), subtitle, legend()),
      h('div', { class: 'ak-sheet-scroll' }, slot, photo, handlers.typeRow, date.node, number.node, reviewBody = h('div', { class: 'scan-review-content' }, rows.node, addMissed), previewBody),
      dock);
    refreshAll();
    sheet = BujoNav.overlays.showSheet(node, { onClose: function () {
      clearTimeout(rematchTimer);
      if (handlers.closed) handlers.closed();
    } });
    if (sheet) {
      sheet.refresh = function () { rows.relayout(); recheck(); };
      sheet.say = say;
    }
    L.gap.banner.known().then(function (known) { state.knownPages = known; number.refresh(); });
    return sheet;
  }

  L.scan.review = { open: open, keepToggle: keepToggle };
})();
