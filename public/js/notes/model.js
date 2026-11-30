/*
 * Notes model: turns the entries of GET /api/entries?kind=notes into title rows. Pure functions, no DOM,
 * so they can be tested alone. A note filed on a collection (entry.collectionId, the card's collectionId) is shown on that collection's page, not in the list. Needs log/paper/recent.js (the paper window).
 */
(function () {
  'use strict';

  var B = window.BujoNotes = window.BujoNotes || {};

  /**
   * One card per note: what the list shows (title), the collection it is filed on (as collectionId), and
   * whether it carries the "not on paper" mark: not on paper and dated inside the paper window (log/paper/recent.js).
   */
  function cards(entries, today) {
    return entries.map(function (entry) {
      return {
        id: entry.id,
        title: entry.title,
        collectionId: entry.collectionId || null,
        onPaper: !!entry.onPaper,
        date: entry.date,
        unwritten: window.BujoLog.paper.recent.shows(entry, today)
      };
    });
  }

  /** The notes that belong to no collection: a note on a collection is read on that collection's page, so the list does not repeat it. */
  function loose(list) {
    return list.filter(function (card) { return !card.collectionId; });
  }

  B.model = { cards: cards, loose: loose };
})();
