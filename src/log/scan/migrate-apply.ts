import { HttpError } from "../../app-kit/http.ts";
import { inTransaction, type Db } from "../../db.ts";
import { createCollectionStore } from "../collections.ts";
import { updateEntry } from "../move.ts";
import type { EntryStore } from "../store.ts";
import type { EntryChange } from "../types.ts";
import { applyLogDraft, type ApplyOutcome } from "./apply.ts";
import { snapshotOf } from "./fields.ts";
import { pairMigration, type Migration, type MigrationRow, type Spot } from "./migrate.ts";
import { isCollectionPage, type MigratePage, type MigrateRequest } from "./migrate-request.ts";
import type { SlotReader } from "./plan.ts";
import { placeReview, toLine, type SentItem } from "./request.ts";
import type { Slot } from "./types.ts";

/** One page of the answer of an apply: where it filed and what was written on it (the moved tasks included). A collection page also names its collection. */
export type MigratedPage = { draftId: string; kind: string; date: string | null; month: string | null; page: number; results: ApplyOutcome[]; collection?: { id: string; name: string } };

/** A page as the apply writes it: the collection it files on is real now (made when its name was new), or null for a log page. */
type Filed = { page: MigratePage; collection: { id: string; name: string } | null };

/** A pair that moves a task: the task the app has and the line it moves onto. */
type Move = MigrationRow & { entry: NonNullable<MigrationRow["entry"]>; destination: Spot };

const lineKey = (draftId: string, lineId: string): string => `${draftId}|${lineId}`;

/** The pairing of a request against the log as it is now. */
export function migrationOf(set: MigrateRequest, reader: SlotReader): Migration {
  const source = { draftId: set.source.draft.id, date: set.source.review.date!, lines: set.source.review.items.map((item) => toLine(item)) };
  const destinations = set.destinations.map((page) => ({
    draftId: page.draft.id,
    place: { kind: isCollectionPage(page) ? ("collection" as const) : page.review.kind, date: page.review.date, month: page.review.month, collectionId: page.collectionId },
    placed: placeReview(page.review, page.draft.fallbackDate),
  }));
  return pairMigration(source, destinations, set.picks, reader);
}

/** The rows that move a task: a clear pair with a destination line, for a task the app has. */
function movesIn(migration: Migration): Move[] {
  return migration.rows.filter((row): row is Move => row.status === "matched" && !!row.entry && !!row.destination);
}

/** One destination line: not written when it moves a task, plain new when it is a free task line (it never carries another task by itself). */
function markItem(item: SentItem, draftId: string, moved: ReadonlySet<string>, free: ReadonlySet<string>): SentItem {
  const key = lineKey(draftId, item.id);
  if (moved.has(key)) return { ...item, include: false };
  return free.has(key) ? { ...item, unmatched: true } : item;
}

/** The pages as the migration reads and writes them. Every > line of yesterday writes nothing: its task moved (and left the trace) or stays open. */
export function preparedPages(set: MigrateRequest, migration: Migration): { source: MigratePage; destinations: MigratePage[] } {
  const moved = new Set(movesIn(migration).map((row) => lineKey(row.destination.draftId, row.destination.lineId)));
  const free = new Set(migration.spots.map((spot) => lineKey(spot.draftId, spot.lineId)));
  const mark = (page: MigratePage): MigratePage => ({ ...page, review: { ...page.review, items: page.review.items.map((item) => markItem(item, page.draft.id, moved, free)) } });
  const closing = (item: SentItem): SentItem => (item.type === "migrated" ? { ...item, include: false } : item);
  const source = { ...set.source, review: { ...set.source.review, items: set.source.review.items.map(closing) } };
  return { source, destinations: set.destinations.map(mark) };
}

