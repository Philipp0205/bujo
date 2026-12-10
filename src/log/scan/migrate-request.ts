import { HttpError } from "../../app-kit/http.ts";
import { checkCollectionName } from "../collections.ts";
import type { LogDraft } from "./draft.ts";
import type { Pick } from "./migrate.ts";
import { parseReview, type SentReview } from "./request.ts";

/** The most pages one migration holds: yesterday's and the pages its tasks went to (the same limit as a batch of photos). */
export const MIGRATE_MAX_PAGES = 10;

const BODY_KEYS = ["source", "destinations", "pairs"];
const PAGE_KEYS = ["draftId", "kind", "date", "month", "page", "paperNumber", "items"];

/**
 * One page of a migration: its draft, its review as the person left it, and the collection it files on: an existing one (`collectionId`),
 * or a name that does not exist yet (`newCollection`, made by the apply step). Both null for a log page.
 */
export type MigratePage = { draft: LogDraft; review: SentReview } & Filed;

/** Where a destination files: an existing collection, a name still to be made, or neither (a log page). */
type Filed = { collectionId: string | null; newCollection: string | null };

/** True for a page that files on a collection, existing or still to be made. */
export const isCollectionPage = (page: MigratePage): boolean => page.collectionId !== null || page.newCollection !== null;

/** A checked migration request: yesterday's page, the pages its tasks went to, and the person's picks. */
export type MigrateRequest = { source: MigratePage; destinations: MigratePage[]; picks: Record<string, Pick> };

/** What the parser needs from the outside: the draft of an id (404 when gone), whether a collection of the person exists, and the id of the one a name has (ignoring case, read only). */
export type MigrateLookup = { draft(id: string): LogDraft; collection(id: string): boolean; collectionNamed(name: string): string | null };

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
function reviewBody(raw: Record<string, unknown>, role: "source" | "destination", onCollection: boolean): Record<string, unknown> {
  const rest = Object.fromEntries(Object.entries(raw).filter(([key]) => !["draftId", "collectionId", "newCollection"].includes(key)));
  if (role === "source") return { ...rest, kind: "daily" };
  return onCollection ? { items: rest.items, kind: "future", page: rest.page } : rest;
}

/** The collection a destination files on: one of the person's collections by id, or a checked name (the existing collection of that name, else still to be made). Both is a 400. */
function collectionOf(raw: Record<string, unknown>, at: string, lookup: MigrateLookup): Filed {
  const hasId = raw.collectionId !== undefined && raw.collectionId !== null;
  const hasName = raw.newCollection !== undefined && raw.newCollection !== null;
  if (hasId && hasName) bad(`${at}: send collectionId or newCollection, not both`);
  if (hasName) return namedCollection(raw.newCollection, at, lookup);
  if (!hasId) return { collectionId: null, newCollection: null };
  if (typeof raw.collectionId !== "string" || !lookup.collection(raw.collectionId)) bad(`${at}.collectionId: unknown collection`);
  return { collectionId: raw.collectionId, newCollection: null };
}

/** A new collection name, checked like the name of POST /api/collections, resolved to the person's collection of that name when there is one. */
function namedCollection(value: unknown, at: string, lookup: MigrateLookup): Filed {
  const checked = checkCollectionName(value);
  if (!checked.ok) bad(`${at}.newCollection: ${checked.error}`);
  const existing = lookup.collectionNamed(checked.value);
  return existing ? { collectionId: existing, newCollection: null } : { collectionId: null, newCollection: checked.value };
}

/** One page: known keys only, a draft that exists, and its review. */
function parsePage(raw: unknown, at: string, role: "source" | "destination", lookup: MigrateLookup): MigratePage {
  if (!isObject(raw)) bad(`${at} must be an object`);
  const allowed = role === "destination" ? [...PAGE_KEYS, "collectionId", "newCollection"] : PAGE_KEYS;
  const unknown = Object.keys(raw).find((key) => !allowed.includes(key));
  if (unknown) bad(`${at}: unknown field ${unknown.slice(0, 40)}`);
  if (typeof raw.draftId !== "string" || raw.draftId === "") bad(`${at}.draftId must be a scan id`);
  if (role === "source" && raw.kind !== undefined && raw.kind !== "daily") bad(`${at}.kind must be daily`);
  const draft = lookup.draft(raw.draftId);
  const filed = role === "destination" ? collectionOf(raw, at, lookup) : { collectionId: null, newCollection: null };
  const onCollection = filed.collectionId !== null || filed.newCollection !== null;
  return { draft, review: reviewOf(reviewBody(raw, role, onCollection), draft, at), ...filed };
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
 * a month on each line) or a collection (`collectionId`, or `newCollection` with a name to make; its lines only offer themselves). `pairs` maps a source line id to "keep" or { draftId, lineId }.
 * 400 for a bad shape (the message names the field), 404 for an unknown draft. Used by both the check and the apply step.
 */
export function parseMigrate(body: Record<string, unknown>, lookup: MigrateLookup): MigrateRequest {
  for (const key of Object.keys(body)) if (!BODY_KEYS.includes(key)) bad(`unknown field: ${key.slice(0, 40)}`);
  const { source, destinations } = parsePages(body, lookup);
  return { source, destinations, picks: parsePicks(body.pairs, source, destinations) };
}
