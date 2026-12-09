/*
 * The tray of the scan camera screen: the photos taken so far and not yet read. It shows a counter, a strip of thumbnails (each with a small
 * remove x) and the Done button that hands the photos on. The pending rules (the max, adding, removing) are scan/batch.js; this file is the view.
 * In a migration (setMode('migrate')) each thumbnail also carries a role chip (yesterday, today, other page, see scan/migrate-roles.js) that a tap
 * cycles, and Done waits until there is one yesterday page and one more page; a hint line says what is missing.
 * A thumbnail is shown from a data: URL (the page's CSP allows data: images, not blob:), so no object URL is made and none has to be revoked;
 * the URL goes with its thumbnail when it is removed or the tray is cleared.
 * Needs ak-dom.js, copy.js, scan/copy.js, scan/batch.js, scan/migrate-roles.js, scan/thumb-url.js and glyph.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.scan = L.scan || {};

  /** One thumbnail for a file: the photo (shown once it is read and decoded), its remove button and its role chip. */
  function thumb(file, role, handlers) {
    var img = h('img', { alt: '', hidden: true });
    img.addEventListener('load', function () { img.hidden = false; });
    L.scan.thumbUrl.dataUrl(file).then(function (url) { img.src = url; }, function () { img.hidden = true; });
    var remove = h('button', { class: 'scan-thumb-remove', type: 'button', 'data-action': 'thumb-remove', onclick: handlers.remove },
      L.glyph.use('g-close', { viewBox: '0 0 24 24', width: 16, height: 16 }));
    var chip = h('button', { class: 'scan-role', type: 'button', 'data-action': 'thumb-role', onclick: handlers.cycle });
    var entry = { file: file, role: role, remove: remove, chip: chip };
    entry.node = h('li', { class: 'scan-thumb', 'data-testid': 'scan-thumb' }, img, remove, chip);
    return entry;
  }

  /**
   * Creates the tray. options.onDone(files, roles) runs when Done is tapped (roles is one role per file), options.onChange() after every change
   * (the camera screen uses it to disable the shutter at the max). The node is hidden while nothing is pending.
   */
  function create(options) {
    var copy = L.copy.scan.camera;
    var entries = [];
    var migrating = false;
    var count = h('span', { class: 'scan-tray-count', 'data-testid': 'scan-count' });
    var done = h('button', { class: 'scan-done', type: 'button', 'data-action': 'scan-done', onclick: function () { options.onDone(files(), roles()); } }, copy.done);
    var strip = h('ul', { class: 'scan-strip', 'data-testid': 'scan-strip', 'aria-label': copy.stripLabel });
    var need = h('p', { class: 'scan-tray-need', 'data-testid': 'scan-need', role: 'status' });
    var node = h('div', { class: 'scan-tray', 'data-testid': 'scan-tray', 'data-mode': 'pages', hidden: true }, h('div', { class: 'scan-tray-head' }, count, done), need, strip);

    function files() { return entries.map(function (entry) { return entry.file; }); }
    function roles() { return entries.map(function (entry) { return entry.role; }); }

    /** What is missing for a migration, as the hint under the counter ('' says nothing). */
    function missing() {
      return { yesterday: copy.needYesterday, other: copy.needOther }[L.scan.roles.problem(roles())] || '';
    }

    /** Redraws the counter, the strip, the role chips, the hint, Done and the spoken names from the entries. */
    function draw() {
      node.hidden = entries.length === 0;
      node.setAttribute('data-mode', migrating ? 'migrate' : 'pages');
      count.textContent = copy.count(entries.length, L.scan.batch.MAX_PAGES);
      strip.replaceChildren.apply(strip, entries.map(function (entry) { return entry.node; }));
      entries.forEach(function (entry, at) {
        entry.remove.setAttribute('aria-label', copy.remove(at + 1));
        entry.chip.textContent = copy.roles[entry.role];
        entry.chip.setAttribute('data-role', entry.role);
        entry.chip.setAttribute('aria-label', copy.roleLabel(entry.role, at + 1));
      });
      need.textContent = migrating ? missing() : '';
      need.hidden = need.textContent === '';
      done.disabled = migrating && missing() !== '';
      options.onChange();
    }

    function remove(entry) {
      entries = entries.filter(function (other) { return other !== entry; });
      draw();
    }

    function cycle(entry) {
      entry.role = L.scan.roles.next(entry.role);
      draw();
    }

    /** Adds photos up to the max. True when some did not fit. */
    function add(picked) {
      var room = L.scan.batch.collect(files(), picked);
      room.pending.slice(entries.length).forEach(function (file) {
        var entry = thumb(file, L.scan.roles.defaultRole(entries.length), { remove: function () { remove(entry); }, cycle: function () { cycle(entry); } });
        entries.push(entry);
      });
      draw();
      return room.full;
    }

    /** Switches between a scan of pages and a migration: only a migration shows the role chips and waits for its roles. */
    function setMode(mode) {
      migrating = mode === 'migrate';
      draw();
    }

    draw();
    return {
      node: node,
      add: add,
      setMode: setMode,
      count: function () { return entries.length; },
      isFull: function () { return L.scan.batch.isFull(entries); }
    };
  }

  L.scan.tray = { create: create };
})();
