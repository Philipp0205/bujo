import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { matchKey } from "../src/scan/match.ts";
import { pairMigration, type MigrateDestination, type Pick } from "../src/log/scan/migrate.ts";
import { fixedReader, type Placed } from "../src/log/scan/plan.ts";
import type { Line } from "../src/log/scan/types.ts";
import type { EntryType, ScanEntry } from "../src/log/types.ts";

const YESTERDAY = "2026-11-24";
const TODAY = "2026-11-25";

/** An open task of a day, with the scan snapshot of a paper line. */
function entry(id: string, title: string, date: string, over: Partial<ScanEntry> = {}): ScanEntry {
  const type: EntryType = "task";
  return { id, date, horizon: "day", type, title, tags: [], time: null, body: null, collectionId: null, important: false, agent: false, hasPhoto: false, indent: 0, sync: "local", syncError: null, position: 0, page: 1, createdAt: 0, updatedAt: 0, onPaper: true, scan: { key: matchKey(title), type, title, tags: [], time: null, at: 0 }, ...over };
}

const line = (id: string, title: string, type: EntryType = "task"): Line => ({ id, type, title, tags: [], time: null });

/** The destination page of today: its lines on the day slot. */
function today(draftId: string, lines: Line[]): MigrateDestination {
  const slot = { horizon: "day" as const, date: TODAY };
  const placed: Placed[] = lines.map((l) => ({ line: l, slot }));
  return { draftId, place: { kind: "daily", date: TODAY, month: null, collectionId: null }, placed };
}

/** A monthly tasks page for the month of today. */
function monthly(draftId: string, lines: Line[]): MigrateDestination {
  const slot = { horizon: "month-task" as const, date: "2026-11-30" };
  return { draftId, place: { kind: "month-task", date: null, month: "2026-11", collectionId: null }, placed: lines.map((l) => ({ line: l, slot })) };
}

const source = (lines: Line[]) => ({ draftId: "src", date: YESTERDAY, lines });
const NONE: Record<string, Pick> = {};

test("pairing: an exact title pairs the > line with its line on today's page", () => {
  const reader = fixedReader([entry("a", "Post abholen", YESTERDAY)]);
  const [row] = pairMigration(source([line("l1", "Post abholen", "migrated")]), [today("t", [line("l1", "Post abholen")])], NONE, reader).rows;
  assert.equal(row.status, "matched");
  assert.equal(row.entry?.id, "a");
  assert.deepEqual([row.destination?.draftId, row.destination?.lineId, row.destination?.place.kind], ["t", "l1", "daily"]);
});

test("pairing: a reworded or misspelled line pairs through the forgiving matcher", () => {
  const reader = fixedReader([entry("a", "Call dentist", YESTERDAY)]);
  const out = pairMigration(source([line("l1", "Call dentist", "migrated")]), [today("t", [line("l1", "Cal the dentist"), line("l2", "Milch kaufen")])], NONE, reader);
  assert.equal(out.rows[0].status, "matched");
  assert.equal(out.rows[0].destination?.lineId, "l1");
});

test("pairing: two close candidates are ambiguous, with both listed and no destination chosen", () => {
  const reader = fixedReader([entry("a", "Zahnarzt anrufen", YESTERDAY)]);
  const [row] = pairMigration(source([line("l1", "Zahnarzt anrufen", "migrated")]), [today("t", [line("l1", "Zahnarzt anrufen"), line("l2", "Zahnarzt anrufen")])], NONE, reader).rows;
  assert.equal(row.status, "ambiguous");
  assert.equal(row.destination, null);
  assert.deepEqual(row.candidates.map((c) => c.lineId).sort(), ["l1", "l2"]);
});

test("pairing: nothing close is unmatched, and the free lines are offered to pick from", () => {
  const reader = fixedReader([entry("a", "Zahnarzt anrufen", YESTERDAY)]);
  const out = pairMigration(source([line("l1", "Zahnarzt anrufen", "migrated")]), [today("t", [line("l1", "Milch kaufen")])], NONE, reader);
  assert.equal(out.rows[0].status, "unmatched");
  assert.equal(out.rows[0].destination, null);
  assert.deepEqual(out.spots.map((s) => s.title), ["Milch kaufen"]);
});

