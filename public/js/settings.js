/*
 * bujo settings: account email, then the sections of the enabled plugins (theme, font, sound, agent tokens, what's new) and the kernel's own (plugins, sign out). Plain JS, no build step.
 * The agent token section lives in tokens/ (plugin bujo.agent-tokens); this page only draws again when it asks.
 * The page registers with BujoNav.router, which shows it on a cold load of /settings and again whenever the Account tab is
 * tapped (the page stays in the document, hidden, while another tab is on screen). The account is read through AppKit.swr.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var app = document.getElementById('app');
  var state = { me: null, error: null, mailNote: null };
  var booted = false;

  function req(method, path, body) {
    return Bujo.request(method, path, body, { guarded: true });
  }

  /** The account read, in the shape that is cached (an object, so an older cache that also held tokens still reads). */
  function fetchAccount() {
    return req('GET', '/api/auth/me').then(function (me) { return { me: me }; });
  }

  /** Takes a read of the account. The page is only drawn again when it differs from what is on screen. */
  function accept(data) {
    var same = !state.error && !!state.me && JSON.stringify(state.me) === JSON.stringify(data.me);
    state.me = data.me;
    state.error = null;
    if (!same) render();
  }

  /** A failed read keeps the page that is on screen, and shows the error only when there is none. */
  function failed(error) {
    if (state.me) return;
    state.error = error.message;
    render();
  }

  /** Reads the account through the cache: the last read is drawn at once, the fresh one replaces it only when it changed. */
  function loadCached() {
    var stale = function (data) { if (!state.me) accept(data); };
    return BujoNav.data.load(BujoNav.data.KEYS.settings, fetchAccount, { stale: stale, fresh: accept, fail: failed });
  }

  /* ---------- email ---------- */

  function emailSection() {
    var me = state.me;
    var slot = h('div', { class: 'bj-slot' });
    var input = h('input', { class: 'ak-input', id: 'email', type: 'email', autocomplete: 'email', inputmode: 'email', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', value: me.user.email || '' });
    var status = !me.user.email ? 'No email yet.' : me.user.emailVerifiedAt ? 'Confirmed.' : 'Not confirmed yet.';
    if (!me.emailEnabled) status += ' Email sending is off on this server, so no link can be sent.';
    var resend = null;
    if (me.user.email && !me.user.emailVerifiedAt && me.emailEnabled) {
      resend = h('button', { type: 'button', class: 'ak-btn ak-btn-secondary', 'data-action': 'resend-confirmation', onclick: function () {
        // The saved address, not whatever is typed in the field right now.
        var saved = me.user.email;
        resend.disabled = true;
        req('POST', '/api/auth/email', { email: saved }).then(function (result) {
          state.me.user = result.user;
          state.mailNote = 'Confirmation link sent to ' + saved + '.';
          render();
        }).catch(function (error) {
          resend.disabled = false;
          Bujo.say(slot, error.message);
        });
      } }, 'Send confirmation link again');
    }
    var form = h('form', { class: 'bj-form', novalidate: true, onsubmit: function (event) {
      event.preventDefault();
      req('POST', '/api/auth/email', { email: input.value }).then(function (result) {
        state.me.user = result.user;
        state.mailNote = 'Saved. Check your inbox for a confirm link.';
        render();
      }).catch(function (error) { Bujo.say(slot, error.message); });
    } },
      h('div', { class: 'ak-field' }, h('label', { class: 'ak-label', for: 'email' }, 'Email'), input),
      h('p', { class: 'bj-note', 'data-testid': 'email-status' }, status),
      slot,
      h('button', { type: 'submit', class: 'ak-btn ak-btn-secondary' }, 'Save email'),
      resend);
    if (state.mailNote) Bujo.say(slot, state.mailNote, 'ok');
    return h('section', { class: 'bj-section' }, h('h2', { class: 'bj-group-title' }, 'Account'), h('div', { class: 'bj-card', 'data-card': 'account' }, form));
  }

  function signOut() {
    return h('section', { class: 'bj-section' },
      h('button', { type: 'button', class: 'ak-btn ak-btn-secondary', 'data-action': 'sign-out', onclick: function () {
        req('POST', '/api/auth/logout').then(function () { BujoNav.data.clear(); window.location.assign('/signin'); })
          .catch(function (error) { AppKit.toast(error.message, { kind: 'error' }); });
      } }, 'Sign out'));
  }

  /** The settings sections in page order: the kernel's own (email, plugins, sign out) and the enabled plugins', by order. */
  function sections() {
    var kernel = [
      { order: 0, section: emailSection },
      { order: 40, section: BujoPlugins.section.section },
      { order: 100, section: signOut }
    ];
    return kernel.concat(BujoPlugins.registry.contributions('settings'))
      .sort(function (a, b) { return a.order - b.order; })
      .map(function (item) { return item.section(); });
  }

  function render() {
    var title = h('div', { class: 'bj-head' }, h('h1', { class: 'ak-large-title' }, 'Settings'));
    if (!state.me) {
      var note = state.error ? h('div', { class: 'bj-state', role: 'alert' }, h('div', { class: 'ak-empty' }, state.error)) : null;
      app.replaceChildren.apply(app, [title, note].filter(Boolean));
      return;
    }
    var focus = document.activeElement && document.activeElement.id;
    app.replaceChildren.apply(app, [title].concat(sections()).filter(Boolean));
    BujoLog.ink.decorate.screen(app);
    if (focus) { var again = document.getElementById(focus); if (again) again.focus(); }
  }

  /** The token section keeps its own list and state. It reads it with the account and asks for a redraw when it changes. */
  function tokenReads() {
    var K = window.BujoTokens;
    return K && K.data ? K.data : null;
  }

  /** The router shows Account: paints the cached account at once on the first show (else the title alone), then reads it quietly. */
  function show() {
    var tokens = tokenReads();
    if (tokens) tokens.loadCached();
    if (booted) return loadCached();
    booted = true;
    var reading = loadCached();
    if (!app.firstChild) render();
    return reading;
  }

  /** Reads the account into the cache while another tab is on screen, so the first switch here can paint it at once. */
  function warm() {
    var tokens = tokenReads();
    if (tokens) tokens.warm();
    return BujoNav.data.warm(BujoNav.data.KEYS.settings, fetchAccount);
  }

  function redraw() { if (state.me) render(); }

  if (tokenReads()) tokenReads().onChange(redraw);
  BujoPlugins.registry.onChange(redraw);
  BujoNav.router.start('account', { show: show, warm: warm });
})();
