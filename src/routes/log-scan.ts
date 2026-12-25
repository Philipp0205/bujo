import { HttpError, readJson, sendJson } from "../app-kit/http.ts";
import { isoDate } from "../app-kit/time.ts";
import { createEntryStore } from "../log/store.ts";
import { indexLinesOf } from "../log/index-lines.ts";
import { applyLogDraft } from "../log/scan/apply.ts";
import { checkAnswer } from "../log/scan/check.ts";
import { buildLogDraft, startReview } from "../log/scan/draft.ts";
import { suggestNote } from "../log/scan/note.ts";
import { matchNote } from "../log/scan/note-match.ts";
import { parseReview } from "../log/scan/request.ts";
import { isPageKind, VIEW_HINTS, type ViewHint } from "../log/scan/types.ts";
import { isValidDate } from "../log/validation.ts";
import { readPhoto } from "../scan/photo.ts";
import { TIME_ZONE } from "../scan/draft.ts";
import { DRAFT_TTL_MS } from "../scan/store.ts";
import { requireSession, type RouteContext } from "./context.ts";
import { draftOf, readerOf, REVIEW_BODY_MAX, syncResults, type LogScanDeps } from "./log-scan-shared.ts";
import { checkMigration, applyMigration } from "./log-scan-migrate.ts";

export type { LogScanDeps };

function methodNotAllowed(allow: string): never {
  throw new HttpError(405, `method not allowed (use ${allow})`);
}

/** The day to use when the page names none: ?date= (the day open in the log), else today in Berlin. */
function fallbackDay(ctx: RouteContext, now: number): string {
  const asked = ctx.url.searchParams.get("date");
  if (asked === null) return isoDate(now, TIME_ZONE);
  if (!isValidDate(asked)) throw new HttpError(400, "date must be a date like 2026-11-20");
  return asked;
}

/** The log view open when scanning: ?view=daily|future|month, or none. A weak hint for the page kind. */
function viewHint(ctx: RouteContext): ViewHint | null {
  const asked = ctx.url.searchParams.get("view");
  if (asked === null) return null;
  if (!(VIEW_HINTS as readonly string[]).includes(asked)) throw new HttpError(400, `view must be one of ${VIEW_HINTS.join(", ")}`);
  return asked as ViewHint;
}

/** POST /api/log/scan: reads the photo once, keeps a draft in memory and answers the log review plus the note reading of the same text. Writes nothing. */
async function scanPhoto(ctx: RouteContext, deps: LogScanDeps): Promise<void> {
  const session = requireSession(ctx.who);
  const hint = viewHint(ctx);
  const { image, contentType } = await readPhoto(ctx.req);
  const now = deps.now();
  const fallbackDate = fallbackDay(ctx, now);
  const ocr = await deps.ocr(image, contentType);
  const pinned = ctx.url.searchParams.get("pinned") === "1";
  const picked = ctx.url.searchParams.get("picked") === "1";
  const draft = buildLogDraft({ ocr, fallbackDate, pinned, picked, now, ttlMs: DRAFT_TTL_MS, hint });
  deps.drafts.add(draft);
  const note = suggestNote(ocr.lines, fallbackDate);
  const match = matchNote(note, createEntryStore(ctx.accounts.db).listNotes(session.user.id));
  const index = indexLinesOf(ocr.lines);
  sendJson(ctx.res, 201, { draft: startReview(draft, readerOf(ctx, session.user.id)), note, match, index: index ? { lines: index } : null });
}

/** POST /api/log/scan/note: reads the photo, runs OCR and answers a suggested title, day and markdown. Keeps nothing, writes nothing. */
async function scanNote(ctx: RouteContext, deps: LogScanDeps): Promise<void> {
  const session = requireSession(ctx.who);
  const { image, contentType } = await readPhoto(ctx.req);
  const fallbackDate = fallbackDay(ctx, deps.now());
  const ocr = await deps.ocr(image, contentType);
  const note = suggestNote(ocr.lines, fallbackDate);
  const match = matchNote(note, createEntryStore(ctx.accounts.db).listNotes(session.user.id));
  sendJson(ctx.res, 200, { note, match });
}

/** POST /api/log/scan/:id/kind: reads the page again as the kind the person picked and answers a fresh review. Edits made before are not carried over. */
async function switchKind(ctx: RouteContext, deps: LogScanDeps, id: string): Promise<void> {
  const session = requireSession(ctx.who);
  const draft = draftOf(deps, id);
  if (draft.applied) throw new HttpError(409, "This scan was already applied.");
  const body = await readJson(ctx.req, { max: REVIEW_BODY_MAX });
  const extra = Object.keys(body).find((key) => key !== "kind");
  if (extra) throw new HttpError(400, `unknown field: ${extra.slice(0, 40)}`);
  if (!isPageKind(body.kind)) throw new HttpError(400, "kind must be daily, future, calendar or month-task");
  sendJson(ctx.res, 200, { draft: startReview(draft, readerOf(ctx, session.user.id), body.kind) });
}

/** POST /api/log/scan/:id/check: tells the review which lines are new, edited or unchanged in their slots, with before and after for edits. */
async function checkSlots(ctx: RouteContext, deps: LogScanDeps, id: string): Promise<void> {
  const session = requireSession(ctx.who);
  const draft = draftOf(deps, id);
  const review = parseReview(await readJson(ctx.req, { max: REVIEW_BODY_MAX }), draft);
  sendJson(ctx.res, 200, checkAnswer(readerOf(ctx, session.user.id), review, draft.fallbackDate));
}

