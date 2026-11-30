/*
 * The scans of a collection page: one thumbnail per physical page that has a kept scan photo, near the top of the page. A tap opens the
 * full-size viewer of index/photo.js (with the step through to older photos of that page). The photos are the page photos the scan
 * already stored; this file only lays them out. Needs ak-dom.js, collections/copy.js, collections/model.js and index/photo.js.
 */
(function () {
  'use strict';

  var h = AppKit.h;
  var L = window.BujoLog = window.BujoLog || {};
  L.collections = L.collections || {};

  /** The photos of one physical page, newest first, as the viewer wants them: [{ id }]. */
  function photosOf(photos, pageNo) {
    return photos.filter(function (photo) { return photo.page === pageNo; }).map(function (photo) { return { id: photo.id }; });
  }

  /** The label of one page's scan: the collection name, with the page when there are several. */
  function labelOf(collection, pageNo, total) {
    return total > 1 ? collection.name + ', page ' + pageNo : collection.name;
  }

  /** One scan thumbnail for a physical page, or null when it has no photo. */
  function thumbOf(collection, photos, pageNo, total) {
    var copy = L.collections.copy;
    var page = { kind: 'collection', label: labelOf(collection, pageNo, total), photos: photosOf(photos, pageNo) };
    var thumb = window.BujoIndex.photo.thumb(page);
    if (thumb) thumb.setAttribute('aria-label', copy.scanThumb(pageNo, total));
    return thumb;
  }

  /** The row of scan thumbnails of an opened collection (one per page that has a photo). Null when it has none, so a collection without a scan shows nothing. */
  function view(collection, photos) {
    var copy = L.collections.copy;
    var pages = L.collections.model.pagesOf(collection);
    var thumbs = pages.map(function (entry) { return thumbOf(collection, photos, entry.page, pages.length); }).filter(Boolean);
    if (!thumbs.length) return null;
    return h('div', { class: 'collection-scans', role: 'group', 'aria-label': copy.scanLabel, 'data-testid': 'collection-scans' }, thumbs);
  }

  L.collections.scans = { view: view };
})();
