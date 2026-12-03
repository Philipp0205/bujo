import { HttpError, readJson, sendJson } from "../app-kit/http.ts";
import { listIndex } from "../log/page-index.ts";
import { asPageNumber, createPaperPageStore, type PaperKind } from "../log/paper-pages.ts";
import { isValidDate } from "../log/validation.ts";
import { isRead, requireSession, type RouteContext } from "./context.ts";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** The place a number is for: a day (its first physical page), or a month log or future log (its month). A bad kind or ref is a 400. */
function placeOf(body: Record<string, unknown>): { kind: PaperKind; ref: string } {
  const { kind, ref } = body;
  if (kind !== "day" && kind !== "month" && kind !== "future") throw new HttpError(400, "kind must be day, month or future");
  const fits = kind === "day" ? isValidDate(ref) : typeof ref === "string" && MONTH.test(ref);
  if (!fits) throw new HttpError(400, kind === "day" ? "ref must be a date (YYYY-MM-DD)" : "ref must be a month (YYYY-MM)");
  return { kind, ref: ref as string };
}

/** PUT { kind, ref, number }: keeps the notebook page number of a place (the first physical page), after validating it. */
async function savePage(ctx: RouteContext, userId: string): Promise<void> {
  const body = await readJson(ctx.req);
  const place = placeOf(body);
  const number = asPageNumber(body.number);
  if (number === null) throw new HttpError(400, "number must be a whole number from 1 to 9999");
  createPaperPageStore(ctx.accounts.db).save(userId, place.kind, place.ref, 1, number, ctx.accounts.now());
  sendJson(ctx.res, 200, { page: { ...place, page: 1, number } });
}

/**
 * /api/index, the notebook index. Browser sessions only.
 *   GET /api/index   { pages }: every known paper page of the user (of every notebook, not only the active one: GET /api/notebooks/:id
 *                    has one notebook's), ascending by number (ties: day, month, future, collection, then ref, then page).
 *                    Each: { number, kind: "day" | "month" | "future" | "collection", ref, page, label? }. ref is a date (day), a month
 *                    YYYY-MM (month, and a future log's first month) or a collection id. page is the physical page of a day, else 1.
 *                    label is only set for a collection (its name). Gaps in the numbers are normal.
 *   PUT /api/index/page   { kind: "day" | "month" | "future", ref, number }: keeps the notebook page number of the first physical page of a
 *                    day (ref a date) or of a month or future log (ref YYYY-MM), in the active notebook. The same place again replaces
 *                    the number. number is a whole number from 1 to 9999. A bad kind, ref or number is a 400. Answers { page }. Local only.
 */
export async function handlePageIndex(ctx: RouteContext): Promise<boolean> {
  if (ctx.pathname !== "/api/index" && ctx.pathname !== "/api/index/page") return false;
  const userId = requireSession(ctx.who).user.id;
  if (ctx.pathname === "/api/index/page") {
    if (ctx.method !== "PUT") throw new HttpError(405, "method not allowed (use PUT)");
    await savePage(ctx, userId);
    return true;
  }
  if (!isRead(ctx.method)) throw new HttpError(405, "method not allowed (use GET)");
  sendJson(ctx.res, 200, { pages: listIndex(ctx.accounts.db, userId) });
  return true;
}
