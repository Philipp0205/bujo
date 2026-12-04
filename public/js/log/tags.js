/*
 * The pen colour of a tag. Tags compare ignoring case, so a word keeps its colour in any spelling. No DOM, no fetch, no strings.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};

  /** The pen colours a tag can take. Time is always ochre and is not in this list. The colours live in ink-script.css. */
  var HUES = ['sage', 'sky', 'leaf', 'clay', 'brick'];

  function key(tag) { return String(tag).trim().toLowerCase(); }

  /** The ink hue of a tag, stable for the same word in any case, so a tag keeps its pen colour on every row. */
  function hueOf(tag) {
    var word = key(tag);
    var hash = 0;
    for (var i = 0; i < word.length; i++) hash = (hash * 31 + word.charCodeAt(i)) % 100003;
    return HUES[hash % HUES.length];
  }

  L.tags = { HUES: HUES, hueOf: hueOf };
})();
