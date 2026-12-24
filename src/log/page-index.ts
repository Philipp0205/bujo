import type { Db } from "../db.ts";
import { createCollectionStore } from "./collections.ts";
import { createPaperPageStore } from "./paper-pages.ts";
import type { Entry } from "./types.ts";

/** What a listed notebook page is: a day, a month log, a future log or a collection. */
export type IndexKind = "day" | "month" | "future" | "collection";

/** One known notebook page. `ref` is a date, a month (YYYY-MM) or a collection id. `page` is the physical page of a day, else 1. `label` is a collection's name. */
export type IndexPage = { number: number; kind: IndexKind; ref: string; page: number; label?: string };

const KIND_ORDER: readonly IndexKind[] = ["day", "month", "future", "collection"];

/** Ascending by number, then by kind (day, month, future, collection), then ref, then physical page. */
function byPosition(a: IndexPage, b: IndexPage): number {
  return a.number - b.number || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.ref.localeCompare(b.ref) || a.page - b.page;
}

/** Every known paper page of the user: stored scan numbers plus each numbered page of every collection. Gaps are fine, nothing is invented. With a notebook id: only that notebook's pages. */
export function listIndex(db: Db, userId: string, notebookId?: string): IndexPage[] {
  const scanned: IndexPage[] = createPaperPageStore(db)
    .list(userId, notebookId)
    .map(({ kind, ref, page, number }) => ({ number, kind, ref, page }));
  const collections: IndexPage[] = createCollectionStore(db)
    .list(userId, notebookId)
    .flatMap((collection) =>
      collection.pages.flatMap((entry) => (entry.number === null ? [] : [{ number: entry.number, kind: "collection" as const, ref: collection.id, page: entry.page, label: collection.name }])),
    );
  return [...scanned, ...collections].sort(byPosition);
}

/** The key a stored page is looked up by. */
const keyOf = (kind: IndexKind, ref: string, page: number): string => `${kind}|${ref}|${page}`;

/** The number of the future log page an entry of that month sits on: the latest future page that starts at or before the month. */
function futureNumber(pages: readonly IndexPage[], month: string): number | null {
  const starts = pages.filter((page) => page.kind === "future" && page.ref <= month).sort((a, b) => b.ref.localeCompare(a.ref));
  return starts[0]?.number ?? null;
}

/** For search results: the notebook page number each entry is written on (its day, month page, future page or collection page), null when none is stored. */
export function numberLookup(db: Db, userId: string): (entry: Entry) => number | null {
  const pages = listIndex(db, userId);
  const byKey = new Map<string, number>();
  for (const page of pages) if (!byKey.has(keyOf(page.kind, page.ref, page.page))) byKey.set(keyOf(page.kind, page.ref, page.page), page.number);
  return (entry) => {
    if (entry.body) return null;
    const month = entry.date.slice(0, 7);
    if (entry.collectionId) return byKey.get(keyOf("collection", entry.collectionId, entry.page ?? 1)) ?? null;
    if (entry.horizon === "future") return futureNumber(pages, month);
    if (entry.horizon === "month-calendar") return byKey.get(keyOf("month", month, 1)) ?? null;
    if (entry.horizon === "month-task") return byKey.get(keyOf("month", month, 2)) ?? null;
    return byKey.get(keyOf("day", entry.date, entry.page ?? 1)) ?? null;
  };
}
