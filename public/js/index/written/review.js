/*
 * The review sheet of a scanned index page: the lines read from the page (topic and page numbers), editable, and one button that adds them to the
 * handwritten index of the notebook (a topic that is there already takes the new pages, so a rescan never duplicates). Nothing is written before
 * that button. open({ lines, steps, onAdded(entries), onClosed() }) answers the sheet. steps is the page steps node of a batch (or null).
 * Needs ak-dom.js, ak-sheet.js, nav/overlays.js, core.js (Bujo.say), index/written/copy.js and index/written/api.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var I = window.BujoIndex = window.BujoIndex || {};

  /** One editable line: topic and pages fields and a button that leaves the line out. */
  function rowOf(item, onChange, onLeave) {
    var copy = I.writtenCopy;
    var topic = h('input', { class: 'written-input written-input-topic', type: 'text', maxlength: '80', 'aria-label': copy.topic, 'data-testid': 'index-review-topic', value: item.topic });
    var pages = h('input', { class: 'written-input written-input-pages', type: 'text', maxlength: '40', 'aria-label': copy.pages, 'data-testid': 'index-review-pages', value: item.pages });
    var leave = h('button', { class: 'paper-link written-leave', type: 'button', 'data-testid': 'index-review-remove', 'aria-label': copy.review.removeLine(item.topic), onclick: onLeave }, '\u00d7');
    topic.addEventListener('input', function () { item.topic = topic.value; onChange(); });
    pages.addEventListener('input', function () { item.pages = pages.value; });
    return h('li', { class: 'written-review-row', 'data-testid': 'index-review-row' }, topic, pages, leave);
  }

  /** The lines that would be added: those with a topic. */
  function kept(items) {
    return items.map(function (item) { return { topic: item.topic.trim(), pages: item.pages.trim() }; }).filter(function (line) { return line.topic !== ''; });
  }

  /** Opens the sheet. */
  function open(options) {
    var copy = I.writtenCopy.review;
    var items = options.lines.map(function (line) { return { topic: line.topic, pages: line.pages }; });
    var list = h('ul', { class: 'written-review-list', 'data-testid': 'index-review-list', 'aria-label': copy.lines });
    var slot = h('div', { class: 'sheet-slot', 'aria-live': 'polite' });
    var add = h('button', { class: 'ak-btn ak-btn-accent', type: 'button', 'data-action': 'index-apply', 'data-testid': 'index-review-apply' });
    var sheet = null;

    function label() {
      var count = kept(items).length;
      add.textContent = count ? copy.add(count) : copy.none;
      add.disabled = count === 0;
    }

    function draw() {
      list.replaceChildren.apply(list, items.map(function (item) {
        return rowOf(item, label, function () { items.splice(items.indexOf(item), 1); draw(); });
      }));
      label();
    }

    add.addEventListener('click', function () {
      if (add.disabled) return;
      add.disabled = true;
      I.writtenApi.merge(kept(items)).then(function (entries) {
        sheet.close();
        options.onAdded(entries);
      }, function (error) {
        label();
        Bujo.say(slot, error && error.message ? error.message : copy.failed);
      });
    });

    var node = h('div', { class: 'ak-sheet sheet-entry sheet-scan sheet-index-review', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'index-review-title', 'data-testid': 'index-review' },
      h('div', { class: 'ak-sheet-head' }, h('div', { class: 'ak-grabber' }), h('h2', { class: 'sheet-title', id: 'index-review-title' }, copy.title),
        h('p', { class: 'sheet-sub', 'data-testid': 'index-review-sub' }, copy.sub)),
      h('div', { class: 'ak-sheet-scroll' }, slot, options.steps, list),
      h('div', { class: 'ak-sheet-dock' }, add));
    draw();
    sheet = BujoNav.overlays.showSheet(node, { onClose: options.onClosed });
    return sheet;
  }

  I.writtenReview = { open: open };
})();
