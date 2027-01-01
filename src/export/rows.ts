import type { Db } from "../db.ts";

type Row = Record<string, string | number | null>;

/** Runs a query for the user and returns its rows as plain objects. */
function all(db: Db, sql: string, userId: string): Row[] {
  return (db.prepare(sql).all(userId) as Row[]).map((row) => ({ ...row }));
}

/** The export lists that come straight from the database, one key per list of the format. Rows use the column names in camelCase. Only the user's own rows. */
export type ExportTables = {
  notebooks: Row[];
  entries: Row[];
  entryTags: Row[];
  entryTraces: Row[];
  collections: Row[];
  collectionPages: Row[];
  paperPages: Row[];
  pagePhotos: Row[];
  indexEntries: Row[];
};

/** Reads every list of the format for one user. Each query names its columns, so a column added later is never exported by accident. */
export function readTables(db: Db, userId: string): ExportTables {
  return {
    notebooks: all(db, "SELECT id, name, page_count AS pageCount, started_on AS startedOn, ended_on AS endedOn, created_at AS createdAt FROM notebooks WHERE user_id = ? ORDER BY created_at, id", userId),
    entries: all(
      db,
      "SELECT id, date, time, type, title, tag, position, body, indent, important, agent, horizon, paper_page AS paperPage, collection_id AS collectionId, notebook_id AS notebookId, note_kind AS noteKind, section, created_at AS createdAt, updated_at AS updatedAt FROM entries WHERE user_id = ? ORDER BY date, position, id",
      userId,
    ),
    entryTags: all(db, "SELECT t.entry_id AS entryId, t.position, t.tag FROM entry_tags t JOIN entries e ON e.id = t.entry_id WHERE e.user_id = ? ORDER BY t.entry_id, t.position", userId),
    entryTraces: all(db, "SELECT id, entry_id AS entryId, date, horizon, kind, title FROM entry_traces WHERE user_id = ? ORDER BY date, created_at, id", userId),
    collections: all(db, "SELECT id, name, paper_page AS paperPage, notebook_id AS notebookId FROM collections WHERE user_id = ? ORDER BY created_at, id", userId),
    collectionPages: all(db, "SELECT p.collection_id AS collectionId, p.page, p.number FROM collection_pages p JOIN collections c ON c.id = p.collection_id WHERE c.user_id = ? ORDER BY p.collection_id, p.page", userId),
    paperPages: all(db, "SELECT kind, ref, page, number, notebook_id AS notebookId FROM paper_pages WHERE user_id = ? ORDER BY kind, ref, page", userId),
    pagePhotos: all(
      db,
      "SELECT id, notebook_id AS notebookId, number, kind, ref, page, collection_id AS collectionId, bytes, created_at AS createdAt FROM page_photos WHERE user_id = ? ORDER BY created_at, rowid",
      userId,
    ),
    indexEntries: all(db, "SELECT id, notebook_id AS notebookId, topic, pages, position, source FROM index_entries WHERE user_id = ? ORDER BY notebook_id, position, id", userId),
  };
}

/** The photos of the free notes of one user: the entry id and the JPEG bytes. */
export function readNotePhotos(db: Db, userId: string): Array<{ entryId: string; image: Buffer }> {
  const rows = db
    .prepare("SELECT p.entry_id AS entryId, p.image AS image FROM entry_photos p JOIN entries e ON e.id = p.entry_id WHERE e.user_id = ? ORDER BY p.entry_id")
    .all(userId) as Array<{ entryId: string; image: Uint8Array }>;
  return rows.map((row) => ({ entryId: row.entryId, image: Buffer.from(row.image) }));
}
