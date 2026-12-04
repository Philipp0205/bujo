/*
 * The view switcher of the Journal: "Future | Month | Daily | Notebook | Search" in a quiet row above the date row. The view on screen wears a pen underline (drawn by the
 * ink decorator). It builds nodes and calls back. Needs ak-dom.js, copy.js and plugins/views.js.
 * switcher(ctx): view ('future' | 'month' | 'daily' | 'notebook' | 'search'), onPick(view).
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.horizon = L.horizon || {};

  /** The words of the row: the enabled log views in order (their plugins), then Daily, which the log itself keeps, then the Notebook and Search panes of the Journal. */
  function tabs() {
    var plugged = window.BujoPlugins.views.log().map(function (item) { return { name: item.view, label: item.label }; });
    var views = L.copy.horizon.views;
    return plugged.concat([{ name: 'daily', label: views.daily }, { name: 'notebook', label: views.notebook }, { name: 'search', label: views.search }]);
  }

  /** One word of the row. The active one is pressed and underlined in ink; a tap on it does nothing. */
  function tab(item, ctx) {
    var name = item.name;
    var on = ctx.view === name;
    return h('button', {
      class: 'view-tab', type: 'button', 'data-testid': 'view-' + name, 'aria-pressed': on ? 'true' : 'false',
      onclick: function () { if (!on) ctx.onPick(name); }
    }, item.label);
  }

  /** The switcher row, as a group of buttons. */
  function build(ctx) {
    return h('div', { class: 'view-switcher', role: 'group', 'aria-label': L.copy.horizon.switcherLabel, 'data-testid': 'view-switcher' },
      tabs().map(function (item) { return tab(item, ctx); }));
  }

  L.horizon.switcher = { build: build };
})();
