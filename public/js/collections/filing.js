/*
 * Files a scanned page on a collection (application logic, no DOM): makes the collection when the person chose a new one, adds the page with its
 * notebook number, and keeps the page photo on that page. A collection with a name that exists already takes the page instead of a twin.
 * Needs log/api.js.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.collections = L.collections || {};

  /** The collection a choice names: a new one (the server answers the existing one when the name is taken) or the one picked. */
  function collectionOf(choice) {
    return choice.mode === 'existing' ? Promise.resolve(choice.collection) : L.api.createCollection(choice.name);
  }

  /** Adds the page to the collection a choice names. Resolves with { collection, page }: the collection as it is now and the page the scan went to. */
  function file(choice) {
    return collectionOf(choice).then(function (collection) {
      return L.api.addCollectionPage(collection.id, choice.number);
    });
  }

  /** Keeps the shrunk photo (a Blob, or null) on the page a file() answered, once more after a failure. Never rejects: the page is saved either way. */
  function keepPhoto(filed, blob) {
    if (!blob) return Promise.resolve(null);
    var send = function () { return L.api.uploadPagePhoto({ collection: filed.collection.id, page: filed.page }, blob); };
    return send().then(null, send).then(null, function () { return null; });
  }

  L.collections.filing = { file: file, keepPhoto: keepPhoto };
})();
