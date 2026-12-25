/*
 * The "where does this page go" rows of the scan review of type Collection: a new custom collection (named, by default after the page's title) or an
 * existing one picked from a list (preselected when the title names one), and the notebook page number (read from the page, editable, may be empty). A view with its own small
 * state: read() answers what the person chose and what is wrong with it, and collections/filing.js does the saving. No date anywhere.
 * Needs ak-dom.js, collections/copy.js, collections/model.js and collections/chooser.js. Its look is the scan kind pills of log-scan.css.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.collections = L.collections || {};

  /** One of the two choices, pressed when it is the current mode. */
  function pill(key, label, on, onPick) {
    return h('button', {
      class: 'scan-kind', type: 'button', 'data-action': 'target-' + key, 'aria-pressed': on ? 'true' : 'false', onclick: function () { onPick(key); }
    }, label);
  }

  /**
   * Builds the rows. options.title is the title input of the sheet (the name of a new collection follows it until the person types a name),
   * options.number the page number read from the page ('' for none), options.collection a collection to start on ({ id, name }, else a new one).
   * Returns { node, read, setVisible }: read() answers { mode, name, collection, number, problem } where problem is a message or ''.
   */
  function create(options) {
    var copy = L.collections.copy.target;
    var state = { mode: options.collection ? 'existing' : 'new', collection: options.collection || null, named: false };
    var group = h('div', { class: 'scan-kind-pills', role: 'group', 'aria-label': copy.group });
    var name = h('input', { class: 'ak-input', type: 'text', maxlength: 60, autocomplete: 'off', 'data-testid': 'target-name', 'data-field': 'collection-name', 'aria-label': copy.nameLabel, value: options.title.value });
    var choose = h('button', { class: 'paper-link target-choose', type: 'button', 'data-action': 'target-choose', 'data-testid': 'target-choose' });
    var number = h('input', {
      class: 'ak-input', type: 'text', inputmode: 'numeric', pattern: '[0-9]*', maxlength: 4, autocomplete: 'off', name: 'paperNumber',
      'data-testid': 'target-number', 'data-field': 'paper-number', placeholder: copy.numberPlaceholder, 'aria-label': copy.numberLabel, value: options.number || ''
    });
    var node = h('div', { class: 'scan-kinds target-rows', 'data-testid': 'collection-target' }, group,
      h('label', { class: 'ak-field target-name' }, h('span', { class: 'ak-label' }, copy.nameLabel), name),
      h('div', { class: 'ak-field target-existing' }, choose),
      h('label', { class: 'ak-field' }, h('span', { class: 'ak-label' }, copy.numberLabel), number));

    function draw() {
      group.replaceChildren(pill('new', copy.modeNew, state.mode === 'new', setMode), pill('existing', copy.modeExisting, state.mode === 'existing', setMode));
      node.querySelector('.target-name').hidden = state.mode !== 'new';
      node.querySelector('.target-existing').hidden = state.mode !== 'existing';
      choose.textContent = state.collection ? state.collection.name : copy.choose;
    }

    function setMode(mode) {
      state.mode = mode;
      draw();
      if (mode === 'existing' && !state.collection) pickExisting();
    }

    function pickExisting() {
      L.collections.chooser.askExisting(function (collection) {
        state.collection = collection;
        draw();
      });
    }

    name.addEventListener('input', function () { state.named = true; });
    options.title.addEventListener('input', function () { if (!state.named) name.value = options.title.value; });
    choose.addEventListener('click', pickExisting);

    /** Preselects the custom collection the page title names, unless the person already chose or typed something. */
    function preselect() {
      L.api.listCollections().then(function (list) {
        var found = L.collections.model.matchCustom(list, options.title.value, L.collections.copy.coreNames);
        if (!found || state.named || state.collection || state.mode !== 'new') return;
        state.collection = found;
        state.mode = 'existing';
        draw();
      }, function () {});
    }

    function read() {
      var page = L.collections.model.parsePage(number.value);
      var answer = { mode: state.mode, name: L.collections.model.cleanName(name.value), collection: state.collection, number: page.ok ? page.value : null, problem: '' };
      if (!page.ok) answer.problem = L.collections.copy.pageInvalid;
      else if (state.mode === 'new' && !answer.name) answer.problem = copy.nameRequired;
      else if (state.mode === 'existing' && !state.collection) answer.problem = copy.pickRequired;
      return answer;
    }

    draw();
    if (!options.collection) preselect();
    return { node: node, read: read, setVisible: function (on) { node.hidden = !on; } };
  }

  L.collections.target = { create: create };
})();