/** What moving a task onto its new line changes: the line's type, the page it files on, and a > trace left where it was. */
function changeFor(page: MigratePage, itemId: string): EntryChange {
  const at = page.review.items.findIndex((item) => item.id === itemId);
  const item = page.review.items[at];
  const slot: Slot | null = placeReview(page.review, page.draft.fallbackDate)[at].slot;
  const marks = { type: item.type, trace: "migrated" as const, ...(item.important ? { important: true } : {}) };
  if (page.collectionId) return { ...marks, collectionId: page.collectionId };
  if (!slot) throw new HttpError(400, "the chosen line has no real day or month");
  return { ...marks, date: slot.date, horizon: slot.horizon, ...(item.section ? { section: item.section } : {}) };
}

/** Moves one task onto its new line through the move path: id and sync link kept, a > trace on the old page, the migrations count one up. */
function moveOne(db: Db, store: EntryStore, userId: string, now: number, move: Move, page: MigratePage): ApplyOutcome {
  const moved = updateEntry(db, userId, move.entry.id, changeFor(page, move.destination.lineId), now);
  if (!moved) throw new HttpError(400, "the task is not there any more");
  if (!page.collectionId) store.setScanProvenance(userId, moved.id, snapshotOf(moved, now));
  return { id: move.destination.lineId, outcome: "updated", entry: moved };
}

/** What applying needs besides the page: the stores and who and when. `readerFor` reads the log fresh, since earlier pages changed it. */
type Env = { db: Db; store: EntryStore; readerFor: () => SlotReader; userId: string; now: number };

/** Applies one page and answers where it filed. A collection page files nothing but the tasks moved onto it. */
function applyPage(env: Env, { page, collection }: Filed, moved: ApplyOutcome[]): MigratedPage {
  const { review, draft } = page;
  const written = collection ? [] : applyLogDraft(env.db, env.store, env.readerFor(), env.userId, draft, review, env.now, true);
  draft.applied = true;
  const answer = { draftId: draft.id, kind: collection ? "collection" : review.kind, date: review.date, month: review.month, page: review.page, results: [...moved, ...written] };
  return collection ? { ...answer, collection } : answer;
}

/** The collection a page files on, made now when its name is new (the store hands back the one the person has under that name, ignoring case). Null for a log page. */
function collectionFor(env: Env, page: MigratePage): Filed {
  const store = createCollectionStore(env.db);
  const found = page.newCollection ? store.create(env.userId, page.newCollection, env.now) : page.collectionId ? store.get(env.userId, page.collectionId) : undefined;
  if (!found) return { page, collection: null };
  return { page: { ...page, collectionId: found.id, newCollection: null }, collection: { id: found.id, name: found.name } };
}

/**
 * Applies a migration in one transaction: the collections that are new are made, the tasks move onto their new lines, then every destination page is
 * applied, then yesterday's page last, so the result never depends on the order of the photos. The > lines of yesterday close nothing (their trace is
 * the record), x lines mark done as in a normal scan. A draft applies once (409). On a failure nothing stays written (no collection either) and no draft is used up.
 */
export function applyMigration(env: Env, set: MigrateRequest): { migrations: MigrationRow[]; pages: MigratedPage[] } {
  const all = [set.source, ...set.destinations];
  if (all.some((page) => page.draft.applied)) throw new HttpError(409, "This scan was already applied.");
  const migration = migrationOf(set, env.readerFor());
  const prepared = preparedPages(set, migration);
  const moves = movesIn(migration);
  try {
    const pages = inTransaction(env.db, () => {
      const filed = prepared.destinations.map((page) => collectionFor(env, page));
      const movedTo = ({ page }: Filed): ApplyOutcome[] => moves.filter((move) => move.destination.draftId === page.draft.id).map((move) => moveOne(env.db, env.store, env.userId, env.now, move, page));
      const done = filed.map((one) => applyPage(env, one, movedTo(one)));
      return [...done, applyPage(env, { page: prepared.source, collection: null }, [])];
    });
    return { migrations: migration.rows, pages };
  } catch (error) {
    all.forEach((page) => { page.draft.applied = false; });
    throw error;
  }
}
