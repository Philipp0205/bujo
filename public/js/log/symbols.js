/*
 * The bullets: each one as { kind, order, sprite, writable, scan, text?, draw(pen) } (sprite id, whether a person writes it, whether the scan review
 * offers it, the clipboard bullet and the pen strokes), and the lookups over them: all in order, one by kind, the kinds a person writes and the kinds
 * the scan review offers. The pen helpers (dot, stroke, circle) stay in log/ink/bullet-model.js and are handed to draw(pen). The server side
 * (src/log/scan/parse.ts) holds the scan symbol table. No DOM.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};

  /** One symbol item. Every bullet is offered in scan review; the text is the clipboard bullet and is left out when the kind has none. */
  function symbol(kind, order, sprite, writable, text, draw) {
    var item = { kind: kind, order: order, sprite: sprite, writable: writable, scan: true, draw: draw };
    if (text !== undefined) item.text = text;
    return item;
  }

  var WRITE = true;
  var SCAN_ONLY = false;

  /** The eight bullets, in the order the pickers list them (dropped last, it is only offered where a scan is reviewed). */
  var SYMBOLS = [
    symbol('task', 10, 'g-task', WRITE, '\u2022', function (pen) { return [pen.dot()]; }),
    // The ^ of an agent task: two bowed strokes that meet at the top. A paste of an agent task writes the task bullet.
    symbol('agent', 20, 'g-agent', WRITE, undefined, function (pen) { return [pen.stroke([4, 11.4], [8, 4.6], 1.5), pen.stroke([8, 4.6], [12, 11.4], 1.4)]; }),
    symbol('note', 30, 'g-note', WRITE, '\u2013', function (pen) { return [pen.stroke([3.4, 8], [12.6, 8], 1.4)]; }),
    symbol('event', 40, 'g-event', WRITE, '\u25cb', function (pen) { return [pen.circle()]; }),
    symbol('done', 50, 'g-done', WRITE, 'x', function (pen) { return [pen.stroke([4.8, 4.8], [11.2, 11.2], 1.5), pen.stroke([11.2, 4.8], [4.8, 11.2], 1.4)]; }),
    symbol('migrated', 60, 'g-moved', WRITE, '>', function (pen) { return [pen.stroke([5.8, 4.4], [10.6, 8], 1.4), pen.stroke([10.6, 8], [5.8, 11.6], 1.4)]; }),
    symbol('scheduled', 70, 'g-sched', WRITE, '<', function (pen) { return [pen.stroke([10.2, 4.4], [5.4, 8], 1.4), pen.stroke([5.4, 8], [10.2, 11.6], 1.4)]; }),
    symbol('dropped', 80, 'g-dropped', SCAN_ONLY, '~', function (pen) { return [pen.dot(), pen.stroke([3.8, 12.2], [12.2, 3.8], 1.5)]; })
  ];

  /** The symbols, lowest order first. */
  function all() {
    return SYMBOLS.slice();
  }

  /** The symbol of a bullet kind, or null when there is none. */
  function byKind(kind) {
    return SYMBOLS.filter(function (item) { return item.kind === kind; })[0] || null;
  }

  /** The kinds of the symbols that pass a flag, in order. */
  function kindsWhere(flag) {
    return SYMBOLS.filter(function (item) { return item[flag]; }).map(function (item) { return item.kind; });
  }

  /** The kinds a person writes where a type is picked. */
  function writable() { return kindsWhere('writable'); }

  /** The kinds the scan review offers. */
  function scanKinds() { return kindsWhere('scan'); }

  L.symbols = { all: all, byKind: byKind, writable: writable, scanKinds: scanKinds };
})();
