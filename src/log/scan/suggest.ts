import { AMBIGUOUS_GAP, matchKey, suggestionScore } from "../../scan/match.ts";
import type { ScanEntry } from "../types.ts";
import { canCarry, movedFromOf, openBefore } from "./carry.ts";
import { classify, NEW } from "./resolve.ts";
import type { Line, Slot, Suggested } from "./types.ts";
import type { Planned, SlotReader } from "./plan.ts";

/** The most open tasks the review offers for one line (the suggestion first). */
export const MAX_SHOWN = 4;

/** True for an open task of the daily log, not filed on a collection: the only thing a line may be confirmed as. */
const isOpenTask = (entry: ScanEntry): boolean => entry.type === "task" && entry.horizon === "day" && entry.collectionId === null;

/** The ids of the entries the lines already took (a match, or a task carried over). */
export function claimedIds(resolved: ReadonlyMap<string, Planned>): Set<string> {
  const ids = new Set<string>();
  for (const resolution of resolved.values()) {
    if (resolution.target) ids.add(resolution.target.id);
    if (resolution.movedFrom) ids.add(resolution.movedFrom.id);
  }
  return ids;
}

/**
 * The open tasks a new line may be, of any age: the unclaimed tasks of its own day, the open tasks of the carry window and the
 * (bounded) open tasks older than it. Each task once.
 */
export function openPool(slot: Slot, reader: SlotReader, claimed: ReadonlySet<string>): ScanEntry[] {
  const pool = new Map<string, ScanEntry>();
  const add = (entry: ScanEntry): void => {
    if (!claimed.has(entry.id) && isOpenTask(entry)) pool.set(entry.id, entry);
  };
  reader.entries(slot).forEach(add);
  openBefore(reader.earlier(slot.date), slot.date).forEach(add);
  reader.older(slot.date).forEach(add);
  return [...pool.values()];
}

/** The open tasks of a pool scored against a line's key, as the review shows them: best first, newest first on a tie. */
export function rankPool(key: string, pool: readonly ScanEntry[]): Suggested[] {
  return pool
    .map((entry) => ({ entryId: entry.id, title: entry.title, date: entry.date, score: suggestionScore(key, matchKey(entry.title)) }))
    .sort((a, b) => b.score - a.score || b.date.localeCompare(a.date) || a.entryId.localeCompare(b.entryId));
}

/** What the review is told about a line that may be an older task: a clear best suggestion or an ambiguity, with a short candidate list. Null when nothing is close. */
function suggestionFor(line: Line, pool: readonly ScanEntry[]): Pick<Planned, "suggestion" | "candidates" | "ambiguous"> | null {
  const ranked = rankPool(matchKey(line.title), pool);
  const [best, second] = ranked;
  if (!best || best.score === 0) return null;
  const ambiguous = !!second && second.score > 0 && best.score - second.score < AMBIGUOUS_GAP;
  const candidates = ranked.slice(0, MAX_SHOWN);
  return ambiguous ? { candidates, ambiguous: true } : { suggestion: best, candidates };
}

/** A line that is a new line today, a task or done, and not un-matched: the lines a suggestion may be about. */
function mayBeOlder(line: Line, resolved: ReadonlyMap<string, Planned>): boolean {
  const resolution = resolved.get(line.id);
  return resolution?.status === "new" && !resolution.traced && !resolution.movedFrom && canCarry(line);
}

/** What a confirmed line becomes: the entry of its own day is matched like any line, an entry of an earlier day moves here. */
function bound(slot: Slot, line: Line, entry: ScanEntry): Planned {
  return entry.date === slot.date ? classify(line, entry) : { ...NEW, movedFrom: movedFromOf(entry) };
}

/**
 * Applies the matches the person confirmed (`bindTo`), each task to one line. An id that is not in the pool (missing, closed, another
 * person's, or already taken) leaves the line new: nothing is bound to it.
 */
function bindConfirmed(slot: Slot, lines: readonly Line[], resolved: Map<string, Planned>, reader: SlotReader): void {
  const claimed = claimedIds(resolved);
  for (const line of lines) {
    if (!line.bindTo || !mayBeOlder(line, resolved)) continue;
    const entry = openPool(slot, reader, claimed).find((item) => item.id === line.bindTo);
    if (!entry) continue;
    claimed.add(entry.id);
    resolved.set(line.id, bound(slot, line, entry));
  }
}

/**
 * A new task line with no strong match may still be an open task, of any age, that was reworded or sits further back than the carry
 * window. The line stays new and carries a suggestion (or an ambiguity) with a short candidate list for the person to confirm.
 * A line the person already confirmed is bound first. Day pages only. Pure.
 */
export function suggestMatches(slot: Slot, lines: readonly Line[], resolved: Map<string, Planned>, reader: SlotReader): void {
  if (slot.horizon !== "day") return;
  bindConfirmed(slot, lines, resolved, reader);
  const pool = openPool(slot, reader, claimedIds(resolved));
  for (const line of lines) {
    if (!mayBeOlder(line, resolved)) continue;
    const found = suggestionFor(line, pool);
    if (found) resolved.set(line.id, { ...NEW, ...found });
  }
}
