import { HttpError, sendJson } from "../app-kit/http.ts";
import { buildIndexHome } from "../log/index-home.ts";
import { listIndex } from "../log/page-index.ts";
import { isValidDate } from "../log/validation.ts";
import { isRead, requireSession, type RouteContext } from "./context.ts";

/**
 * /api/index, the notebook index. Browser sessions only.
 *   GET /api/index   { pages }: every known paper page of the user (of every notebook, not only the active one: GET /api/notebooks/:id
 *                    has one notebook's), ascending by number (ties: day, month, future, collection, then ref, then page).
 *                    Each: { number, kind: "day" | "month" | "future" | "collection", ref, page, label? }. ref is a date (day), a month
 *                    YYYY-MM (month, and a future log's first month) or a collection id. page is the physical page of a day, else 1.
 *                    label is only set for a collection (its name). Gaps in the numbers are normal.
 *   GET /api/index/home?today=<day>   the index page of the active notebook in one read: { notebook: { id, name }, future, months, days, collections }.
 *                    future is one row, the others are lists, each row { kind, ref, label?, numbers, open?, photo }. numbers are the notebook pages
 *                    the row covers (empty when not on paper yet), open is a day's open task count, photo the id of the newest kept page photo
 *                    (GET /api/page-photos/:id) or null. Days: those with a number or an open task, and today. Months: those with a number, and this
 *                    month. Collections: numbered ones first. A missing or bad day is a 400.
 */
export function handlePageIndex(ctx: RouteContext): boolean {
  if (ctx.pathname !== "/api/index" && ctx.pathname !== "/api/index/home") return false;
  const userId = requireSession(ctx.who).user.id;
  if (!isRead(ctx.method)) throw new HttpError(405, "method not allowed (use GET)");
  if (ctx.pathname === "/api/index") {
    sendJson(ctx.res, 200, { pages: listIndex(ctx.accounts.db, userId) });
    return true;
  }
  const today = ctx.url.searchParams.get("today");
  if (!isValidDate(today)) throw new HttpError(400, "today must be a date like 2026-11-20");
  sendJson(ctx.res, 200, buildIndexHome(ctx.accounts.db, userId, ctx.accounts.now(), today));
  return true;
}
