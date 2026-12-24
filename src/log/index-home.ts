import type { Db } from "../db.ts";
import { createCollectionStore } from "./collections.ts";
import { createNotebookStore } from "./notebooks.ts";
import { listIndex, type IndexKind, type IndexPage } from "./page-index.ts";
import { newestPhotoByRef } from "./page-photos.ts";
import { createEntryStore } from "./store.ts";

/** One row of the index home. `numbers` are the notebook pages it covers (none yet: empty). `open` is the open task count of a day. `photo` is the id of its newest kept photo. */
export type HomeRow = { kind: IndexKind; ref: string; label?: string; numbers: number[]; open?: number; photo: string | null };

/** The index page of the active notebook: its name and its four groups of rows, in notebook order. */
export type IndexHome = {
  notebook: { id: string; name: string };
  future: HomeRow;
  months: HomeRow[];
  days: HomeRow[];
  collections: HomeRow[];
};

type Photos = ReturnType<typeof newestPhotoByRef>;

/** The page numbers of some pages, each once, ascending. */
function numbersOf(pages: readonly IndexPage[]): number[] {
  return [...new Set(pages.map((page) => page.number))].sort((a, b) => a - b);
}

/** The pages of one kind of the index, grouped by ref. */
function groupByRef(pages: readonly IndexPage[], kind: IndexKind): Map<string, IndexPage[]> {
  const groups = new Map<string, IndexPage[]>();
  for (const page of pages.filter((item) => item.kind === kind)) groups.set(page.ref, [...(groups.get(page.ref) ?? []), page]);
  return groups;
}

/** The id of the newest photo among the given refs of one kind, or null. */
function newestPhoto(photos: Photos, kind: IndexKind, refs: readonly string[]): string | null {
  const found = refs.map((ref) => photos.get(`${kind}|${ref}`)).filter((photo) => photo !== undefined);
  found.sort((a, b) => b.createdAt - a.createdAt);
  return found[0]?.id ?? null;
}

/** The monthly logs: every month with a stored number, plus the month of today, ascending. */
function monthRows(pages: readonly IndexPage[], photos: Photos, today: string): HomeRow[] {
  const groups = groupByRef(pages, "month");
  if (!groups.has(today.slice(0, 7))) groups.set(today.slice(0, 7), []);
  return [...groups.keys()].sort().map((ref) => ({ kind: "month", ref, numbers: numbersOf(groups.get(ref)!), photo: newestPhoto(photos, "month", [ref]) }));
}

/** The daily logs: every day with a stored number or an open task, plus today, ascending. Days not on paper yet have no numbers. */
function dayRows(pages: readonly IndexPage[], photos: Photos, open: Record<string, number>, today: string): HomeRow[] {
  const groups = groupByRef(pages, "day");
  const refs = new Set([...groups.keys(), ...Object.keys(open), today]);
  return [...refs].sort().map((ref) => ({ kind: "day", ref, numbers: numbersOf(groups.get(ref) ?? []), open: open[ref] ?? 0, photo: newestPhoto(photos, "day", [ref]) }));
}

/** The one future log row: the numbers of all its pages, and its newest photo. */
function futureRow(pages: readonly IndexPage[], photos: Photos): HomeRow {
  const own = pages.filter((page) => page.kind === "future");
  return { kind: "future", ref: "future", numbers: numbersOf(own), photo: newestPhoto(photos, "future", own.map((page) => page.ref)) };
}

/** The collections of the notebook, numbered ones first (the order the store lists them in). */
function collectionRows(db: Db, userId: string, notebookId: string, photos: Photos): HomeRow[] {
  return createCollectionStore(db)
    .list(userId, notebookId)
    .map((collection) => ({
      kind: "collection" as const,
      ref: collection.id,
      label: collection.name,
      numbers: collection.pages.flatMap((page) => (page.number === null ? [] : [page.number])).sort((a, b) => a - b),
      photo: newestPhoto(photos, "collection", [collection.id]),
    }));
}

/** Builds the index home in a few queries, so the screen needs no read per row. `today` is the client's day (YYYY-MM-DD). */
export function buildIndexHome(db: Db, userId: string, now: number, today: string): IndexHome {
  const notebook = createNotebookStore(db).active(userId, now);
  const pages = listIndex(db, userId, notebook.id);
  const photos = newestPhotoByRef(db, userId);
  const open = createEntryStore(db).openCountsByDay(userId);
  return {
    notebook: { id: notebook.id, name: notebook.name },
    future: futureRow(pages, photos),
    months: monthRows(pages, photos, today),
    days: dayRows(pages, photos, open, today),
    collections: collectionRows(db, userId, notebook.id, photos),
  };
}
