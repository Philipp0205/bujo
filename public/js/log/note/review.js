/*
 * The scan review sheet (mock 06 without Obsidian): one paper sheet to check a scanned note before it is saved. This is how a note enters
 * or changes, since a saved note is read-only (note/read.js). It checks title, day and text, saves through /api/entries (new note, or the
 * saved note it updates) and stores the scan photo with the note. Dismissing writes nothing.
 * Needs ak-dom.js, ak-sheet.js, nav/overlays.js, core.js, copy.js, dates.js, glyph.js, api.js, note/model.js, note/photo.js, note/remove.js,
 * note/notebook.js and note/match.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.note = L.note || {};

  var FORM_ID = 'note-form';

  /** A labelled field of the sheet. The label wraps the control so a tap on it focuses the control. */
  function field(label, control) {
    return h('label', { class: 'ak-field' }, h('span', { class: 'ak-label' }, label), control);
  }

  /** The title input, the day input and the plain text area of the scanned markdown, filled from the values. */
  function controls(values) {
    var copy = L.copy.note;
    return {
      title: h('input', { class: 'ak-input', type: 'text', name: 'title', autocomplete: 'off', 'data-field': 'title', 'aria-label': copy.title, value: values.title }),
      date: h('input', { class: 'scan-date-input', type: 'date', name: 'date', required: true, 'data-field': 'date', 'aria-label': copy.date, value: values.date }),
      body: h('textarea', { class: 'ak-input note-body', name: 'body', spellcheck: 'false', 'data-field': 'body', 'aria-label': copy.body, value: values.body })
    };
  }

  /** The values to send, read from the controls. noteKind is the collection kind a scan was saved as (options.noteKind(), set by the type picker), else left out. */
  function readValues(id, inputs, options) {
    var values = { id: id, title: inputs.title.value, date: inputs.date.value, body: inputs.body.value };
    if (options.noteKind) values.noteKind = options.noteKind();
    if (options.values.notebookId) values.notebookId = options.values.notebookId;
    return values;
  }

  /** The day row: a mini page icon, the day, a hint, and the invisible date input over all of it. */
  function dayRow(inputs, hint) {
    var day = h('span', { class: 'scan-day', 'data-testid': 'note-day' }, L.dates.dayHeading(inputs.date.value));
    inputs.date.addEventListener('input', function () {
      if (inputs.date.value) day.textContent = L.dates.dayHeading(inputs.date.value);
    });
    return h('label', { class: 'scan-date' }, L.glyph.use('g-scan-page', { viewBox: '0 0 40 52', width: 40, height: 52 }),
      h('span', { class: 'scan-date-text' }, day, h('span', { class: 'scan-source' }, hint)), inputs.date);
  }

  /** True for a note that is a page of a collection (a scan of type Collection, or a note filed on one): such a page shows no day, only its page number. */
  function isCollectionPage(options) {
    return !!options.target || !!options.values.noteKind || !!options.values.collectionId;
  }

  /** The head: grabber, title, a line under it, and Cancel. */
  function head(onCancel) {
    var scan = L.copy.scan.note;
    var cancel = h('button', { class: 'note-cancel', type: 'button', 'data-action': 'note-cancel', onclick: onCancel }, scan.cancel);
    // The kit's head captures the pointer for its swipe, which would swallow the click of a button inside it.
    cancel.addEventListener('pointerdown', function (event) { event.stopPropagation(); });
    return h('div', { class: 'ak-sheet-head' },
      h('div', { class: 'ak-grabber' }),
      h('h2', { class: 'sheet-title', id: 'note-title' }, scan.reviewHeading),
      h('p', { class: 'sheet-sub', 'data-testid': 'note-sub' }, scan.reviewSub),
      cancel);
  }

  /**
   * Sends the values: a POST for a new note, a PATCH for the saved note being updated. A photo not stored yet goes up after the note, once.
   * The new note's id is kept in options.values, so a retry after a failed photo upload edits that note and adds no second one.
   * filed ({ collection, page }, or null) files the note on that collection.
   */
  function send(values, pending, options, filed) {
    var body = L.note.model.payload(values);
    if (filed) body.collectionId = filed.collection.id;
    var saved = values.id === null ? L.api.create(body) : L.api.update(values.id, body);
    return saved.then(function (entry) {
      options.values.id = entry.id;
      if (!pending.blob) return entry;
      return L.api.uploadPhoto(entry.id, pending.blob).then(function (withPhoto) {
        pending.blob = null;
        return withPhoto;
      }, function () {
        throw new Error(L.copy.note.photoFailed);
      });
    });
  }

  /**
   * The filing a scan of type Collection needs before its note is saved: the collection (made now, or the one picked) and the page added to it.
   * Nothing when the review updates a saved note instead. The answer is kept in memory, so a retry after a failed save adds no second page.
   */
  function filing(options, target, memory) {
    if (memory.filed) return Promise.resolve(memory.filed);
    if (!target || options.values.id !== null) return Promise.resolve(null);
    var choice = target.read();
    if (choice.problem) return Promise.reject(new Error(choice.problem));
    return L.collections.filing.file(choice).then(function (filed) {
      memory.filed = filed;
      return filed;
    }, function () {
      throw new Error(L.collections.copy.target.filedFailed);
    });
  }

  /** The words for a problem key of the model. */
  function messageFor(key) {
    var copy = L.copy.note;
    return { title: copy.titleRequired, date: copy.dateRequired, body: copy.bodyRequired }[key] || '';
  }

  /** The photo field of the sheet: the one waiting to be saved, else nothing. */
  function photoField(options) {
    return options.photo ? L.note.photo.field(options.photo.url) : null;
  }

  /** Removes a saved note on the server, then closes the sheet and tells the host. Rejects (the confirm says so) when the server refuses. */
  function removing(id, values, done) {
    return function (close) {
      return L.api.remove(id).then(function () {
        close();
        done(values);
      });
    };
  }

  /**
   * What the Delete link does for this review: when it updates a saved note (options.match) it removes that note and applies nothing
   * (host: onDeleted), else it discards the scan without creating a note (host: onDiscarded). Only the discard words differ.
   */
  function deletion(options) {
    var values = options.values;
    var none = function () {};
    if (options.match) return { title: options.match.title, discard: false, run: removing(options.match.id, values, options.onDeleted || none) };
    return { title: values.title, discard: true, run: function (close) { close(); (options.onDiscarded || none)(); return Promise.resolve(); } };
  }

  /** The Delete note link (a 44px paper link): asks first (the confirm in note/remove.js), then deletes or discards as `deletion` says. */
  function deleteButton(options, close) {
    var plan = deletion(options);
    return h('button', {
      class: 'paper-link note-delete', type: 'button', 'data-action': 'delete-note', 'data-testid': 'note-delete',
      onclick: function () { L.note.remove.open({ title: plan.title, discard: plan.discard, onConfirm: function () { return plan.run(close); } }); }
    }, L.copy.note.delete);
  }

  /** The row that offers the saved note a scan looks like, or null. A match that keeps its day puts that day in the form while Update is chosen.
   * onChoice(update) lets the sheet follow the choice (an update files the page nowhere, so the collection rows go). */
  function matchRow(options, inputs, onChoice) {
    var match = options.match;
    if (!match) return null;
    var scanned = inputs.date.value;
    function follow(update) {
      onChoice(update);
      if (!match.keepDate) return;
      inputs.date.value = update ? match.date : scanned;
      inputs.date.dispatchEvent(new Event('input'));
    }
    var node = L.note.match.row(match, options.values, follow);
    follow(true);
    return node;
  }

  /** The save button: "Save" in the dock, which says "Saving" while the note is sent. */
  function saveButton() {
    return h('button', { class: 'ak-btn ak-btn-accent', type: 'submit', form: FORM_ID, 'data-action': 'save-note' }, L.copy.scan.note.save);
  }

  /**
   * Opens the review sheet. options.values come from the model. options.photo is { blob, url } for the page photo of a scan, saved with the note.
   * options.onSaved(entry, filed) runs after a successful save: filed is { collection, page } when the page was filed on a collection, else null.
   * options.target ({ number, collection? }) turns the review into a collection page: the day row gives way to the collection rows (new or existing
   * collection, page number) and the save files the page there. options.match is the saved note a scan looks like ({ id, title, date, keepDate, explicit }): the review offers to update it.
   * options.typeRow is the type picker node of a scan, shown above the form; options.noteKind() (optional) says the collection kind (list, tracker, project, misc) the note is saved with.
   * options.onClosed() (optional) runs when the sheet closes, however it closes. options.onDeleted(values) (optional) runs after the matched saved note is deleted.
   * options.onDiscarded() (optional) runs after a review is discarded with Delete. options.values.notebookId is the notebook the note will be filed in (null: the active one).
   * The returned handle has values(): the form as it is now.
   */
  function open(options) {
    var copy = L.copy.note;
    var inputs = controls(options.values);
    var pending = { blob: options.photo ? options.photo.blob : null };
    var slot = h('div', { class: 'sheet-slot', 'aria-live': 'polite' });
    var save = saveButton();
    var sheet = null;
    var memory = { filed: null };
    var target = options.target ? L.collections.target.create({ title: inputs.title, number: options.target.number, collection: options.target.collection }) : null;

    function busy(on) {
      save.disabled = on;
      save.textContent = on ? copy.saving : L.copy.scan.note.save;
    }

    /** Saves the note (and the page on its collection): the page photo is kept on the collection page after the note, never blocking the save. */
    function saveAll(values) {
      return filing(options, target, memory).then(function (filed) {
        return send(values, pending, options, filed).then(function (entry) {
          if (filed && options.photo) L.collections.filing.keepPhoto(filed, options.photo.blob);
          return { entry: entry, filed: filed };
        });
      });
    }

    function submit() {
      var values = readValues(options.values.id, inputs, options);
      var key = L.note.model.problem(values);
      Bujo.say(slot, messageFor(key));
      if (key || save.disabled) return;
      busy(true);
      saveAll(values).then(function (done) {
        sheet.close();
        options.onSaved(done.entry, done.filed);
      }, function (error) {
        busy(false);
        Bujo.say(slot, error && error.message ? error.message : copy.saveFailed);
      });
    }

    var close = function () { sheet.close(); };
    var top = isCollectionPage(options) ? (target ? target.node : null) : dayRow(inputs, copy.dayHint);
    var form = h('form', { class: 'detail-form', id: FORM_ID, novalidate: true, onsubmit: function (event) {
      event.preventDefault();
      submit();
    } },
      top, field(copy.title, inputs.title), field(copy.body, inputs.body), photoField(options),
      L.note.notebook.review(options), deleteButton(options, close));
    var offer = matchRow(options, inputs, function (update) { if (target) target.setVisible(!update); });
    var node = h('div', { class: 'ak-sheet sheet-entry sheet-scan sheet-note', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'note-title', 'data-testid': 'note-sheet', 'data-mode': 'review' },
      head(close),
      h('div', { class: 'ak-sheet-scroll' }, slot, options.typeRow, offer, form),
      h('div', { class: 'ak-sheet-dock' }, save));
    sheet = BujoNav.overlays.showSheet(node, { onClose: options.onClosed });
    if (sheet) {
      sheet.values = function () { return readValues(options.values.id, inputs, options); };
      sheet.say = function (message) { Bujo.say(slot, message); };
    }
    return sheet;
  }

  L.note.review = { open: open };
})();