test("pairing: each destination line is used once, the better source wins it", () => {
  const reader = fixedReader([entry("a", "Post abholen", YESTERDAY), entry("b", "Post abholen bei Nachbarn", YESTERDAY)]);
  const lines = [line("l1", "Post abholen", "migrated"), line("l2", "Post abholen bei Nachbarn", "migrated")];
  const out = pairMigration(source(lines), [today("t", [line("l1", "Post abholen bei Nachbarn")])], NONE, reader);
  const used = out.rows.filter((row) => row.destination);
  assert.equal(used.length, 1);
  assert.equal(used[0].sourceLineId, "l2");
  assert.equal(out.rows.find((row) => row.sourceLineId === "l1")?.status, "unmatched");
});

test("pairing: a destination line on a monthly page pairs too, with its place", () => {
  const reader = fixedReader([entry("a", "Steuererklaerung machen", YESTERDAY)]);
  const [row] = pairMigration(source([line("l1", "Steuererklaerung machen", "migrated")]), [today("t", [line("l1", "Milch")]), monthly("m", [line("l1", "Steuererklaerung machen")])], NONE, reader).rows;
  assert.equal(row.status, "matched");
  assert.deepEqual([row.destination?.draftId, row.destination?.place.kind, row.destination?.place.month], ["m", "month-task", "2026-11"]);
});

test("pairing: a person's pick wins over the automatic pairing and claims its line first", () => {
  const reader = fixedReader([entry("a", "Post abholen", YESTERDAY), entry("b", "Brot kaufen", YESTERDAY)]);
  const lines = [line("l1", "Post abholen", "migrated"), line("l2", "Brot kaufen", "migrated")];
  const dest = today("t", [line("l1", "Post abholen"), line("l2", "Brot kaufen")]);
  const picks: Record<string, Pick> = { l2: { draftId: "t", lineId: "l1" } };
  const rows = pairMigration(source(lines), [dest], picks, reader).rows;
  assert.equal(rows.find((row) => row.sourceLineId === "l2")?.destination?.lineId, "l1");
  assert.equal(rows.find((row) => row.sourceLineId === "l2")?.status, "matched");
  assert.equal(rows.find((row) => row.sourceLineId === "l1")?.destination, null);
});

test("pairing: keep leaves the line open, with no destination", () => {
  const reader = fixedReader([entry("a", "Post abholen", YESTERDAY)]);
  const [row] = pairMigration(source([line("l1", "Post abholen", "migrated")]), [today("t", [line("l1", "Post abholen")])], { l1: "keep" }, reader).rows;
  assert.equal(row.status, "kept");
  assert.equal(row.destination, null);
});

test("pairing: a > line with no entry of its day finds an older open task", () => {
  const reader = fixedReader([entry("old", "Zahnarzt anrufen", "2026-10-01")]);
  const [row] = pairMigration(source([line("l1", "Zahnarzt anrufen", "migrated")]), [today("t", [line("l1", "Zahnarzt anrufen")])], NONE, reader).rows;
  assert.equal(row.entry?.id, "old");
  assert.equal(row.status, "matched");
});

test("pairing: only > lines are rows, a destination line that is already an entry is not offered", () => {
  const reader = fixedReader([entry("a", "Post abholen", YESTERDAY), entry("t1", "Milch kaufen", TODAY)]);
  const out = pairMigration(source([line("l1", "Post abholen", "migrated"), line("l2", "Brot", "done")]), [today("t", [line("l1", "Milch kaufen"), line("l2", "Post abholen")])], NONE, reader);
  assert.deepEqual(out.rows.map((row) => row.sourceLineId), ["l1"]);
  assert.deepEqual(out.spots.map((s) => s.lineId), ["l2"]);
});

type Item = Record<string, any>;

