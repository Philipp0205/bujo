/*
 * The Collection step of the place card of a migration: the person's collections as choices, and "New collection" with a name field. Picking a
 * new name only sets the place { id: null, name, isNew: true }: nothing is created until the migration is applied (the server makes it then).
 * Needs ak-dom.js, scan/copy.js, collections/copy.js, collections/model.js and api.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.scan = L.scan || {};

  /** One existing collection as a choice: its name and how many entries it holds. */
  function existing(collection, onPick) {
    return h('button', { class: 'collection-choice', type: 'button', 'data-testid': 'collection-choice', 'data-collection-id': collection.id, onclick: function () { onPick({ id: collection.id, name: collection.name }); } },
      h('span', { class: 'collection-choice-name' }, collection.name), h('span', { class: 'collection-choice-count' }, L.collections.copy.count(collection.count)));
  }

  /** The collection of the person with this name, ignoring case, or undefined: a typed name that is one of them is reused. */
  function sameName(collections, name) {
    return collections.filter(function (collection) { return collection.name.toLowerCase() === name.toLowerCase(); })[0];
  }

  /** The name field with its Use button (Enter uses it too). An empty name says so under the field and picks nothing. */
  function nameField(collections, onPick) {
    var copy = L.copy.scan.migrate.place;
    var input = h('input', { class: 'scan-place', type: 'text', maxlength: 60, autocomplete: 'off', 'aria-label': copy.collectionName, placeholder: copy.namePlaceholder, 'data-field': 'place-collection-name' });
    var hint = h('p', { class: 'collection-note', role: 'status', 'data-testid': 'migrate-place-hint' });
    var use = function () {
      var name = L.collections.model.cleanName(input.value);
      if (!name) { hint.textContent = copy.nameRequired; return; }
      var same = sameName(collections, name);
      onPick(same ? { id: same.id, name: same.name } : { id: null, name: name, isNew: true });
    };
    input.addEventListener('keydown', function (event) { if (event.key === 'Enter') { event.preventDefault(); use(); } });
    var button = h('button', { class: 'collection-choice', type: 'button', 'data-field': 'place-use', onclick: use }, h('span', { class: 'collection-choice-name' }, copy.use));
    return h('div', { class: 'scan-mcollect-name' }, h('div', { class: 'scan-mplace-field', 'data-testid': 'migrate-place-field' }, input, button), hint);
  }

  /** The choices once the collections are known: each one, a note when there is none, and New collection (which swaps itself for the name field). */
  function choices(collections, onPick, box) {
    var copy = L.copy.scan.migrate.place;
    var fresh = h('button', {
      class: 'collection-choice', type: 'button', 'data-field': 'place-new-collection',
      onclick: function () { fresh.replaceWith(nameField(collections, onPick)); box.querySelector('input').focus(); }
    }, h('span', { class: 'collection-choice-name' }, copy.newCollection));
    var list = collections.length ? collections.map(function (collection) { return existing(collection, onPick); }) : [h('p', { class: 'collection-note' }, copy.noCollections)];
    return list.concat(fresh);
  }

  /** The step as a node for the card's slot. onPick(collection) runs with { id, name } or { id: null, name, isNew: true }. */
  function step(onPick) {
    var copy = L.copy.scan.migrate.place;
    var box = h('div', { class: 'scan-mcollect', 'data-testid': 'migrate-collections' }, h('p', { class: 'collection-note' }, copy.loadingCollections));
    L.api.listCollections().then(function (collections) {
      box.replaceChildren.apply(box, choices(collections, onPick, box));
    }, function () {
      box.replaceChildren.apply(box, [h('p', { class: 'collection-note', role: 'alert' }, copy.collectionsFailed)].concat(choices([], onPick, box).slice(1)));
    });
    return box;
  }

  L.scan.migrateCollection = { step: step };
})();
