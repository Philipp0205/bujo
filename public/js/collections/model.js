/*
 * Pure model of collections on the client: the name check, the page number check, the pages of a collection and the title match. No DOM, no fetch, no words.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.collections = L.collections || {};

  var NAME_MAX = 60;
  var PAGE_MAX = 9999;

  /** The name to send (one line, trimmed, within the limit), or '' when there is nothing to send. */
  function cleanName(text) {
    return String(text).replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
  }

  /**
   * Reads the page number field: '' means none (ok, null); otherwise digits only, a whole number from 1 to 9999 (the server's rule).
   * Answers { ok, value }.
   */
  function parsePage(text) {
    var s = String(text).trim();
    if (s === '') return { ok: true, value: null };
    var n = /^\d{1,4}$/.test(s) ? Number(s) : 0;
    return n >= 1 && n <= PAGE_MAX ? { ok: true, value: n } : { ok: false };
  }

  /** A collection's page number, or null: a list cached before page numbers existed has none. */
  function pageOf(collection) {
    return typeof collection.paperPage === 'number' ? collection.paperPage : null;
  }

  /** The physical pages of a collection, [{ page, number }], the first first. An answer without pages (an older cache) has one, its paperPage. */
  function pagesOf(collection) {
    return Array.isArray(collection.pages) && collection.pages.length ? collection.pages : [{ page: 1, number: pageOf(collection) }];
  }

  /** The notebook numbers written on the pages of a collection, ascending (pages without a number are left out). */
  function numbersOf(collection) {
    return pagesOf(collection).map(function (entry) { return entry.number; }).filter(function (n) { return typeof n === 'number'; }).sort(function (a, b) { return a - b; });
  }

  /** The custom collection a page title names (same name ignoring case and spacing), or null. A core collection title (coreNames) never matches. */
  function matchCustom(collections, title, coreNames) {
    var wanted = cleanName(title).toLowerCase();
    if (!wanted) return null;
    var isCore = coreNames.some(function (core) { return core.toLowerCase() === wanted; });
    if (isCore) return null;
    return collections.filter(function (collection) { return cleanName(collection.name).toLowerCase() === wanted; })[0] || null;
  }

  L.collections.model = { cleanName: cleanName, parsePage: parsePage, pageOf: pageOf, pagesOf: pagesOf, numbersOf: numbersOf, matchCustom: matchCustom };
})();