/** Loads the migrate scripts the way the page does. */
function load(): Record<string, any> {
  const window: Record<string, any> = {};
  const dir = path.join(import.meta.dirname, "..", "public", "js", "log");
  for (const file of ["copy.js", "dates.js", path.join("scan", "copy.js"), path.join("scan", "model.js"), path.join("scan", "titles.js"), path.join("scan", "suggest.js"), path.join("scan", "migrate.js"), path.join("scan", "migrate-roles.js")]) {
    vm.runInNewContext(fs.readFileSync(path.join(dir, file), "utf8"), { window });
  }
  return window.BujoLog;
}
const loadMigrate = () => load().scan.migrate;

const answer = (rows: Item[]): Item => ({ migrations: rows, spots: [], pages: [] });
const row = (id: string, status: string, over: Item = {}): Item => ({ sourceLineId: id, entry: { id: "e" + id, title: "T " + id, date: YESTERDAY, migrations: 0 }, status, destination: status === "matched" ? { draftId: "t", lineId: "x" + id, title: "T", place: { kind: "daily", date: TODAY } } : null, candidates: [], ...over });

test("migrate.js: Apply is disabled while a rematch is pending and while an ambiguous row has no pick", () => {
  const model = loadMigrate();
  const state = model.create(answer([row("l1", "ambiguous"), row("l2", "matched")]));
  assert.equal(model.blocked(state), "ambiguous");
  model.leaveOpen(state, "l1");
  assert.equal(model.blocked(state), "");
  model.setTitle(state, "l2", "edited text");
  assert.equal(model.blocked(state), "pending");
  model.settled(state, "l2");
  assert.equal(model.blocked(state), "");
});

test("migrate.js: counts and their words say what applying does", () => {
  const log = load();
  const state = log.scan.migrate.create(answer([row("l1", "matched"), row("l2", "matched"), row("l3", "unmatched")]));
  assert.deepEqual(JSON.parse(JSON.stringify(log.scan.migrate.counts(state))), { moved: 2, done: 0, created: 0 });
  assert.equal(log.copy.scan.migrate.counts({ moved: 3, done: 2, created: 1 }), "3 moved, 2 done, 1 new");
  assert.equal(log.copy.scan.migrate.apply, "Apply migration");
  assert.equal(log.copy.scan.migrate.counts({ moved: 0, done: 0, created: 0 }), "Nothing to apply");
});

test("migrate.js: the pairs sent hold picks and Leave open", () => {
  const model = loadMigrate();
  const state = model.create(answer([row("l1", "ambiguous"), row("l2", "unmatched"), row("l3", "matched")]));
  model.pick(state, "l1", { draftId: "t", lineId: "z" });
  model.leaveOpen(state, "l2");
  assert.deepEqual(JSON.parse(JSON.stringify(model.pairsBody(state))), { l1: { draftId: "t", lineId: "z" }, l2: "keep" });
});

/** A review state as the scan model reads a draft with the given lines. */
function pageOfLines(log: Record<string, any>, role: string, draftId: string, items: Item[]): Item {
  const draft = { id: draftId, kind: "daily", detected: { kind: "daily" }, date: TODAY, pageDate: null, fallbackDate: TODAY, picked: false, continues: null, month: null, page: 1, pages: [], paperNumber: null, items };
  return { role, draftId, status: "pending", state: log.scan.model.fromDraft(draft) };
}
const draftLine = (id: string, type: string, title: string, status = "new", include = true): Item => ({ id, type, title, tags: [], time: null, status, include, confidence: 0.9, noBullet: false, contested: false });

