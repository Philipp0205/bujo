import { HttpError, sendJson } from "../app-kit/http.ts";
import { addDays } from "../log/date-token.ts";
import { numberLookup } from "../log/page-index.ts";
import { createEntryStore } from "../log/store.ts";
import { isValidDate } from "../log/validation.ts";
import { isRead, requireSession, type RouteContext } from "./context.ts";

/** Most results a search answers. A page of results is enough for a phone, and the text can be made narrower. */
const SEARCH_LIMIT = 50;

/** Longest search text that is read. A longer one is cut, never an error. */
const QUERY_MAX = 100;

/**
 * The read-only routes of the Open and Journal tabs. Browser sessions only. (Closing an open item by hand is PATCH /api/entries/:id with type dropped, see public/js/open/actions.js.)
 *   GET /api/open?today=<day>  { entries }: every open task of the daily log dated up to that day, of any age (the inbox's tasks included, told apart by onPaper false), oldest day first. A missing or bad day is a 400.
 *   GET /api/search?q=<text>   { results }: entries and free notes whose title or note body holds the text, ignoring case (umlauts too), newest day first, at most 50. Each is an entry as the entry routes answer it (date, horizon, page, collectionId, type, title, body) plus number: the notebook page number it is written on, or null (a free note, or a page with no number yet). A blank text finds nothing.
 */
export function handleJournalRoutes(ctx: RouteContext): boolean {
  if (ctx.pathname !== "/api/open" && ctx.pathname !== "/api/search") return false;
  const userId = requireSession(ctx.who).user.id;
  if (!isRead(ctx.method)) throw new HttpError(405, "method not allowed (use GET)");
  const store = createEntryStore(ctx.accounts.db);
  if (ctx.pathname === "/api/open") {
    const today = ctx.url.searchParams.get("today");
    if (!isValidDate(today)) throw new HttpError(400, "today must be a date like 2026-11-20");
    sendJson(ctx.res, 200, { entries: store.listOpenBefore(userId, addDays(today, 1)) });
    return true;
  }
  const text = (ctx.url.searchParams.get("q") ?? "").slice(0, QUERY_MAX);
  const numberOf = numberLookup(ctx.accounts.db, userId);
  sendJson(ctx.res, 200, { results: store.search(userId, text, SEARCH_LIMIT).map((entry) => ({ ...entry, number: numberOf(entry) })) });
  return true;
}
