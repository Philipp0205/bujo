/*
 * Reads a photo into a data: URL, for the thumbnails of the camera tray. The page's CSP allows data: images, not blob:, so no object URL is made
 * and none has to be revoked. The URL is never kept past its thumbnail.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.scan = L.scan || {};

  /** A data: URL for the photo. Rejects when the file cannot be read. */
  function dataUrl(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(reader.error); };
      reader.readAsDataURL(file);
    });
  }

  L.scan.thumbUrl = { dataUrl: dataUrl };
})();
