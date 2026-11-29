/*
 * The plugin manifest shape and its check. Plain JS, no DOM, no strings for the UI.
 *
 * @typedef {Object} Contributes
 * @property {Array<{id: string, slot: string, [key: string]: *}>} [views]  slot 'notebook': order, entry(count, onOpen), open(root, handlers), close(), isOpen(); slot 'page': path, title
 * @property {Array<{id: string, title: string, run: Function}>} [commands]
 * @property {Array<{id: string, [key: string]: *}>} [renderers]    entry row renderers, one per entry type
 * @property {Array<{id: string, [key: string]: *}>} [scanParsers]  one per scan page kind
 * @property {Array<{id: string, order: number, section: Function}>} [settings]  settings sections, sorted by order; section() returns a node
 * @property {Array<{id: string, cue: Function}>} [cues]            feedback cues; cue(kind) plays one
 * @property {Array<{id: string, order: number, onOpen?: Function, onApplied?: Function}>} [logNudges]  nudges at two moments: the log opened, a scan applied
 * @property {Array<{id: string, kind: string, options: Function}>} [suggestions]  suggestion strip providers; kind is 'tag' or 'date', options(token, ctx) returns a list
 * @property {Array<{id: string, order: number, label: string, testid: string, run: Function}>} [notebookActions]  start buttons on the open notebook; run(ctx) with ctx = { detail, refresh(), openCollection(collection) }
 * @property {Array<{id: string, kind: string, order: number, sprite: string, writable: boolean, scan: boolean, text?: string, draw: Function}>} [symbols]  bullets; kind is the bullet kind, writable = a person writes it, scan = the scan review offers it, text = the clipboard bullet, draw(pen) returns the pen strokes
 * @property {Array<{id: string, order: number, label: string, testid: string, run: Function}>} [selectActions]  buttons in the select bar after Copy; run(ctx) with ctx = { entries, host, done(failed) }; disabled while nothing is ticked
 * @property {Array<{id: string, order: number, label: string, testid: string, hint?: Function, when?: Function, run: Function}>} [entryActions]  rows of the type picker under the important switch; hint(entry) text, when(entry) boolean; run(ctx) with ctx = { entry, close(), save(body) }
 * @property {Array<{id: string, kind: string, drag: {init: Function, start: Function, move: Function, end: Function, cancel: Function, defer: Function}}>} [entryGestures]  row gestures; kind 'drag' is the hold-and-drag reorder, init(ctx) with ctx = { root, onDrop(slot, ids) }
 * @property {Array<{id: string, type: 'log' | 'collection', sub: string, order: number, label: string}>} [scanKinds]  choices of step 2 of the scan page type picker; the kernel adds Daily first in the log
 *
 * @typedef {Object} Manifest
 * @property {string} id            dotted lower-case id, for example "bujo.bulk-delete"
 * @property {string} name          shown in Settings > Plugins
 * @property {number} version       whole number, bumped on each release
 * @property {string} description   one line, shown in Settings > Plugins
 * @property {string[]} permissions what the plugin may do; "network" is the only one so far and is off unless listed
 * @property {boolean} [core]       always on: a saved "off" is ignored and it cannot be switched off
 * @property {Contributes} contributes
 */
