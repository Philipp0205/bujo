/*
 * The scan camera screen (mock 03 and 04): a full-screen overlay with a frame, a day row, a gallery button and a shutter.
 * One photo from the shutter is added to the pages taken (scan/tray.js) and Done sends them on; the gallery hands over several pages at once,
 * or adds to the pages taken when there are some. The queue reads the pages of a scan one after another (one page reads like a lone photo).
 * Whether a page is a log or a note is decided in the review, not here.
 * The Pages | Migrate switch at the top turns the tray into a migration: each photo gets a role (scan/migrate-roles.js) and the day of yesterday's page is asked.
 * The shutter opens the phone camera and the gallery button the photo library, each through a file input,
 * so no live video is shown. The flow hands the photos to the background queue (scanq/), which keeps them on this device until the review, and closes this screen.
 * Needs ak-dom.js, copy.js, scan/copy.js, scan/model.js, scan/batch.js, scan/migrate-roles.js, scan/tray.js, glyph.js and nav/overlays.js. It is a Back layer: Back closes it like the close button.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.scan = L.scan || {};
  var INPUT_ID = 'scan-file';
  var GALLERY_ID = 'scan-gallery';

  /** The dot grid frame with a guide symbol: a bullet and a line. */
  function frame() {
    return h('div', { class: 'scan-frame', 'aria-hidden': 'true' }, L.glyph.use('g-scan-guide', { viewBox: '0 0 120 160' }));
  }

  /**
   * A day row: the day a page files on and a date input over it. Changing the day marks it picked, which beats the date on the page.
   * words is { label, text(heading), testid, field, quiet }; quiet leaves out the note after the day (a date on the page wins, picked by you).
   * pick() is the picked day, or null while it is still the default; follow(day) moves the default
   * (the row of yesterday follows the day of today's page); onPick() (optional) runs when the person picks.
   */
  function dayRow(copy, day, words, onPick) {
    var picked = null;
    var shown = day;
    var text = h('span', { class: 'scan-pickday-text', 'data-testid': words.testid + '-text' });
    var note = h('span', { class: 'scan-pickday-note', 'data-testid': words.testid + '-note' });
    var input = h('input', { class: 'scan-pickday-input', type: 'date', 'aria-label': words.label, 'data-field': words.field, value: day });
    function show() {
      text.textContent = words.text(L.dates.dayHeading(picked || shown));
      note.textContent = words.quiet ? '' : (picked ? copy.dayPicked : copy.dayDefault);
      note.hidden = words.quiet === true;
      input.value = picked || shown;
    }
    input.addEventListener('change', function () {
      if (!input.value) return;
      picked = input.value;
      show();
      if (onPick) onPick();
    });
    show();
    var node = h('label', { class: 'scan-pickday', 'data-testid': words.testid }, text, note, input);
    return { node: node, pick: function () { return picked; }, follow: function (next) { shown = next; show(); } };
  }

  /** A hidden file input. Only the camera one sets capture, so the gallery one can pick any existing photo, and only the gallery one takes several. */
  function fileInput(id, capture) {
    var attrs = { id: id, class: 'scan-input', type: 'file', accept: 'image/*', tabindex: '-1' };
    if (capture) attrs.capture = capture;
    else attrs.multiple = true;
    return h('input', attrs);
  }

  /** Sends the picked files to the same photo flow, then clears the input so the same photos can be picked again. */
  function feed(input, onPhotos) {
    input.addEventListener('change', function () {
      var files = Array.prototype.slice.call(input.files || []);
      input.value = '';
      if (files.length) onPhotos(files);
    });
  }

  /** The actions row under the day row: the gallery button left of the shutter. Each button opens its input. */
  function actions(copy, cameraInput, galleryInput) {
    var gallery = h('button', {
      class: 'scan-gallery',
      type: 'button',
      'aria-label': copy.gallery,
      'data-action': 'gallery',
      onclick: function () { galleryInput.click(); }
    }, L.glyph.use('g-gallery', { viewBox: '0 0 24 24', width: 24, height: 24 }));
    var shutter = h('button', { class: 'scan-shutter', type: 'button', 'aria-label': copy.shutter, 'data-action': 'shutter', onclick: function () { cameraInput.click(); } });
    return { row: h('div', { class: 'scan-actions' }, gallery, shutter), gallery: gallery, shutter: shutter };
  }

  /** The lines under the title of a targeted rescan: the page named, the step of the pages ("Page 2 of 3", several pages only) and the places skipped. Null without a target. */
  function targetBlock(copy, target) {
    if (!target) return null;
    var lines = [
      target.number ? h('p', { class: 'scan-target-page', 'data-testid': 'scan-target' }, copy.target(target.number)) : null,
      target.of > 1 ? h('p', { class: 'scan-target-step', 'data-testid': 'scan-target-step' }, copy.targetStep(target.at, target.of)) : null,
      target.skipped ? h('p', { class: 'scan-target-step', 'data-testid': 'scan-target-skipped' }, copy.targetSkipped(target.skipped)) : null
    ];
    return h('div', { class: 'scan-target' }, lines.filter(Boolean));
  }

  /** The handle the flow drives: an error line and close. */
  function controls(node, slot) {
    return {
      /** Shows or clears one line of trouble. The camera stays open so the person can try again. */
      error: function (message) { Bujo.say(slot, message); },
      close: function () {
        node.remove();
        BujoNav.overlays.release('camera');
      }
    };
  }

  /** The switch at the top of the screen: Pages (a scan as before) or Migrate (yesterday, today and the pages items went to). onMode(mode) runs on a tap. */
  function modeSwitch(copy, onMode) {
    var buttons = {};
    var node = h('div', { class: 'scan-modes', role: 'group', 'aria-label': copy.modes.group, 'data-testid': 'scan-modes' });
    ['pages', 'migrate'].forEach(function (mode) {
      buttons[mode] = h('button', { class: 'scan-mode', type: 'button', 'data-mode': mode, onclick: function () { onMode(mode); } }, copy.modes[mode]);
      node.appendChild(buttons[mode]);
    });
    return { node: node, show: function (mode) { Object.keys(buttons).forEach(function (key) { buttons[key].setAttribute('aria-pressed', key === mode ? 'true' : 'false'); }); } };
  }

  /** The two day rows: the day of today's page (a picked day beats the date on the page) and, in a migration, the day of yesterday's page, which follows it until picked. */
  function dayRows(copy, day) {
    var yesterday = dayRow(copy, L.scan.roles.yesterdayOf(day), { label: copy.yesterdayLabel, text: copy.yesterday, testid: 'scan-pick-yesterday', field: 'scan-yesterday', quiet: true });
    var today = dayRow(copy, day, { label: copy.dayLabel, text: copy.day, testid: 'scan-pick', field: 'scan-day' }, function () {
      yesterday.follow(L.scan.roles.yesterdayOf(today.pick()));
    });
    yesterday.node.hidden = true;
    return { today: today, yesterday: yesterday };
  }

  /**
   * Opens the screen. options.day is the day it offers to file on, options.onPhotos(files, pickedDay, migrate) gets the photos (the pages taken
   * with the shutter once Done is tapped, or the gallery's pick), the day the person picked on this screen (null when they did not) and, in a migration,
   * { roles, yesterday } (one role per photo, the day of yesterday's page); options.onClose() is the close button.
   * With options.single (a rescan of one page or note) a shutter photo goes straight to onPhotos, as there is nothing to collect.
   * With options.autoCapture the camera input opens at once (call it inside a tap, or the browser may refuse); the screen stays up under it.
   * options.target ({ number, at, of, skipped }) names the page of a targeted rescan under the title.
   * options.modes shows the Pages | Migrate switch (a plain scan only).
   */
  function open(options) {
    var copy = L.copy.scan.camera;
    var slot = h('div', { class: 'scan-slot', 'aria-live': 'polite' });
    var cameraInput = fileInput(INPUT_ID, 'environment');
    var galleryInput = fileInput(GALLERY_ID, null);
    var buttons = actions(copy, cameraInput, galleryInput);
    var title = h('h2', { class: 'scan-title', id: 'scan-title' }, copy.title);
    var instruction = h('p', { class: 'scan-instruction' }, copy.instruction);
    var close = h('button', { class: 'scan-close', type: 'button', 'aria-label': copy.close, 'data-action': 'scan-close', onclick: options.onClose },
      L.glyph.use('g-close', { viewBox: '0 0 24 24', width: 24, height: 24 }));
    var days = dayRows(copy, options.day);
    var hint = h('p', { class: 'scan-hint', 'data-testid': 'scan-gallery-hint' });
    var mode = 'pages';
    var tray = null;
    var switcher = modeSwitch(copy, function (next) { setMode(next); });

    /** Greys the shutter at the max, and words the hint for it. */
    function sync() {
      var full = !!tray && tray.isFull();
      buttons.shutter.disabled = full;
      hint.textContent = full ? copy.maxHint(L.scan.batch.MAX_PAGES) : (mode === 'migrate' ? copy.migrateHint : copy.galleryHint(L.scan.batch.MAX_PAGES));
    }
    /** Switches the scan between pages and a migration: the tray shows or hides its role chips, the row of yesterday's day shows or hides. */
    function setMode(next) {
      mode = next;
      switcher.show(mode);
      days.yesterday.node.hidden = mode !== 'migrate';
      tray.setMode(mode);
    }
    /** The extra of a migration: one role per photo and the day of yesterday's page, or null for a scan of pages. */
    function migration(roles) {
      if (mode !== 'migrate') return null;
      return { roles: roles, yesterday: days.yesterday.pick() || L.scan.roles.yesterdayOf(days.today.pick() || options.day) };
    }
    tray = L.scan.tray.create({ onDone: function (files, roles) { options.onPhotos(files, days.today.pick(), migration(roles)); }, onChange: sync });
    switcher.show(mode);
    var node = h('div', { class: 'scan-screen', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'scan-title', 'data-testid': 'scan-screen' },
      h('div', { class: 'scan-top' }, close, title), options.modes ? switcher.node : null, targetBlock(copy, options.target), frame(), instruction, slot,
      days.today.node, days.yesterday.node, tray.node, buttons.row, hint, cameraInput, galleryInput);

    /** The pages the person adds: they wait in the tray for Done, and a pick past the max says so. */
    function take(files) {
      Bujo.say(slot, tray.add(files) ? L.copy.scan.errors.tooMany(L.scan.batch.MAX_PAGES) : '');
    }
    function photos(files) { options.onPhotos(files, days.today.pick(), null); }
    feed(cameraInput, options.single ? photos : take);
    feed(galleryInput, function (files) { if (tray.count() || mode === 'migrate') take(files); else photos(files); });
    node.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') options.onClose();
    });
    document.body.appendChild(node);
    buttons.shutter.focus({ preventScroll: true });
    BujoNav.overlays.open('camera', options.onClose);
    if (options.autoCapture) cameraInput.click();

    return controls(node, slot);
  }

  L.scan.camera = { open: open };
})();
