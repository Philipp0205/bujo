import crypto from "node:crypto";
import { inTransaction, type Db } from "../db.ts";
import { INDEX_TOPIC_MAX, normalizePages, type IndexLine } from "./index-lines.ts";
import type { Checked } from "./types.ts";

/** Where a line of the index came from: read from the scanned index page, or typed in the app. */
export type IndexSource = "scan" | "typed";

/** One line of the written index of a notebook. `position` is the order on the paper index, from 1. */
export type IndexEntry = { id: string; notebookId: string; topic: string; pages: string; position: number; source: IndexSource };

type Row = { id: string; notebook_id: string; topic: string; pages: string; position: number; source: IndexSource };

/** The written index lines of one user. Local only: nothing here ever reaches a sync target. */
export type IndexEntryStore = {
  /** The lines of a notebook in the order written. */
  list(userId: string, notebookId: string): IndexEntry[];
  /** Adds a line at the end. */
  add(userId: string, notebookId: string, line: IndexLine, source: IndexSource): IndexEntry;
  /** Changes the topic and/or the pages of a line. Undefined for an unknown id. */
  update(userId: string, id: string, patch: Partial<IndexLine>): IndexEntry | undefined;
  /** Removes a line and closes the gap in the order. False for an unknown id. */
  remove(userId: string, id: string): boolean;
  /** Adds reviewed scan lines: a line whose topic matches an existing one (ignoring case and spacing) updates its pages, any other is added at the end. Answers the whole index. */
  merge(userId: string, notebookId: string, lines: readonly IndexLine[]): IndexEntry[];
};

/** Checks a topic: one line of text, trimmed, within the limit. */
export function checkTopic(value: unknown): Checked<string> {
  if (typeof value !== "string") return { ok: false, error: "topic must be text" };
  const topic = value.trim().replace(/\s+/g, " ");
  if (topic === "") return { ok: false, error: "topic is required" };
  if (topic.length > INDEX_TOPIC_MAX) return { ok: false, error: `topic is too long (at most ${INDEX_TOPIC_MAX} characters)` };
  if (/[\u0000-\u001f\u007f]/.test(topic)) return { ok: false, error: "topic must be one line of plain text" };
  return { ok: true, value: topic };
}

const PAGES = /^\d{1,4}(?:-\d{1,4})?(?:, \d{1,4}(?:-\d{1,4})?)*$/;

/** Checks the page numbers of a line: "" or numbers and ranges like "12", "14-15", "20, 23". Written the usual way ("12,13") is tidied. */
export function checkPages(value: unknown): Checked<string> {
  if (typeof value !== "string") return { ok: false, error: "pages must be text" };
  const pages = normalizePages(value);
  if (pages === "") return { ok: true, value: "" };
  if (pages.length > 40 || !PAGES.test(pages)) return { ok: false, error: "pages must be numbers like 12, 14-15 or 20, 23" };
  return { ok: true, value: pages };
}

/** Checks the lines of a reviewed scan: a list of { topic, pages }. */
export function checkLines(value: unknown): Checked<IndexLine[]> {
  if (!Array.isArray(value) || value.length > 200) return { ok: false, error: "lines must be a list of { topic, pages }" };
  const lines: IndexLine[] = [];
  for (const item of value) {
    const entry = (item ?? {}) as Record<string, unknown>;
    const topic = checkTopic(entry.topic);
    if (!topic.ok) return topic;
    const pages = checkPages(entry.pages ?? "");
    if (!pages.ok) return pages;
    lines.push({ topic: topic.value, pages: pages.value });
  }
  return { ok: true, value: lines };
}

const toEntry = (row: Row): IndexEntry => ({ id: row.id, notebookId: row.notebook_id, topic: row.topic, pages: row.pages, position: Number(row.position), source: row.source });

const keyOf = (topic: string): string => topic.replace(/\s+/g, " ").trim().toLowerCase();

/** The index_entries table, always scoped to one user. */
export function createIndexEntryStore(db: Db): IndexEntryStore {
  const select = "SELECT id, notebook_id, topic, pages, position, source FROM index_entries WHERE user_id = ?";

  function list(userId: string, notebookId: string): IndexEntry[] {
    return (db.prepare(`${select} AND notebook_id = ? ORDER BY position, id`).all(userId, notebookId) as Row[]).map(toEntry);
  }

  function add(userId: string, notebookId: string, line: IndexLine, source: IndexSource): IndexEntry {
    const top = db.prepare("SELECT MAX(position) AS top FROM index_entries WHERE user_id = ? AND notebook_id = ?").get(userId, notebookId) as { top: number | null };
    const id = crypto.randomUUID();
    db.prepare("INSERT INTO index_entries (id, user_id, notebook_id, topic, pages, position, source) VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, userId, notebookId, line.topic, line.pages, Number(top.top ?? 0) + 1, source);
    return toEntry(db.prepare(`${select} AND id = ?`).get(userId, id) as Row);
  }

  function update(userId: string, id: string, patch: Partial<IndexLine>): IndexEntry | undefined {
    const row = db.prepare(`${select} AND id = ?`).get(userId, id) as Row | undefined;
    if (!row) return undefined;
    db.prepare("UPDATE index_entries SET topic = ?, pages = ? WHERE user_id = ? AND id = ?").run(patch.topic ?? row.topic, patch.pages ?? row.pages, userId, id);
    return toEntry(db.prepare(`${select} AND id = ?`).get(userId, id) as Row);
  }

  function remove(userId: string, id: string): boolean {
    const row = db.prepare(`${select} AND id = ?`).get(userId, id) as Row | undefined;
    if (!row) return false;
    inTransaction(db, () => {
      db.prepare("DELETE FROM index_entries WHERE user_id = ? AND id = ?").run(userId, id);
      db.prepare("UPDATE index_entries SET position = position - 1 WHERE user_id = ? AND notebook_id = ? AND position > ?").run(userId, row.notebook_id, row.position);
    });
    return true;
  }

  function merge(userId: string, notebookId: string, lines: readonly IndexLine[]): IndexEntry[] {
    return inTransaction(db, () => {
      for (const line of lines) {
        const match = list(userId, notebookId).find((entry) => keyOf(entry.topic) === keyOf(line.topic));
        if (match) update(userId, match.id, { pages: line.pages });
        else add(userId, notebookId, line, "scan");
      }
      return list(userId, notebookId);
    });
  }

  return { list, add, update, remove, merge };
}
