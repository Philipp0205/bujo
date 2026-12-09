import { AMBIGUOUS_GAP, matchKey, suggestionScore } from "../../scan/match.ts";
import type { ScanEntry } from "../types.ts";
import { resolveSlots, type Placed, type SlotReader } from "./plan.ts";
import { claimedIds, MAX_SHOWN, openPool, rankPool } from "./suggest.ts";
import type { Line, PageKind, Slot } from "./types.ts";

/** Where a destination page files its lines: a page kind with its day or month, or a collection. */
export type Place = { kind: PageKind | "collection"; date: string | null; month: string | null; collectionId: string | null };

/** The page of yesterday: its draft, its day and its lines as the review holds them. */
export type MigrateSource = { draftId: string; date: string; lines: readonly Line[] };

/** A page the open tasks went to: its draft, its place and its lines with the slot each files in. */
export type MigrateDestination = { draftId: string; place: Place; placed: readonly Placed[] };

/** A destination line named by its draft and its line id. */
type Ref = { draftId: string; lineId: string };

/** The person's choice for a > line: a destination line, or "keep" (leave the task open). */
export type Pick = Ref | "keep";

/** A destination line a task may be paired with, and the place it files in. */
export type Spot = { draftId: string; lineId: string; title: string; place: Place };

export type MigrationStatus = "matched" | "ambiguous" | "unmatched" | "kept";

/** What the review is told about one > line of yesterday. */
export type MigrationRow = {
  sourceLineId: string;
  entry: { id: string; title: string; date: string; migrations: number } | null;
  status: MigrationStatus;
  destination: Spot | null;
  candidates: Array<Spot & { score: number }>;
};

/** The pairing of every > line, and every destination line a task could still be paired with. */
export type Migration = { rows: MigrationRow[]; spots: Spot[] };

/** A > line with the open task it stands for (null when the app has none). */
type Source = { line: Line; entry: ScanEntry | null };

/** Line types that are tasks: only these can be the new line of a moved task. */
const TASKS: ReadonlySet<string> = new Set(["task", "done"]);

const keyOf = (ref: Ref): string => `${ref.draftId}|${ref.lineId}`;

/** The place of one line: a future line files in the month it names, a day page in its day. */
function placeOfLine(place: Place, slot: Slot | null): Place {
  if (place.kind === "collection" || !slot) return place;
  const dated = slot.horizon === "day" || slot.horizon === "month-calendar";
  return { ...place, date: dated ? slot.date : null, month: dated ? null : slot.date.slice(0, 7) };
}

/** Every new task or done line of the destination pages that has a place: the lines a moved task may be paired with. A line that is already an entry is not one. */
function spotsOf(destinations: readonly MigrateDestination[], reader: SlotReader): Spot[] {
  return destinations.flatMap((dest) => {
    const resolved = resolveSlots(dest.placed, reader);
    return dest.placed
      .filter(({ line, slot }) => TASKS.has(line.type) && matchKey(line.title) !== "" && (!!slot || dest.place.kind === "collection") && resolved.get(line.id)?.status === "new")
      .map(({ line, slot }) => ({ draftId: dest.draftId, lineId: line.id, title: line.title, place: placeOfLine(dest.place, slot) }));
  });
}

/** The open tasks the > lines stand for: the entry of the line's own day first, else a clear best of the open tasks of any age. */
function sourcesOf(source: MigrateSource, reader: SlotReader): Source[] {
  const slot: Slot = { horizon: "day", date: source.date };
  const resolved = resolveSlots(source.lines.map((line) => ({ line, slot })), reader);
  const lines = source.lines.filter((line) => line.type === "migrated" && matchKey(line.title) !== "");
  const own = lines.map((line) => resolved.get(line.id)?.target ?? null).map((target) => (target && target.type === "task" ? target : null));
  const claimed = claimedIds(resolved);
  own.forEach((entry) => entry && claimed.add(entry.id));
  return lines.map((line, at) => {
    const entry = own[at] ?? olderTask(line, slot, reader, claimed);
    if (entry) claimed.add(entry.id);
    return { line, entry };
  });
}

/** The one open task of any age a > line clearly names, or null. Two about equally close mean none. */
function olderTask(line: Line, slot: Slot, reader: SlotReader, claimed: ReadonlySet<string>): ScanEntry | null {
  const pool = openPool(slot, reader, claimed);
  const [best, second] = rankPool(matchKey(line.title), pool);
  if (!best || best.score === 0) return null;
  if (second && second.score > 0 && best.score - second.score < AMBIGUOUS_GAP) return null;
  return pool.find((entry) => entry.id === best.entryId) ?? null;
}

