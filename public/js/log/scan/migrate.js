/*
 * Pure state of the migrate review: one review for yesterday's page and the pages its tasks went to. A page is { role, draftId, state, status },
 * state being the page's scan review state (scan/model.js). The server pairs each > line of yesterday with a line on another page (migrate/check);
 * this file holds what the person sees and decides: the rows (status, destination, candidates, picks, Leave open, edited titles), the
 * sections (done, new), what blocks Apply, the counts, and the bodies sent to the server. No DOM, no fetch, no strings (scan/copy.js).
 * Needs scan/model.js for the bodies and merging; scan/suggest.js is loaded with it.
 */
(function () {
  'use strict';

  var L = window.BujoLog = window.BujoLog || {};
  L.scan = L.scan || {};

  /** The page of one role (yesterday's page), or undefined. */
  function pageOfRole(state, role) {
    return state.pages.filter(function (page) { return page.role === role; })[0];
  }

  /** The line of yesterday's page with this id, or undefined. */
  function sourceItem(state, id) {
    var page = pageOfRole(state, 'yesterday');
    return page && page.state ? page.state.items.filter(function (item) { return item.id === id; })[0] : undefined;
  }

  /** One row: a > line of yesterday with its task, status, destination and candidates as the server answered, and the person's choices. */
  function rowOf(state, check, previous) {
    var item = sourceItem(state, check.sourceLineId);
    return {
      id: check.sourceLineId, entry: check.entry, status: check.status, destination: check.destination, candidates: check.candidates,
      title: previous ? previous.title : (item ? item.title : (check.entry ? check.entry.title : '')),
      pick: previous ? previous.pick : null, pickTitle: previous ? previous.pickTitle : '',
      pending: false, listOpen: previous ? previous.listOpen : false
    };
  }

  /** The state of a migration from the server's first answer { migrations, spots } and its pages. */
  function create(answer, pages) {
    var state = { pages: pages || [], rows: [], spots: answer.spots || [], inflight: 0 };
    state.rows = answer.migrations.map(function (check) { return rowOf(state, check, null); });
    return state;
  }

  /** The row of a source line. */
  function rowById(state, id) {
    return state.rows.filter(function (row) { return row.id === id; })[0];
  }

  /** What a row counts as for the person: 'kept' (Leave open), 'matched' (a line was picked), else the server's status. */
  function effective(row) {
    if (row.pick === 'keep') return 'kept';
    return row.pick ? 'matched' : row.status;
  }

  /** The line a row goes to: the picked one (looked up among the spots the server listed), else the server's. Null for Leave open. */
  function destinationOf(state, row) {
    if (row.pick === 'keep') return null;
    if (!row.pick) return row.destination;
    return state.spots.filter(function (spot) { return spot.draftId === row.pick.draftId && spot.lineId === row.pick.lineId; })[0] || null;
  }

  /** True while a picked line waits for its rematch: the title was edited since the pick. */
  function retitled(row) {
    return !!row.pick && row.pick !== 'keep' && row.title.trim() !== row.pickTitle.trim();
  }

  /** Sets what the person typed in a row's title. The line of yesterday follows, and the row waits for its rematch. */
  function setTitle(state, id, title) {
    var row = rowById(state, id);
    row.title = title;
    row.pending = true;
    var item = sourceItem(state, id);
    if (item) item.title = title;
  }

  /** A row's rematch is over (the answer came, or failed): it no longer holds Apply. */
  function settled(state, id) {
    rowById(state, id).pending = false;
  }

  /** The person picked a line for a row. */
  function pick(state, id, spot) {
    var row = rowById(state, id);
    row.pick = { draftId: spot.draftId, lineId: spot.lineId };
    row.pickTitle = row.title;
    row.listOpen = false;
  }

  /** Leave open: the task stays open on yesterday. */
  function leaveOpen(state, id) {
    var row = rowById(state, id);
    row.pick = 'keep';
    row.listOpen = false;
  }

  /** Takes a pick or Leave open back: the automatic pairing stands again. */
  function reopen(state, id) {
    rowById(state, id).pick = null;
  }

  /** Opens or closes the list of lines a row can be paired with. */
  function toggleList(state, id) {
    var row = rowById(state, id);
    row.listOpen = !row.listOpen;
  }

  /** The rows that move a task onto a line: the app has the task, and a line is paired (or picked). */
  function movingRows(state) {
    return state.rows.filter(function (row) { return row.entry && effective(row) === 'matched' && destinationOf(state, row); });
  }

  /** The destination lines that take a moved task, as a set of "draftId|lineId". Their lines are not written themselves. */
  function movedKeys(state) {
    var keys = {};
    movingRows(state).forEach(function (row) {
      var spot = destinationOf(state, row);
      keys[spot.draftId + '|' + spot.lineId] = true;
    });
    return keys;
  }

  /** True for a line the sections skip: a > line of yesterday (a row), a line without a title, or a line that takes a moved task. */
  function hidden(page, item, moved) {
    if (page.role === 'yesterday' && item.type === 'migrated') return true;
    return item.title.trim() === '' || !!moved[page.draftId + '|' + item.id];
  }

  /**
   * What applying does besides the moves: the x lines of yesterday that mark a task done, and the lines that are new on any page (or change an
   * entry). Lines that match as they are, or a trace, are only counted.
   */
  function sections(state) {
    var out = { done: [], created: [], unchanged: 0 };
    var moved = movedKeys(state);
    state.pages.forEach(function (page) {
      (page.state ? page.state.items : []).forEach(function (item) {
        if (item.status === 'unchanged') out.unchanged += 1;
        else if (!hidden(page, item, moved)) (page.role === 'yesterday' && item.type === 'done' ? out.done : out.created).push({ page: page, item: item });
      });
    });
    return out;
  }

  /** How many tasks move, how many tasks are marked done and how many lines are added or changed: what Apply says. */
  function counts(state) {
    var found = sections(state);
    var kept = function (list) { return list.filter(function (entry) { return entry.item.include; }).length; };
    return { moved: movingRows(state).length, done: kept(found.done), created: kept(found.created) };
  }

  /** Why Apply waits, as a key: 'pending' (a rematch is due or on the way), 'ambiguous' (a row has to be picked or left open), else ''. */
  function blocked(state) {
    if (state.inflight > 0 || state.rows.some(function (row) { return row.pending; })) return 'pending';
    return state.rows.some(function (row) { return effective(row) === 'ambiguous'; }) ? 'ambiguous' : '';
  }

  /** The picks sent to the server: Leave open, and a picked line unless its title was edited since (then the server decides afresh). */
  function pairsBody(state) {
    var pairs = {};
    state.rows.forEach(function (row) {
      if (row.pick === 'keep') pairs[row.id] = 'keep';
      else if (row.pick && !retitled(row)) pairs[row.id] = { draftId: row.pick.draftId, lineId: row.pick.lineId };
    });
    return pairs;
  }

  /** One page as the server reads it: the page's own body, with the draft id. A > line of yesterday never writes, so it is sent skipped. */
  function pageBody(page, applying) {
    var body = applying ? L.scan.model.applyBody(page.state) : L.scan.model.checkBody(page.state);
    body.draftId = page.draftId;
    if (applying && page.role === 'yesterday') {
      body.items = body.items.map(function (item) { return item.type === 'migrated' ? Object.assign({}, item, { include: false }) : item; });
    }
    return body;
  }

  /** The body of a check (or, with applying, of the apply): yesterday's page, the pages it went to and the picks. */
  function requestBody(state, applying) {
    var destinations = state.pages.filter(function (page) { return page.role !== 'yesterday'; });
    return {
      source: pageBody(pageOfRole(state, 'yesterday'), applying),
      destinations: destinations.map(function (page) { return pageBody(page, applying); }),
      pairs: pairsBody(state)
    };
  }

  /** What a check is asked with, to match its answer to the texts it was about: the title of every row and of every line of every page. */
  function askedOf(state) {
    var rows = {};
    state.rows.forEach(function (row) { rows[row.id] = row.title; });
    var pages = {};
    state.pages.forEach(function (page) { pages[page.draftId] = L.scan.model.titlesOf(page.state); });
    return { rows: rows, pages: pages };
  }

  /** True when a picked line of a retitled row still fits the new text: the answer's destination or its candidates (score above 0) name it. */
  function keepsPick(row, check) {
    var same = function (spot) { return !!spot && spot.draftId === row.pick.draftId && spot.lineId === row.pick.lineId; };
    return same(check.destination) || check.candidates.some(function (candidate) { return same(candidate) && candidate.score > 0; });
  }

  /** Takes one row's answer. A pick whose title was edited is kept while the new text still names that line, else let go. Returns true when kept. */
  function mergeRow(state, check) {
    var row = rowById(state, check.sourceLineId);
    var edited = retitled(row);
    var kept = edited && keepsPick(row, check);
    if (kept) row.pickTitle = row.title;
    else if (edited) row.pick = null;
    row.entry = check.entry;
    row.status = check.status;
    row.destination = check.destination;
    row.candidates = check.candidates;
    row.pending = false;
    return kept;
  }

  /**
   * Takes the server's answer { migrations, spots, pages }. A row or a line edited since the check was asked (`asked`, see askedOf) is skipped:
   * its own rematch is on the way. Returns true when a pick was kept after a title edit: the caller asks once more, now with the pick.
   */
  function merge(state, answer, asked) {
    state.spots = answer.spots;
    answer.pages.forEach(function (check) {
      var page = state.pages.filter(function (candidate) { return candidate.draftId === check.draftId; })[0];
      if (page) L.scan.model.mergeChecks(page.state, check, asked.pages[page.draftId]);
    });
    var again = false;
    answer.migrations.forEach(function (check) {
      var row = rowById(state, check.sourceLineId);
      if (row && row.title === asked.rows[row.id] && mergeRow(state, check)) again = true;
    });
    return again;
  }

  /** The places the moved tasks went to on daily pages: [{ date, number, count }], as the summary after an apply wants them. */
  function movedPlaces(state) {
    var found = movingRows(state);
    return state.pages.filter(function (page) { return page.state && page.state.kind === 'daily'; }).map(function (page) {
      var count = found.filter(function (row) { return destinationOf(state, row).draftId === page.draftId; }).length;
      return { date: page.state.date, number: L.scan.model.paperNumberOf(page.state).value, count: count };
    }).filter(function (place) { return place.count > 0; });
  }

  /** Where the person lands after the apply: the place of today's page (else the last page it filed on), with the moved tasks for the summary. */
  function landing(state, answer) {
    var pages = state.pages.filter(function (page) { return page.role !== 'yesterday'; });
    var last = pageOfRole(state, 'today') || pages[pages.length - 1];
    var result = answer.pages.filter(function (page) { return page.draftId === last.draftId; })[0];
    var place = L.scan.model.landing(last.state, result);
    place.moved = movedPlaces(state);
    return place;
  }

  /** What the pages are ready for: 'failed' (a page waits for Retry or Skip), 'noSource' (yesterday's page was skipped), 'noDestination' (every other page was skipped), else 'ready'. */
  function gate(pages) {
    if (pages.some(function (page) { return page.status === 'failed'; })) return 'failed';
    var read = pages.filter(function (page) { return page.status === 'pending'; });
    if (!read.some(function (page) { return page.role === 'yesterday'; })) return 'noSource';
    return read.length < 2 ? 'noDestination' : 'ready';
  }

  L.scan.migrate = {
    create: create, rowById: rowById, effective: effective, destinationOf: destinationOf, retitled: retitled, setTitle: setTitle, settled: settled,
    pick: pick, leaveOpen: leaveOpen, reopen: reopen, toggleList: toggleList, sections: sections, counts: counts, blocked: blocked, pairsBody: pairsBody,
    requestBody: requestBody, askedOf: askedOf, merge: merge, landing: landing, gate: gate, pageOfRole: pageOfRole
  };
})();
