/*
 * The notebook bottom bar (AppKit.tabbar): Index, Today, the round Scan button in the middle, Migrate. The kit does no routing: a tap goes to
 * BujoNav.router, which shows the place in this document. Scan is an action, not a page: it never becomes the active item.
 * Tab ids: heft = Index (the notebook grid), journal = Today (the daily page), scan, open = Migrate (the open list for now).
 * The bar is mounted once and mark() moves the active item after that; mark('') leaves none active (the Inbox).
 * Also the Settings link every tab shows in its header. Needs ak-tabbar.js, nav/copy.js and nav/icons.js.
 */
(function () {
  'use strict';

  var N = window.BujoNav = window.BujoNav || {};

  var ORDER = ['heft', 'journal', 'scan', 'open'];
  var PATHS = { inbox: '/?view=inbox', open: '/open', journal: '/journal' };
  var bar = null;

  /** The tab definitions, with their words and icons. */
  function tabs() {
    return ORDER.map(function (id) { return { id: id, label: N.copy.tabs[id], icon: N.icons.icon(id) }; });
  }

  /** A tap on a tab: Scan is an action (it opens the camera, no route), any other tab is shown by the router. */
  function select(id) {
    if (id === 'scan') N.router.scan();
    else if (id === 'heft') N.router.go('journal', { heft: true });
    else if (id === 'open') N.router.go('open');
    else N.router.go('journal', { daily: true });
  }

  /** Adds the bar to the page with this tab marked active. Returns the kit's bar. */
  function mount(active) {
    bar = AppKit.tabbar({ tabs: tabs(), active: active, label: N.copy.barLabel, onSelect: select });
    bar.el.querySelector('[data-tab=scan]').setAttribute('data-testid', 'scan-page');
    document.body.appendChild(bar.el);
    document.documentElement.classList.add('has-tabbar');
    return bar;
  }

  /** Marks another tab as the current page, in the bar that is already there. */
  function mark(active) {
    if (bar) bar.update({ active: active });
  }

  /** The Settings link of a tab header: a quiet word link, so the settings stay one tap away without a tab. */
  function settingsLink() {
    var link = document.createElement('a');
    link.className = 'paper-link paper-settings';
    link.href = '/settings';
    link.setAttribute('data-testid', 'open-settings');
    link.textContent = N.copy.settings;
    return link;
  }

  N.tabs = { mount: mount, mark: mark, settingsLink: settingsLink, PATHS: PATHS };
})();
