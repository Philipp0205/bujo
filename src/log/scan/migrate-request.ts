import { HttpError } from "../../app-kit/http.ts";
import type { LogDraft } from "./draft.ts";
import type { Pick } from "./migrate.ts";
import { parseReview, type SentReview } from "./request.ts";

/** The most pages one migration holds: yesterday's and the pages its tasks went to (the same limit as a batch of photos). */
export const MIGRATE_MAX_PAGES = 10;

const BODY_KEYS = ["source", "destinations", "pairs"];
const PAGE_KEYS = ["draftId", "kind", "date", "month", "page", "paperNumber", "items"];

/** One page of a migration: its draft, its review as the person left it, and the collection it files on (null for a log page). */
export type MigratePage = { draft: LogDraft; review: SentReview; collectionId: string | null };

/** A checked migration request: yesterday's page, the pages its tasks went to, and the person's picks. */
export type MigrateRequest = { source: MigratePage; destinations: MigratePage[]; picks: Record<string, Pick> };

/** What the parser needs from the outside: the draft of an id (404 when gone) and whether a collection of the person exists. */
export type MigrateLookup = { draft(id: string): LogDraft; collection(id: string): boolean };

function bad(message: string): never {
  throw new HttpError(400, message);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/** The review of one page body, with its errors named after the page ("source: items must be an array"). */
function reviewOf(body: Record<string, unknown>, draft: LogDraft, at: string): SentReview {
  try {
    return parseReview(body, draft);
  } catch (error) {
    if (error instanceof HttpError && error.status === 400) bad(`${at}: ${error.message}`);
    throw error;
  }
}

/** The body parseReview reads: yesterday's page is a daily page, a collection page only offers its lines (they file on no day). */
function reviewBody(raw: Record<string, unknown>, role: "source" | "destination", collectionId: string | null): Record<string, unknown> {
  const rest = Object.fromEntries(Object.entries(raw).filter(([key]) => key !== "draftId" && key !== "collectionId"));
  if (role === "source") return { ...rest, kind: "daily" };
  return collectionId ? { items: rest.items, kind: "future", page: rest.page } : rest;
}

/** The collection a destination names: text that is one of the person's collections, or null when it names none. */
function collectionOf(raw: Record<string, unknown>, at: string, lookup: MigrateLookup): string | null {
  if (raw.collectionId === undefined || raw.collectionId === null) return null;
  if (typeof raw.collectionId !== "string" || !lookup.collection(raw.collectionId)) bad(`${at}.collectionId: unknown collection`);
  return raw.collectionId;
}

/** One page: known keys only, a draft that exists, and its review. */
function parsePage(raw: unknown, at: string, role: "source" | "destination", lookup: MigrateLookup): MigratePage {
  if (!isObject(raw)) bad(`${at} must be an object`);
  const allowed = role === "destination" ? [...PAGE_KEYS, "collectionId"] : PAGE_KEYS;
  const unknown = Object.keys(raw).find((key) => !allowed.includes(key));
  if (unknown) bad(`${at}: unknown field ${unknown.slice(0, 40)}`);
  if (typeof raw.draftId !== "string" || raw.draftId === "") bad(`${at}.draftId must be a scan id`);
  if (role === "source" && raw.kind !== undefined && raw.kind !== "daily") bad(`${at}.kind must be daily`);
  const draft = lookup.draft(raw.draftId);
  const collectionId = role === "destination" ? collectionOf(raw, at, lookup) : null;
  return { draft, review: reviewOf(reviewBody(raw, role, collectionId), draft, at), collectionId };
}

/** The pages of a request: exactly one source, at least one destination, no more than the page limit, no draft twice. */
function parsePages(body: Record<string, unknown>, lookup: MigrateLookup): { source: MigratePage; destinations: MigratePage[] } {
  if (Array.isArray(body.source)) bad("source: send exactly one source page");
  if (body.source === undefined) bad("source is required");
  if (!Array.isArray(body.destinations) || body.destinations.length === 0) bad("destinations must list at least one page");
  if (body.destinations.length + 1 > MIGRATE_MAX_PAGES) bad(`destinations: at most ${MIGRATE_MAX_PAGES - 1} pages`);
  const source = parsePage(body.source, "source", "source", lookup);
  const destinations = body.destinations.map((raw, index) => parsePage(raw, `destinations[${index}]`, "destination", lookup));
  const ids = [source, ...destinations].map((page) => page.draft.id);
  if (new Set(ids).size !== ids.length) bad("destinations: a scan can only be one page of a migration");
  return { source, destinations };
}

/** One pick: "keep", or a line of one of the destination pages. */
function parsePick(value: unknown, at: string, destinations: readonly MigratePage[]): Pick {
  if (value === "keep") return "keep";
  if (!isObject(value) || Object.keys(value).some((key) => key !== "draftId" && key !== "lineId")) bad(`${at} must be "keep" or { draftId, lineId }`);
  const page = destinations.find((candidate) => candidate.draft.id === value.draftId);
  if (!page) bad(`${at}.draftId is not a destination page`);
  if (!page.review.items.some((item) => item.id === value.lineId)) bad(`${at}.lineId: unknown item id`);
  return { draftId: page.draft.id, lineId: value.lineId as string };
}

/** The picks: source line id to a choice. The key must be a line of the source. */
function parsePicks(raw: unknown, source: MigratePage, destinations: readonly MigratePage[]): Record<string, Pick> {
  if (raw === undefined) return {};
  if (!isObject(raw)) bad("pairs must be an object");
  const picks: Record<string, Pick> = {};
  for (const [lineId, value] of Object.entries(raw)) {
    if (!source.review.items.some((item) => item.id === lineId)) bad(`pairs.${lineId.slice(0, 20)}: unknown source line`);
    picks[lineId] = parsePick(value, `pairs.${lineId}`, destinations);
  }
  return picks;
}

/**
 * Checks a migrate request { source, destinations, pairs? }. A page is { draftId, date, items, ... } as the per-draft check takes it: the
 * source is yesterday's daily page (date required), a destination is any page kind (daily with its date, month-task with its month, future with
 * a month on each line) or a collection (`collectionId`, its lines only offer themselves). `pairs` maps a source line id to "keep" or { draftId, lineId }.
 * 400 for a bad shape (the message names the field), 404 for an unknown draft. Used by both the check and the apply step.
 */
export function parseMigrate(body: Record<string, unknown>, lookup: MigrateLookup): MigrateRequest {
  for (const key of Object.keys(body)) if (!BODY_KEYS.includes(key)) bad(`unknown field: ${key.slice(0, 40)}`);
  const { source, destinations } = parsePages(body, lookup);
  return { source, destinations, picks: parsePicks(body.pairs, source, destinations) };
}
