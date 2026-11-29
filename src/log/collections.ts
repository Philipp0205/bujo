import crypto from "node:crypto";
import { inTransaction, type Db } from "../db.ts";
import type { Checked, Collection, CollectionPage } from "./types.ts";
import { createNotebookStore } from "./notebooks.ts";

/** The longest collection name, in characters. */
export const COLLECTION_NAME_MAX = 60;

type Row = { id: string; name: string; created_at: number; count: number; paper_page: number | null; notebook_id: string | null };

/** The highest notebook page number a collection can have. */
export const PAPER_PAGE_MAX = 9999;

/** The named pages of one user. Local only: nothing here ever reaches a sync target. */
export type CollectionStore = {
  /** Every collection of the user with how many entries it holds, like an index: those with a page number first by number, then the rest in the order they were made. */
  list(userId: string, notebookId?: string): Collection[];
  get(userId: string, id: string): Collection | undefined;
  /** A new, empty collection without a page number, in the given notebook (the user's active one when none is given; the caller checks the id). A name the user already has (ignoring case) answers that collection and makes no second one. */
  create(userId: string, name: string, now: number, notebookId?: string): Collection;
  /** Files a collection in another notebook, with its extra pages and its page photos. Page numbers past the end of the new notebook are cleared; the extra pages themselves stay. Undefined for an unknown id; the caller checks the notebook id. Local only. */
  setNotebook(userId: string, id: string, notebookId: string): Collection | undefined;
  /** Sets or (with null) clears the notebook page number. Undefined for an unknown id. */
  setPaperPage(userId: string, id: string, page: number | null): Collection | undefined;
  /**
   * Adds a physical page to a collection, with its notebook page number or null. A collection that is still blank (page 1 has no number,
   * no entry and no photo) takes the number on page 1 instead of growing a second page. Undefined for an unknown id.
   */
  addPage(userId: string, id: string, number: number | null): { collection: Collection; page: number } | undefined;
  /** Sets or (null) clears the number of one page of a collection (page 1 is the paperPage). Undefined for an unknown id or page. */
  setPageNumber(userId: string, id: string, page: number, number: number | null): Collection | undefined;
  /** Renames a collection. Undefined for an unknown id; "taken" when a different collection has that name (ignoring case). */
  rename(userId: string, id: string, name: string): Collection | "taken" | undefined;
  /**
   * Deletes a collection with its entries, its page photo rows and its index listing (the page number goes with the row). Nothing goes back to a day.
   * False for an unknown id. One transaction, local only: nothing is deleted on Nextcloud.
   */
  remove(userId: string, id: string): boolean;
};

/** Checks a name: one line of text, trimmed, within the limit. */
export function checkCollectionName(value: unknown): Checked<string> {
  if (typeof value !== "string") return { ok: false, error: "name must be text" };
  const name = value.trim().replace(/\s+/g, " ");
  if (name === "") return { ok: false, error: "name is required" };
  if (name.length > COLLECTION_NAME_MAX) return { ok: false, error: `name is too long (at most ${COLLECTION_NAME_MAX} characters)` };
  if (/[\u0000-\u001f\u007f]/.test(name)) return { ok: false, error: "name must be one line of plain text" };
  return { ok: true, value: name };
}

/** Checks a notebook page number: null (none) or a whole number from 1 to 9999. Text is refused, even digits. */
export function checkPaperPage(value: unknown): Checked<number | null> {
  if (value === null) return { ok: true, value: null };
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > PAPER_PAGE_MAX) {
    return { ok: false, error: `paperPage must be null or a whole number from 1 to ${PAPER_PAGE_MAX}` };
  }
  return { ok: true, value };
}

/** The pages of a collection: the first (its paperPage) and then the added ones, in order. */
function pagesOf(db: Db, id: string, first: number | null): CollectionPage[] {
  const more = db.prepare("SELECT page, number FROM collection_pages WHERE collection_id = ? ORDER BY page").all(id) as Array<{ page: number; number: number | null }>;
  return [{ page: 1, number: first }, ...more.map((row) => ({ page: Number(row.page), number: row.number === null ? null : Number(row.number) }))];
}

function toCollection(db: Db, row: Row): Collection {
  const page = row.paper_page === null || row.paper_page === undefined ? null : Number(row.paper_page);
  return {
    id: row.id,
    name: row.name,
    count: Number(row.count),
    createdAt: Number(row.created_at),
    paperPage: page,
    notebookId: row.notebook_id ?? null,
    pages: pagesOf(db, row.id, page),
  };
}

/** Deletes every entry filed on a page (their tags, photos and traces go with them by cascade). Nothing is moved onto a day. */
function deleteEntries(db: Db, userId: string, id: string): void {
  db.prepare("DELETE FROM entries WHERE user_id = ? AND collection_id = ?").run(userId, id);
}