/** How well a destination line fits a > line: the better of its own text and the title of its task, so an edited title steers the pairing. */
function scoreOf(source: Source, spot: Spot): number {
  const key = matchKey(spot.title);
  const own = suggestionScore(matchKey(source.line.title), key);
  return source.entry ? Math.max(own, suggestionScore(matchKey(source.entry.title), key)) : own;
}

type Triple = { at: number; spot: Spot; score: number };

/** Pairs the sources that have no pick with the lines nobody took, best score first, each line once. Returns source index to spot. */
function greedy(sources: readonly Source[], spots: readonly Spot[], taken: Set<string>, skip: ReadonlySet<number>): Map<number, Spot> {
  const triples: Triple[] = [];
  sources.forEach((source, at) => {
    if (skip.has(at)) return;
    spots.filter((spot) => !taken.has(keyOf(spot))).forEach((spot) => triples.push({ at, spot, score: scoreOf(source, spot) }));
  });
  const ranked = triples.filter((triple) => triple.score > 0).sort((a, b) => b.score - a.score);
  const paired = new Map<number, Spot>();
  for (const { at, spot } of ranked) {
    if (paired.has(at) || taken.has(keyOf(spot))) continue;
    paired.set(at, spot);
    taken.add(keyOf(spot));
  }
  return paired;
}

/** The lines the people's picks name, as source index to spot. A pick of a line that is not on offer is ignored. */
function picked(sources: readonly Source[], spots: readonly Spot[], picks: Readonly<Record<string, Pick>>): Map<number, Spot | "keep"> {
  const out = new Map<number, Spot | "keep">();
  sources.forEach((source, at) => {
    const pick = picks[source.line.id];
    if (pick === "keep") out.set(at, "keep");
    else if (pick) {
      const spot = spots.find((candidate) => candidate.draftId === pick.draftId && candidate.lineId === pick.lineId);
      if (spot) out.set(at, spot);
    }
  });
  return out;
}

/** The row of a source with its destination and a ranked short list of lines it could be. `held` are the lines other rows hold. */
function rowOf(source: Source, spots: readonly Spot[], status: MigrationStatus, destination: Spot | null, held: ReadonlySet<string>): MigrationRow {
  const own = destination ? keyOf(destination) : "";
  const candidates = spots
    .filter((spot) => keyOf(spot) === own || !held.has(keyOf(spot)))
    .map((spot) => ({ ...spot, score: scoreOf(source, spot) }))
    .filter((spot) => spot.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_SHOWN);
  const entry = source.entry ? { id: source.entry.id, title: source.entry.title, date: source.entry.date, migrations: source.entry.migrations ?? 0 } : null;
  return { sourceLineId: source.line.id, entry, status, destination, candidates };
}

/** True when another line fits about as well as the paired one: the person has to say which. */
function isAmbiguous(source: Source, spot: Spot, spots: readonly Spot[], held: ReadonlySet<string>): boolean {
  const own = scoreOf(source, spot);
  return spots.some((other) => keyOf(other) !== keyOf(spot) && !held.has(keyOf(other)) && scoreOf(source, other) > 0 && own - scoreOf(source, other) < AMBIGUOUS_GAP);
}

/**
 * Pairs each > line of yesterday's page with a line on the destination pages through the forgiving matcher. A pick of the person wins and
 * claims its line first, then the rest pair best score first, each line once. Two near ties are ambiguous (no destination), nothing close
 * is unmatched, "keep" leaves the task open. Pure: it reads, it never writes.
 */
export function pairMigration(source: MigrateSource, destinations: readonly MigrateDestination[], picks: Readonly<Record<string, Pick>>, reader: SlotReader): Migration {
  const sources = sourcesOf(source, reader);
  const spots = spotsOf(destinations, reader);
  const chosen = picked(sources, spots, picks);
  const taken = new Set([...chosen.values()].flatMap((value) => (value === "keep" ? [] : [keyOf(value)])));
  const auto = greedy(sources, spots, taken, new Set(chosen.keys()));
  const held = (at: number): Set<string> => new Set([...chosen, ...auto].filter(([index]) => index !== at).flatMap(([, value]) => (value === "keep" ? [] : [keyOf(value)])));
  const rows = sources.map((entry, at) => {
    const pick = chosen.get(at);
    if (pick === "keep") return rowOf(entry, spots, "kept", null, held(at));
    if (pick) return rowOf(entry, spots, "matched", pick, held(at));
    const spot = auto.get(at);
    if (!spot) return rowOf(entry, spots, "unmatched", null, held(at));
    return isAmbiguous(entry, spot, spots, held(at)) ? rowOf(entry, spots, "ambiguous", null, held(at)) : rowOf(entry, spots, "matched", spot, held(at));
  });
  return { rows, spots };
}
