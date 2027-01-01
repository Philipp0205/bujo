import { HttpError, SECURITY_HEADERS } from "../app-kit/http.ts";
import { buildExport } from "../export/build.ts";
import { parsePlans } from "../export/plans.ts";
import { todayOf } from "../log/notebook-first.ts";
import { isRead, requireSession, type RouteContext } from "./context.ts";

/**
 * GET /api/export. Browser sessions only. Answers bujo-export-YYYY-MM-DD.zip (the day in Europe/Berlin): the account's data as
 * bujo-export.json plus its photos, for the Obsidian import. Read only. An optional ?plans=<JSON list> carries the migration plans
 * kept on the phone, which the server never stores.
 */
export async function handleExport(ctx: RouteContext, photoDir: string | undefined): Promise<boolean> {
  if (ctx.pathname !== "/api/export") return false;
  const userId = requireSession(ctx.who).user.id;
  if (!isRead(ctx.method)) throw new HttpError(405, "method not allowed (use GET)");
  const now = ctx.accounts.now();
  const plans = parsePlans(ctx.url.searchParams.get("plans"));
  const zip = buildExport(ctx.accounts.db, userId, { now, photoDir, plans });
  ctx.res.writeHead(200, {
    ...SECURITY_HEADERS,
    "content-type": "application/zip",
    "content-disposition": `attachment; filename="bujo-export-${todayOf(now)}.zip"`,
    "content-length": zip.length,
    "cache-control": "no-store",
  });
  ctx.res.end(ctx.method === "HEAD" ? undefined : zip);
  return true;
}