/** The collections table, always scoped to one user. */
export function createCollectionStore(db: Db): CollectionStore {
  const select = "SELECT c.id, c.name, c.created_at, c.paper_page, c.notebook_id, (SELECT COUNT(*) FROM entries e WHERE e.collection_id = c.id) AS count FROM collections c WHERE c.user_id = ?";

  function get(userId: string, id: string): Collection | undefined {
    const row = db.prepare(`${select} AND c.id = ?`).get(userId, id) as Row | undefined;
    return row ? toCollection(db, row) : undefined;
  }

  /** True while page 1 of a collection is untouched: no number, no extra page, no entry, no photo. */
  function isBlank(collection: Collection): boolean {
    if (collection.paperPage !== null || collection.pages.length > 1 || collection.count > 0) return false;
    return db.prepare("SELECT 1 FROM page_photos WHERE collection_id = ?").get(collection.id) === undefined;
  }

  return {
    list(userId, notebookId) {
      const scoped = notebookId === undefined ? "" : " AND c.notebook_id = ?";
      const args = notebookId === undefined ? [userId] : [userId, notebookId];
      return (db.prepare(`${select}${scoped} ORDER BY c.paper_page IS NULL, c.paper_page, c.created_at, c.id`).all(...args) as Row[]).map((row) => toCollection(db, row));
    },

    get,

    create(userId, name, now, chosen) {
      const same = db.prepare(`${select} AND lower(c.name) = lower(?)`).get(userId, name) as Row | undefined;
      if (same) return toCollection(db, same);
      const id = crypto.randomUUID();
      const notebookId = chosen ?? createNotebookStore(db).active(userId, now).id;
      db.prepare("INSERT INTO collections (id, user_id, name, created_at, notebook_id) VALUES (?, ?, ?, ?, ?)").run(id, userId, name, now, notebookId);
      return get(userId, id)!;
    },

    setNotebook(userId, id, notebookId) {
      if (!get(userId, id)) return undefined;
      const room = createNotebookStore(db).get(userId, notebookId)?.pageCount ?? 0;
      inTransaction(db, () => {
        db.prepare("UPDATE collections SET notebook_id = ? WHERE user_id = ? AND id = ?").run(notebookId, userId, id);
        // A page number past the end of the new notebook means nothing there, so it is cleared. Extra pages stay; only their numbers are cleared.
        db.prepare("UPDATE collections SET paper_page = NULL WHERE user_id = ? AND id = ? AND paper_page > ?").run(userId, id, room);
        db.prepare("UPDATE collection_pages SET number = NULL WHERE collection_id = ? AND number > ?").run(id, room);
        db.prepare("UPDATE page_photos SET notebook_id = ? WHERE user_id = ? AND collection_id = ?").run(notebookId, userId, id);
      });
      return get(userId, id)!;
    },

    setPaperPage(userId, id, page) {
      if (!get(userId, id)) return undefined;
      db.prepare("UPDATE collections SET paper_page = ? WHERE user_id = ? AND id = ?").run(page, userId, id);
      return get(userId, id)!;
    },

    addPage(userId, id, number) {
      const collection = get(userId, id);
      if (!collection) return undefined;
      if (isBlank(collection)) return { collection: this.setPaperPage(userId, id, number)!, page: 1 };
      const page = Math.max(...collection.pages.map((entry) => entry.page)) + 1;
      db.prepare("INSERT INTO collection_pages (collection_id, page, number) VALUES (?, ?, ?)").run(id, page, number);
      return { collection: get(userId, id)!, page };
    },

    setPageNumber(userId, id, page, number) {
      const collection = get(userId, id);
      if (!collection || !collection.pages.some((entry) => entry.page === page)) return undefined;
      if (page === 1) return this.setPaperPage(userId, id, number);
      db.prepare("UPDATE collection_pages SET number = ? WHERE collection_id = ? AND page = ?").run(number, id, page);
      return get(userId, id)!;
    },

    rename(userId, id, name) {
      if (!get(userId, id)) return undefined;
      const same = db.prepare("SELECT id FROM collections WHERE user_id = ? AND lower(name) = lower(?) AND id <> ?").get(userId, name, id);
      if (same) return "taken";
      db.prepare("UPDATE collections SET name = ? WHERE user_id = ? AND id = ?").run(name, userId, id);
      return get(userId, id)!;
    },

    remove(userId, id) {
      if (!get(userId, id)) return false;
      inTransaction(db, () => {
        deleteEntries(db, userId, id);
        db.prepare("DELETE FROM collection_pages WHERE collection_id = ?").run(id);
        db.prepare("DELETE FROM page_photos WHERE user_id = ? AND collection_id = ?").run(userId, id);
        db.prepare("DELETE FROM collections WHERE user_id = ? AND id = ?").run(userId, id);
      });
      return true;
    },
  };
}
