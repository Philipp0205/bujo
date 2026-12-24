/*
 * The four tab icons (Index, Today, Migrate and the camera of Scan) as inline SVG nodes, drawn with the same fine pen line as the paper glyphs.
 * The kit adds ak-tab-icon.
 */
(function () {
  'use strict';

  var N = window.BujoNav = window.BujoNav || {};
  var NS = 'http://www.w3.org/2000/svg';

  /** The parts of each icon: [element, attributes]. Strokes use the text colour, so the tab colour decides the ink. */
  var PARTS = {
    scan: [
      ['rect', { x: 3.25, y: 7.75, width: 17.5, height: 12, rx: 3.25, 'stroke-width': 1.4 }],
      ['circle', { cx: 12, cy: 13.75, r: 3.35, 'stroke-width': 1.4 }],
      ['path', { d: 'M9 7.75V6.4c0-.5.4-.9.9-.9h4.2c.5 0 .9.4.9.9v1.35', 'stroke-width': 1.4 }]
    ],
    heft: [
      ['path', { d: 'M5 4.5h14v15H5z' }],
      ['path', { d: 'M8.5 9h7M8.5 12h7M8.5 15h4', 'stroke-width': 1.4 }],
      ['path', { d: 'M15 4.5v5l1.5-1.2L18 9.5v-5', 'stroke-width': 1.2, 'stroke-linecap': 'butt', 'stroke-linejoin': 'miter' }]
    ],
    journal: [
      ['path', { d: 'M6 4.5h12v15H6z' }],
      ['path', { d: 'M14 4.5v6l1.6-1.3 1.6 1.3v-6', fill: 'currentColor', stroke: 'none' }]
    ],
    open: [
      ['path', { d: 'M4 12h13M13 7.5l4.5 4.5-4.5 4.5' }],
      ['path', { d: 'M20 5v14' }]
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