(function () {
  'use strict';

  var P = window.BujoPlugins = window.BujoPlugins || {};

  var ID = /^[a-z0-9]+(\.[a-z0-9-]+)+$/;
  var KINDS = ['views', 'commands', 'renderers', 'scanParsers', 'settings', 'cues', 'logNudges', 'suggestions', 'notebookActions', 'symbols', 'selectActions', 'entryActions', 'entryGestures', 'scanKinds'];
  var PERMISSIONS = ['network'];

  function isText(value) { return typeof value === 'string' && value.trim() !== ''; }

  /** Problems of one logNudges item: a number order and at least one of onOpen, onApplied (each a function when given). */
  function nudgeProblems(item) {
    var open = item.onOpen;
    var applied = item.onApplied;
    var bad = (open !== undefined && typeof open !== 'function') || (applied !== undefined && typeof applied !== 'function');
    var found = [];
    if (typeof item.order !== 'number') found.push('logNudges "' + item.id + '" needs an order number');
    if (bad || (open === undefined && applied === undefined)) found.push('logNudges "' + item.id + '" needs an onOpen or onApplied function');
    return found;
  }

  /** Problems of one notebookActions item: a number order, a text label and testid, and a run function. */
  function actionProblems(item) {
    var ok = typeof item.order === 'number' && isText(item.label) && isText(item.testid) && typeof item.run === 'function';
    return ok ? [] : ['notebookActions "' + item.id + '" needs an order number, a label, a testid and a run function'];
  }

  /** Problems of one selectActions or entryActions item: a number order, a text label and testid, a run function, and for entryActions hint and when as functions when given. */
  function pickActionProblems(kind, item) {
    var ok = typeof item.order === 'number' && isText(item.label) && isText(item.testid) && typeof item.run === 'function';
    if (kind === 'entryActions') ok = ok && ['hint', 'when'].every(function (key) { return item[key] === undefined || typeof item[key] === 'function'; });
    return ok ? [] : [kind + ' "' + item.id + '" needs an order number, a label, a testid and a run function' + (kind === 'entryActions' ? ' (hint and when are functions when given)' : '')];
  }

  /** Problems of one entryGestures item: a kind of 'drag' and a drag object with init, start, move, end, cancel and defer functions. */
  function gestureProblems(item) {
    var drag = item.drag;
    var ok = item.kind === 'drag' && drag && typeof drag === 'object' &&
      ['init', 'start', 'move', 'end', 'cancel', 'defer'].every(function (key) { return typeof drag[key] === 'function'; });
    return ok ? [] : ['entryGestures "' + item.id + '" needs a kind of drag and a drag with init, start, move, end, cancel and defer functions'];
  }

  /** Problems of one scanKinds item: a type of log or collection, a text sub and label, and a number order. */
  function scanKindProblems(item) {
    var ok = (item.type === 'log' || item.type === 'collection') && isText(item.sub) && isText(item.label) && typeof item.order === 'number';
    return ok ? [] : ['scanKinds "' + item.id + '" needs a type of log or collection, a sub, a label and an order number'];
  }

  /** Problems of one symbols item: a text kind and sprite, a number order, boolean writable and scan, a draw function, and a text when given. */
  function symbolProblems(item) {
    var ok = isText(item.kind) && isText(item.sprite) && typeof item.order === 'number' && typeof item.writable === 'boolean' &&
      typeof item.scan === 'boolean' && typeof item.draw === 'function' && (item.text === undefined || typeof item.text === 'string');
    return ok ? [] : ['symbols "' + item.id + '" needs a kind, an order number, a sprite, writable and scan booleans, a draw function and, when given, a text string'];
  }

  /** Problems of one views item: a slot of notebook (order, entry, open, close, isOpen), page (a path from "/" and a title) or log (view, order, label, body). */
  function viewProblems(item) {
    var name = 'views "' + item.id + '"';
    if (item.slot === 'page') {
      var okPath = isText(item.path) && item.path.charAt(0) === '/';
      return (okPath && isText(item.title)) ? [] : [name + ' (page) needs a path starting with "/" and a title'];
    }
    if (item.slot === 'log') {
      var okLog = isText(item.view) && typeof item.order === 'number' && isText(item.label) && typeof item.body === 'function';
      return okLog ? [] : [name + ' (log) needs a view, an order number, a label and a body function'];
    }
    if (item.slot !== 'notebook') return [name + ' needs a slot of notebook, page or log'];
    var fns = ['entry', 'open', 'close', 'isOpen'].filter(function (key) { return typeof item[key] !== 'function'; });
    var found = typeof item.order === 'number' ? [] : [name + ' (notebook) needs an order number'];
    if (fns.length) found.push(name + ' (notebook) needs the functions ' + fns.join(', '));
    return found;
  }

  /** Problems with one contribution list: an array of objects, each with a text id, unique in the list. */
  function checkList(kind, list) {
    if (!Array.isArray(list)) return [kind + ' must be an array'];
    var seen = {};
    var problems = [];
    list.forEach(function (item, at) {
      if (!item || typeof item !== 'object' || !isText(item.id)) { problems.push(kind + '[' + at + '] needs an id'); return; }
      if (seen[item.id]) problems.push(kind + ' id "' + item.id + '" is listed twice');
      seen[item.id] = true;
      if (kind === 'commands' && typeof item.run !== 'function') problems.push('command "' + item.id + '" needs a run function');
      if (kind === 'settings' && (typeof item.section !== 'function' || typeof item.order !== 'number')) problems.push('settings "' + item.id + '" needs an order number and a section function');
      if (kind === 'cues' && typeof item.cue !== 'function') problems.push('cue "' + item.id + '" needs a cue function');
      if (kind === 'logNudges') problems.push.apply(problems, nudgeProblems(item));
      if (kind === 'notebookActions') problems.push.apply(problems, actionProblems(item));
      if (kind === 'selectActions' || kind === 'entryActions') problems.push.apply(problems, pickActionProblems(kind, item));
      if (kind === 'entryGestures') problems.push.apply(problems, gestureProblems(item));
      if (kind === 'views') problems.push.apply(problems, viewProblems(item));
      if (kind === 'symbols') problems.push.apply(problems, symbolProblems(item));
      if (kind === 'scanKinds') problems.push.apply(problems, scanKindProblems(item));
      if (kind === 'suggestions' && ((item.kind !== 'tag' && item.kind !== 'date') || typeof item.options !== 'function')) problems.push('suggestions "' + item.id + '" needs a kind of tag or date and an options function');
    });
    return problems;
  }

  /** All problems of a manifest, as a list of short sentences. Empty means it is good. */
  function problems(manifest) {
    if (!manifest || typeof manifest !== 'object') return ['manifest must be an object'];
    var found = [];
    if (!isText(manifest.id) || !ID.test(manifest.id)) found.push('id must look like "vendor.name"');
    if (!isText(manifest.name)) found.push('name is required');
    if (!isText(manifest.description)) found.push('description is required');
    if (typeof manifest.version !== 'number' || manifest.version < 1 || Math.floor(manifest.version) !== manifest.version) found.push('version must be a whole number from 1');
    if (manifest.core !== undefined && typeof manifest.core !== 'boolean') found.push('core must be true or false');
    if (!Array.isArray(manifest.permissions)) found.push('permissions must be an array');
    else manifest.permissions.forEach(function (name) { if (PERMISSIONS.indexOf(name) < 0) found.push('unknown permission "' + name + '"'); });
    var contributes = manifest.contributes;
    if (!contributes || typeof contributes !== 'object') return found.concat('contributes is required');
    Object.keys(contributes).forEach(function (kind) { if (KINDS.indexOf(kind) < 0) found.push('unknown contribution type "' + kind + '"'); });
    KINDS.forEach(function (kind) { if (contributes[kind] !== undefined) found = found.concat(checkList(kind, contributes[kind])); });
    return found;
  }

  /** Throws one error naming the plugin and every problem, so a bad manifest is refused when it registers. */
  function check(manifest) {
    var found = problems(manifest);
    if (found.length) throw new Error('Invalid plugin manifest' + (manifest && manifest.id ? ' (' + manifest.id + ')' : '') + ': ' + found.join('; '));
  }

  P.manifest = { KINDS: KINDS, problems: problems, check: check };
})();