test("migrate.js: what is sent holds every > line of yesterday skipped, the other lines as the person left them", () => {
  const log = load();
  const source = pageOfLines(log, "yesterday", "s", [draftLine("l1", "migrated", "Post", "edited"), draftLine("l2", "done", "Brot", "edited")]);
  const dest = pageOfLines(log, "today", "t", [draftLine("l1", "task", "Post"), draftLine("l2", "task", "Milch")]);
  const state = log.scan.migrate.create({ migrations: [row("l1", "matched", { destination: { draftId: "t", lineId: "l1", title: "Post", place: { kind: "daily" } } })], spots: [] }, [source, dest]);
  const body = JSON.parse(JSON.stringify(log.scan.migrate.requestBody(state, true)));
  assert.deepEqual(body.source.items.map((item: Item) => [item.id, item.include]), [["l1", false], ["l2", true]]);
  assert.equal(body.source.draftId, "s");
  assert.deepEqual(body.destinations.map((page: Item) => page.draftId), ["t"]);
  const sections = log.scan.migrate.sections(state);
  assert.deepEqual(JSON.parse(JSON.stringify([sections.done.length, sections.created.map((entry: Item) => entry.item.title)])), [1, ["Milch"]]);
  assert.deepEqual(JSON.parse(JSON.stringify(log.scan.migrate.counts(state))), { moved: 1, done: 1, created: 1 });
});

test("migrate.js: a title edit keeps a picked line while it still fits and lets it go when it does not", () => {
  const log = load();
  const source = pageOfLines(log, "yesterday", "s", [draftLine("l1", "migrated", "Post abholen", "edited")]);
  const dest = pageOfLines(log, "today", "t", [draftLine("l1", "task", "Post abholen")]);
  const spot = { draftId: "t", lineId: "l1", title: "Post abholen", place: { kind: "daily" } };
  const model = log.scan.migrate;
  const state = model.create({ migrations: [row("l1", "ambiguous")], spots: [spot] }, [source, dest]);
  model.pick(state, "l1", spot);
  model.setTitle(state, "l1", "Post holen");
  assert.deepEqual(JSON.parse(JSON.stringify(model.pairsBody(state))), {}, "the check is asked without the pick");
  const asked = model.askedOf(state);
  const check = (candidates: Item[]) => ({ migrations: [row("l1", "unmatched", { candidates })], spots: [spot], pages: [] });
  assert.equal(model.merge(state, check([{ ...spot, score: 0.6 }]), asked), true);
  assert.equal(model.effective(state.rows[0]), "matched");
  model.setTitle(state, "l1", "Zahnarzt");
  assert.equal(model.merge(state, check([]), model.askedOf(state)), false);
  assert.equal(state.rows[0].pick, null);
});

test("roles: the first photo is yesterday, the second today, the rest other pages; a tap cycles; Done needs one yesterday and one more page", () => {
  const roles = load().scan.roles;
  assert.deepEqual([0, 1, 2, 3].map((count) => roles.defaultRole(count)), ["yesterday", "today", "other", "other"]);
  assert.deepEqual(["yesterday", "today", "other"].map((role) => roles.next(role)), ["today", "other", "yesterday"]);
  assert.equal(roles.problem(["yesterday"]), "other");
  assert.equal(roles.problem(["today", "other"]), "yesterday");
  assert.equal(roles.problem(["yesterday", "yesterday", "other"]), "yesterday");
  assert.equal(roles.problem(["yesterday", "today", "other"]), "");
  assert.equal(roles.yesterdayOf("2026-11-01"), "2026-10-31");
});

const READING = { id: "c1", name: "Reading list" };
const withGuess = (page: Item, type: string): Item => ({ ...page, guess: { type, source: "llm" } });

/** Yesterday, today, an other page read as monthly tasks and an other page the scan guessed as a note. */
function fourPages(log: Record<string, any>) {
  const source = pageOfLines(log, "yesterday", "s", [draftLine("l1", "migrated", "Dune lesen", "edited")]);
  const today = pageOfLines(log, "today", "t", [draftLine("l1", "task", "Milch")]);
  const month = withGuess(pageOfLines(log, "other", "m", [draftLine("l1", "task", "Steuer")]), "log");
  month.state.kind = "month-task";
  const note = withGuess(pageOfLines(log, "other", "n", [draftLine("l1", "task", "Dune lesen"), draftLine("l2", "task", "Krieg und Frieden")]), "note");
  return { source, today, month, note, state: log.scan.migrate.create({ migrations: [], spots: [] }, [source, today, month, note]) };
}

