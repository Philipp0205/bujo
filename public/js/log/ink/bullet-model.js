/*
 * Pure model of the pen-stroke bullets: the strokes of a task dot, an agent ^, a done x, a > or <, a note dash, an event circle and a dropped dot with a short diagonal slash through its middle.
 * strokes(type, seed) gives { viewBox, strokes: [{ d, width }] } in a 16 by 16 box. The same type and seed always give the same
 * strokes (the seed is the entry id), a different seed wobbles a little differently. No DOM, no strings.
 * Needs scan/scribble.js (seedOf, random, smooth) and symbols.js (the strokes of each bullet come from the `symbols` plugins).
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.ink = L.ink || {};

  var BOX = '0 0 16 16';
  var JITTER = 0.7;

  /** The pen's width for a stroke: the base width, varied a little so no two strokes are the same weight. */
  function width(next, base) {
    return Math.round((base + (next() - 0.5) * 0.3) * 100) / 100;
  }

  /** A point nudged by the pen's jitter. */
  function nudge(next, x, y) {
    return { x: x + (next() - 0.5) * JITTER, y: y + (next() - 0.5) * JITTER };
  }

  /** A slightly bowed pen line from one point to another, as three points. */
  function line(next, from, to) {
    var mid = nudge(next, (from.x + to.x) / 2, (from.y + to.y) / 2);
    return L.scan.scribble.smooth([nudge(next, from.x, from.y), mid, nudge(next, to.x, to.y)]);
  }

  /** One stroke of the strokes list. */
  function stroke(next, from, to, base) {
    return { d: line(next, { x: from[0], y: from[1] }, { x: to[0], y: to[1] }), width: width(next, base) };
  }

  /** The task dot: a very short pen press, a little oval that is never quite round. */
  function dot(next) {
    var x = 8 + (next() - 0.5) * 0.5;
    var y = 8 + (next() - 0.5) * 0.5;
    var path = 'M' + (x - 0.4).toFixed(1) + ' ' + (y - 0.2).toFixed(1) + ' L' + (x + 0.5).toFixed(1) + ' ' + (y + 0.3).toFixed(1);
    return { d: path, width: width(next, 3.9) };
  }

  /** The event circle: one pen pass around, a little past where it started, and a hair off round. */
  function circle(next) {
    var start = -2.4 + next() * 1.2;
    var sweep = 6.5 + next() * 0.5;
    var points = [];
    for (var step = 0; step <= 10; step++) {
      var angle = start + sweep * step / 10;
      var radius = 3.4 + (next() - 0.5) * 0.5 + 0.25 * step / 10;
      points.push({ x: 8 + radius * Math.cos(angle), y: 8 + radius * Math.sin(angle) });
    }
    return { d: L.scan.scribble.smooth(points), width: width(next, 1.4) };
  }

  /** The bullet kind an entry shows: "agent" for an open agent task (the ^), else its type. A done, moved, scheduled or dropped agent task shows its own bullet. */
  function kindOf(entry) {
    return entry.type === 'task' && entry.agent === true ? 'agent' : entry.type;
  }

  /** The fields a pick of a bullet kind sets. Agent and Task are both a task and set the flag; any other type leaves the flag as it is (the agent identity survives done, moved and scheduled). */
  function fieldsOf(kind) {
    if (kind === 'agent') return { type: 'task', agent: true };
    if (kind === 'task') return { type: 'task', agent: false };
    return { type: kind };
  }

  /** The pen of one bullet: the helpers bound to its seeded random source, so a symbol's draw(pen) makes the same calls in the same order as before. */
  function penOf(next) {
    return {
      dot: function () { return dot(next); },
      stroke: function (from, to, base) { return stroke(next, from, to, base); },
      circle: function () { return circle(next); }
    };
  }

  /** The pen strokes of a bullet type, drawn from a seed by its symbol (log/symbols.js). Null for a type with no bullet. */
  function strokes(type, seed) {
    var symbol = L.symbols.byKind(type);
    if (!symbol) return null;
    var next = L.scan.scribble.random(L.scan.scribble.seedOf(type + ':' + seed));
    return { viewBox: BOX, strokes: symbol.draw(penOf(next)) };
  }

  L.ink.bulletModel = { strokes: strokes, kindOf: kindOf, fieldsOf: fieldsOf };
})();
