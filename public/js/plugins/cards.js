/*
 * One plugin card of the Plugins page: name, description and the switch, or a quiet "Always on" for a core plugin.
 * A tap on the switch saves the choice through the registry and paints the card in place, so nothing re-renders.
 * Needs ak-dom.js, plugins/copy.js and plugins/registry.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var P = window.BujoPlugins;

  /** Paints the switch for the current state. */
  function paint(button, on) {
    button.setAttribute('aria-checked', on ? 'true' : 'false');
    button.classList.toggle('ak-toggle-on', on);
    button.textContent = on ? P.copy.on : P.copy.off;
  }

  /** The switch of one plugin. */
  function toggle(manifest, enabled) {
    var button = h('button', { type: 'button', role: 'switch', class: 'ak-toggle bj-plugin-switch', 'data-action': 'toggle-plugin', 'aria-label': P.copy.toggleLabel(manifest.name), onclick: function () {
      var next = !P.registry.isEnabled(manifest.id);
      P.registry.setEnabled(manifest.id, next);
      paint(button, next);
    } });
    paint(button, enabled);
    return button;
  }

  /** The control at the foot of a card: the switch, or the "Always on" label for a core plugin. */
  function control(entry) {
    if (entry.core) return h('span', { class: 'bj-plugin-core', 'data-plugin-core': entry.manifest.id }, P.copy.alwaysOn);
    return toggle(entry.manifest, entry.enabled);
  }

  /** One card: title and description on top, the control below. */
  function card(entry) {
    var m = entry.manifest;
    return h('li', { class: 'bj-plugin-card', 'data-plugin-id': m.id },
      h('p', { class: 'bj-plugin-name' }, m.name),
      h('p', { class: 'bj-plugin-desc' }, m.description),
      control(entry));
  }

  P.cards = { card: card };
})();
