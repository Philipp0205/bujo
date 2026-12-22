/*
 * The four tab icons (Inbox, Open, Journal and the camera of Scan) as inline SVG nodes, drawn with the same fine pen line as the paper glyphs.
 * The kit adds ak-tab-icon.
 */
(function () {
  'use strict';

  var N = window.BujoNav = window.BujoNav || {};
  var NS = 'http://www.w3.org/2000/svg';

  /** The parts of each icon: [element, attributes]. Strokes use the text colour, so the tab colour decides the ink. */
  var PARTS = {
    inbox: [
      ['path', { d: 'M4.5 13.5l2.2-7.2A1.5 1.5 0 0 1 8.1 5.25h7.8a1.5 1.5 0 0 1 1.4 1.05l2.2 7.2' }],
      ['path', { d: 'M4.5 13.5v4.25a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5V13.5h-4.2a2.4 2.4 0 0 1-2.3 1.75h-2a2.4 2.4 0 0 1-2.3-1.75z' }]
    ],
    open: [
      ['circle', { cx: 5.5, cy: 7, r: 1.2, fill: 'currentColor', stroke: 'none' }],
      ['circle', { cx: 5.5, cy: 12, r: 1.2, fill: 'currentColor', stroke: 'none' }],
      ['circle', { cx: 5.5, cy: 17, r: 1.2, fill: 'currentColor', stroke: 'none' }],
      ['path', { d: 'M10 7h9M10 12h9M10 17h9' }]
    ],
    scan: [
      ['rect', { x: 3.25, y: 7.75, width: 17.5, height: 12, rx: 3.25 }],
      ['circle', { cx: 12, cy: 13.75, r: 3.35 }],
      ['path', { d: 'M9 7.75V6.4c0-.5.4-.9.9-.9h4.2c.5 0 .9.4.9.9v1.35' }]
    ],
    heft: [
      ['path', { d: 'M7 3.75h10.25A1.25 1.25 0 0 1 18.5 5v14a1.25 1.25 0 0 1-1.25 1.25H7A1.75 1.75 0 0 1 5.25 18.5v-13A1.75 1.75 0 0 1 7 3.75z' }],
      ['path', { d: 'M5.25 18.5A1.75 1.75 0 0 1 7 16.75h11.5M9 8h6M9 11.5h4' }]
    ],
    journal: [
      ['circle', { cx: 5.5, cy: 7, r: 1.2, fill: 'currentColor', stroke: 'none' }],
      ['circle', { cx: 5.5, cy: 12, r: 1.2, fill: 'currentColor', stroke: 'none' }],
      ['circle', { cx: 5.5, cy: 17, r: 1.2, fill: 'currentColor', stroke: 'none' }],
      ['path', { d: 'M10 7h9M10 12h9M10 17h9' }]
    ]
  };

  /** A new <svg> node for the tab with this id. */
  function icon(id) {
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.5');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    PARTS[id].forEach(function (part) {
      var node = document.createElementNS(NS, part[0]);
      Object.keys(part[1]).forEach(function (key) { node.setAttribute(key, String(part[1][key])); });
      svg.appendChild(node);
    });
    return svg;
  }

  N.icons = { icon: icon };
})();
