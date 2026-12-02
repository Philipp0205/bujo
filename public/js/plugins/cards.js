/*
 * One plugin card of the Plugins page. An optional plugin's card is one switch button: a press anywhere on it saves the choice
 * through the registry and paints the card in place, so nothing re-renders. A core plugin's card is plain text with "Always on".
 * Needs ak-dom.js, plugins/copy.js and plugins/registry.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var P = window.BujoPlugins;

  /** Paints the card for the current state: the switch state, the on/off look and the small label. */
  function paint(card, button, label, on) {
    button.setAttribute('aria-checked', on ? 'true' : 'false');
    card.setAttribute('data-on', on ? 'true' : 'false');
    label.textContent = on ? P.copy.on : P.copy.off;
  }

  /** The small state indicator: a dot and the word On or Off. */
  function indicator(label) {
    return h('span', { class: 'bj-plugin-state', 'aria-hidden': 'true' }, h('span', { class: 'bj-plugin-dot' }), label);
  }

  /** The texts every card shows: name and description. */
  function texts(manifest) {
    return [h('span', { class: 'bj-plugin-name' }, manifest.name), h('span', { class: 'bj-plugin-desc' }, manifest.description)];
  }

  /** The card of an optional plugin: the whole card is the switch. */
  function toggleCard(entry) {
    var m = entry.manifest;
    var label = h('span', { class: 'bj-plugin-label' });
    var button = h('button', { type: 'button', role: 'switch', class: 'bj-plugin-press', 'data-action': 'toggle-plugin', 'aria-label': P.copy.toggleLabel(m.name) },
      texts(m), indicator(label));
    var card = h('li', { class: 'bj-plugin-card', 'data-plugin-id': m.id }, button);
    button.addEventListener('click', function () {
      var next = !P.registry.isEnabled(m.id);
      P.registry.setEnabled(m.id, next);
      paint(card, button, label, next);
    });
    paint(card, button, label, entry.enabled);
    return card;
  }

  /** The card of a core plugin: quiet text, nothing to press. */
  function coreCard(entry) {
    var m = entry.manifest;
    return h('li', { class: 'bj-plugin-card bj-plugin-fixed', 'data-plugin-id': m.id },
      h('div', { class: 'bj-plugin-body' }, texts(m), h('span', { class: 'bj-plugin-core', 'data-plugin-core': m.id }, P.copy.alwaysOn)));
  }

  /** One card for a registry entry. */
  function card(entry) {
    return entry.core ? coreCard(entry) : toggleCard(entry);
  }

  P.cards = { card: card };
})();