/** POST /api/log/scan/:id/apply: adds the kept new lines and updates the kept edited ones. Once per draft. Never deletes. */
async function applyReview(ctx: RouteContext, deps: LogScanDeps, id: string): Promise<void> {
  const session = requireSession(ctx.who);
  const draft = draftOf(deps, id);
  const review = parseReview(await readJson(ctx.req, { max: REVIEW_BODY_MAX }), draft);
  const store = createEntryStore(ctx.accounts.db);
  const results = applyLogDraft(ctx.accounts.db, store, readerOf(ctx, session.user.id), session.user.id, draft, review, ctx.accounts.now());
  sendJson(ctx.res, 200, { kind: review.kind, date: review.date, month: review.month, page: review.page, results: syncResults(ctx, session.user.id, results) });
}

/**
 * /api/log/scan, the log-page scan. Browser sessions only: a scan reads the photo and writes entries.
 *   POST /api/log/scan?date=&view=&pinned=  raw image body. OCR, then a draft kept in memory (never the photo). Writes nothing. The page kind
 *                                   (daily, future, calendar or month-task) is found from the OCR lines, the LLM's word and the view
 *                                   (daily, future or month) the person had open. A daily page with no date header continues the latest
 *                                   day within 3 days before `date` that has paper entries (the review answers `continues`), unless
 *                                   pinned=1 says the day was named on purpose (a rescan of that day). picked=1 says the person chose `date`
 *                                   on the scan screen: it then beats a date read from the page header (the review answers picked).
 *                                 The answer is { draft, note, match, index }: draft.guess ({ type: log|note, source }) says whether the page looks like a
 *                                 log or a free note, and note and match are what POST /api/log/scan/note answers, read from the same OCR text.
 *                                 index is { lines: [{ topic, pages }] } when the page's first line is Index or Inhalt (an index page: its lines
 *                                 are index entries, added through POST /api/index/entries/scan), else null.
 *   POST /api/log/scan/note?date=   raw image body. OCR, then a suggested title, day and markdown for a free note, and `match`: the
 *                                   person's saved note this page most likely is (id, title, date, body), or null. Keeps and writes
 *                                   nothing: the note is saved by the review through POST /api/entries (or PATCHed when updating).
 *   POST /api/log/scan/:id/kind     { kind }. Reads the page again as that kind and answers a fresh review. Writes nothing.
 *   POST /api/log/scan/:id/check    the review's kind, day or month, page and lines. Answers new, edited (with before and after) or unchanged
 *                                   per line, each against its own slot and the entries of that physical page (and those not on paper).
 *                                   Also answers the pages the day has paper for. Writes nothing.
 *                                   A new task or done line on a day page may carry `movedFrom: { id, date }` (status stays "new"): it is
 *                                   that one open task of an earlier day (14 days back) written again. Apply then moves that entry to the
 *                                   page's day (id and sync link kept, a > trace left on the old day) and answers outcome "updated".
 *                                   A line sent with unmatched: true never carries one.
 *   POST /api/log/scan/:id/apply    the same body. Adds the kept new lines and updates the kept edited ones (outcome "created" or
 *                                   "updated") and files them on the page, in the order of the paper. A page left out is page 1.
 *                                   Skipped lines may be sent so unchanged ones are recorded. Once per draft.
 *                                   An entry no line names is never touched, and nothing is deleted.
 *   POST /api/log/scan/migrate/check   { source, destinations, pairs? }: the migrate mode (see routes/log-scan-migrate.ts). Read only.
 *   POST /api/log/scan/migrate/apply   the same body. Destination pages first, then yesterday's page, in one transaction.
 * The review answers paperNumber (the notebook page number the OCR read, or null). check and apply take an optional paperNumber (a whole
 * number 1..9999 or null; left out or null leaves what the page has, anything else is a 400). Apply keeps it for the day's physical page,
 * the month log or the future log (its first month), replacing an earlier number. It is listed by GET /api/index.
 */
export async function handleLogScan(ctx: RouteContext, deps: LogScanDeps): Promise<boolean> {
  const { pathname, method } = ctx;
  if (pathname !== "/api/log/scan" && !pathname.startsWith("/api/log/scan/")) return false;
  if (method !== "POST") methodNotAllowed("POST");
  if (pathname === "/api/log/scan") {
    await scanPhoto(ctx, deps);
    return true;
  }
  if (pathname === "/api/log/scan/note") {
    await scanNote(ctx, deps);
    return true;
  }
  if (pathname === "/api/log/scan/migrate/check") {
    await checkMigration(ctx, deps);
    return true;
  }
  if (pathname === "/api/log/scan/migrate/apply") {
    await applyMigration(ctx, deps);
    return true;
  }
  const match = /^\/api\/log\/scan\/([^/]+)\/(check|apply|kind)$/.exec(pathname);
  if (!match) throw new HttpError(404, "not found");
  const id = decodeURIComponent(match[1]);
  if (match[2] === "check") await checkSlots(ctx, deps, id);
  else if (match[2] === "kind") await switchKind(ctx, deps, id);
  else await applyReview(ctx, deps, id);
  return true;
}
