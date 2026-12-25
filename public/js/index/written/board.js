/*
 * The handwritten index on the Index front page: the lines of the paper index in the order written, a quiet empty state, and the add, edit and
 * delete of a line (typing is fine here: this is the index, not a log page). create({ onOpen(target) }) answers { node, load(), paint(home) }:
 * load() reads the lines, paint(home) says which pages the app knows (from GET /api/index/home) so a tap opens a scanned page or collection,
 * and says so quietly when a page is not scanned yet. Needs ak-dom.js, index/written/*, index/home/view.js (the retry note) and index/home/model.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var I = window.BujoIndex = window.BujoIndex || {};

  /** Builds the board once per open of the index. */
  function create(options) {
    var state = { entries: null, failed: false, editing: null, note: '', known: {} };
    var node = h('section', { class: 'written-index', 'data-testid': 'written-index', 'aria-label': I.homeCopy.title });

    /** A tap on a line: the first named page the app knows opens, else a quiet note. A line with no page number does nothing. */
    function open(entry) {
      var target = I.writtenModel.openTarget(entry, state.known);
      state.note = !target && entry.pages ? I.writtenCopy.notScanned(entry.pages) : '';
      if (target) options.onOpen(I.homeModel.targetOf(target.row));
      else paint();
    }

    function edit(entry) { state.editing = entry.id; state.note = ''; paint(); }
    function stopEditing() { state.editing = null; paint(); }

    /** The form of a new line, or of the line being edited: saving reads the list again. */
    function formFor(entry) {
      var made = I.writtenView.form(entry, {
        save: function (topic, pages) {
          var saved = entry ? I.writtenApi.update(entry.id, topic, pages) : I.writtenApi.add(topic, pages);
          return saved.then(function () { state.editing = null; return load(); });
        },
        cancel: stopEditing,
        remove: function () { I.writtenApi.remove(entry.id).then(function () { state.editing = null; return load(); }); }
      });
      setTimeout(made.focus, 0);
      return made.node;
    }

    /** One line, or its form while it is being edited. */
    function rowOf(entry) {
      if (state.editing !== entry.id) return I.writtenView.row(entry, { open: open, edit: edit });
      return h('li', { class: 'written-item written-item-editing' }, formFor(entry));
    }

    /** The empty state with its two actions: scan the index page, or add a line. */
    function emptyState() {
      var scan = h('button', { class: 'paper-link', type: 'button', 'data-testid': 'written-scan', onclick: function () { BujoNav.router.scan(); } }, I.writtenCopy.scan);
      return state.editing === 'new' ? [] : [I.writtenView.empty(), h('p', { class: 'written-actions' }, scan, I.writtenView.addLink(addLine))];
    }

    function addLine() { state.editing = 'new'; state.note = ''; paint(); }

    /** The lines and, under them, the add link or the form of a new line. */
    function lines() {
      var list = h('ul', { class: 'written-list', 'data-testid': 'written-list' }, state.entries.map(rowOf));
      var tail = state.editing === 'new' ? formFor(null) : I.writtenView.addLink(addLine);
      return [list, state.note ? I.writtenView.note(state.note) : '', tail].filter(Boolean);
    }

    function paint() {
      if (state.failed) { node.replaceChildren(I.homeView.stateNote('error', load)); return; }
      if (!state.entries) { node.replaceChildren(); return; }
      var body = state.entries.length ? lines() : emptyState().concat(state.editing === 'new' ? [formFor(null)] : []);
      node.replaceChildren.apply(node, body);
    }

    /** Reads the lines of the index and draws them. */
    function load() {
      return I.writtenApi.list().then(function (answer) {
        state.entries = answer.entries;
        state.failed = false;
        paint();
      }, function () {
        state.failed = true;
        paint();
      });
    }

    /** Takes the pages the app knows from the home read and draws again. */
    function know(home) {
      state.known = I.writtenModel.lookup(home);
      paint();
    }

    return { node: node, load: load, paint: know };
  }

  I.written = { create: create };
})();
