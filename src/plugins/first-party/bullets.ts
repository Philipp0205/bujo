import type { ServerPlugin, SymbolType, SyncKindItem } from "../registry.ts";

/** The bullet of each OCR symbol as an entry type. A line with no bullet is read as a note. */
const SYMBOLS: SymbolType[] = [
  { symbol: "•", type: "task" },
  { symbol: "^", type: "task" },
  { symbol: "–", type: "note" },
  { symbol: "○", type: "event" },
  { symbol: "x", type: "done" },
  { symbol: ">", type: "migrated" },
  { symbol: "<", type: "scheduled" },
  { symbol: "~", type: "dropped" },
  { symbol: "none", type: "note" },
];

/** The task family is written as a VTODO. A note has no item: it stays local. */
const TODO_TYPES: SyncKindItem[] = (["task", "done", "migrated", "scheduled", "dropped"] as const).map((type) => ({ type, kind: "todo" }));

/**
 * Core plugin bujo.bullets (server side): the scan symbols and the todo sync kinds. It owns the todo kinds, not the daily log, because
 * which types are tasks is part of what a bullet means; the event kind belongs to bujo.calendar.
 */
export const bullets: ServerPlugin = {
  id: "bujo.bullets",
  name: "Bullets",
  core: true,
  contributes: { symbols: SYMBOLS, syncKinds: TODO_TYPES },
};