test("places: an other page starts on the kind its draft read, or on no place when the scan guessed a note or collection", () => {
  const { today, month, note } = fourPages(load());
  assert.deepEqual([today.place.kind, month.place.kind, note.place.kind], ["daily", "month-task", "none"]);
  assert.equal(note.place.collection, null);
});

test("places: Apply waits while an other page has no place, and the page is left out of the request until it has one", () => {
  const log = load();
  const { note, state } = fourPages(log);
  const model = log.scan.migrate;
  assert.equal(model.blocked(state), "place");
  assert.deepEqual(model.requestBody(state, false).destinations.map((page: Item) => page.draftId), ["t", "m"]);
  model.setPlace(note, { kind: "collection", collection: READING });
  assert.equal(model.blocked(state), "");
  const body = JSON.parse(JSON.stringify(model.requestBody(state, true)));
  assert.deepEqual(body.destinations.map((page: Item) => [page.draftId, page.collectionId ?? null]), [["t", null], ["m", null], ["n", "c1"]]);
});

test("places: the lines of a collection page, and of a page with no place, are never listed as new, and the quiet count says how many are not added", () => {
  const log = load();
  const { note, state } = fourPages(log);
  const model = log.scan.migrate;
  const titles = () => model.sections(state).created.map((entry: Item) => entry.item.title);
  assert.deepEqual(JSON.parse(JSON.stringify(titles())), ["Milch", "Steuer"]);
  assert.equal(model.sections(state).notFiled, 0);
  model.setPlace(note, { kind: "collection", collection: READING });
  assert.deepEqual(JSON.parse(JSON.stringify(titles())), ["Milch", "Steuer"]);
  assert.equal(model.sections(state).notFiled, 2);
});

test("places: a daily or monthly pick sets the day or month of the page, a place with no real choice says so", () => {
  const log = load();
  const { month, state } = fourPages(log);
  const model = log.scan.migrate;
  model.setPlace(month, { kind: "month-task", month: "2026-12" });
  assert.equal(month.state.month, "2026-12");
  model.setPlace(month, { kind: "daily", date: "2026-11-20" });
  assert.equal(month.state.date, "2026-11-20");
  assert.equal(model.logKindOf({ kind: "collection", collection: READING }), null);
  assert.equal(model.logKindOf({ kind: "future" }), "future");
  assert.equal(state.pages.length, 4);
});

const FRESH = { id: null, name: "Seed vault", isNew: true };

test("new collection: a place with a new name is placed, and the request sends newCollection instead of collectionId", () => {
  const log = load();
  const { note, state } = fourPages(log);
  const model = log.scan.migrate;
  model.setPlace(note, { kind: "collection", collection: FRESH });
  assert.equal(model.blocked(state), "");
  assert.equal(model.onCollection(note), true);
  for (const applying of [false, true]) {
    const body = JSON.parse(JSON.stringify(model.requestBody(state, applying)));
    const page = body.destinations.find((entry: Item) => entry.draftId === "n");
    assert.equal(page.newCollection, "Seed vault");
    assert.equal("collectionId" in page, false);
  }
});

test("new collection: after the apply the person lands on the collection the answer names", () => {
  const log = load();
  const source = pageOfLines(log, "yesterday", "s", [draftLine("l1", "migrated", "Dune lesen")]);
  const note = withGuess(pageOfLines(log, "other", "n", [draftLine("l1", "task", "Dune lesen")]), "note");
  const model = log.scan.migrate;
  const state = model.create({ migrations: [], spots: [] }, [source, note]);
  model.setPlace(note, { kind: "collection", collection: FRESH });
  const answer = { migrations: [], pages: [{ draftId: "n", kind: "collection", collection: { id: "made-1", name: "Seed vault" } }, { draftId: "s", kind: "daily" }] };
  assert.deepEqual(JSON.parse(JSON.stringify(model.landing(state, answer))), { view: "notes", collection: { id: "made-1", name: "Seed vault", count: 0, pages: [] }, moved: [] });
});
