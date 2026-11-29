import { HttpError, readJson, sendJson } from "../app-kit/http.ts";
import { checkCollectionName, checkPaperPage, createCollectionStore } from "../log/collections.ts";
import { createNotebookStore } from "../log/notebooks.ts";
import { collectionPhotoIds, deletePhotoFiles } from "../log/page-photos.ts";
import { isRead, requireSession, type RouteContext } from "./context.ts";
import type { Collection } from "../log/types.ts";

/**
 * /api/collections, the named pages of the log. Browser sessions only. Local to bujo: nothing here reaches Nextcloud.
 *   GET  /api/collections   every collection with its entry count and paperPage (the notebook page, or null): { collections }, index order:
 *                           those with a paperPage first by number, then the rest in the order they were made
 *   POST /api/collections   { name, paperPage?, notebookId? } a new collection (201), in notebookId (404 unknown) or else the active notebook. A name the user already has answers that collection with 200 (paperPage ignored then)
 * The entries of a page are GET /api/entries?collection=<id>. An entry joins one with collectionId on POST or PATCH /api/entries.
 *   PATCH  /api/collections/:id   { name? , paperPage?, notebookId? } at least one: { collection }. notebookId moves the collection (its extra pages and its page photos) to that notebook, local only; 404 unknown notebook. paperPage is null or a whole number 1..9999 (null clears it).
 *                                 400 bad value or empty body, 404 unknown, 409 another page has that name (ignoring case)
 *   DELETE /api/collections/:id   removes the page with its entries, page photos (rows and JPEG files) and index listing. Nothing goes back to the daily log: { ok: true }. 404 unknown
 * A collection has pages: pages [{ page, number }], page 1 first (its number is paperPage), then the added ones.
 *   POST  /api/collections/:id/pages           { paperPage? } adds a physical page with its notebook number (or none): 201 { collection, page }. A collection that is still
 *                                              blank takes the number on its page 1 instead (page: 1). 400 bad number, 404 unknown
 *   PATCH /api/collections/:id/pages/:page     { paperPage } sets or (null) clears the number of that page: { collection }. 400 bad number, 404 unknown collection or page
 */
export async function handleCollectionRoutes(ctx: RouteContext, photoDir?: string): Promise<boolean> {
  const pages = /^\/api\/collections\/([^/]+)\/pages(?:\/(\d+))?$/.exec(ctx.pathname);
  if (pages) return handlePages(ctx, decodeURIComponent(pages[1]!), pages[2] === undefined ? undefined : Number(pages[2]));
  const one = /^\/api\/collections\/([^/]+)$/.exec(ctx.pathname);
  if (one) return handleOne(ctx, decodeURIComponent(one[1]!), photoDir);
  if (ctx.pathname !== "/api/collections") return false;
  const userId = requireSession(ctx.who).user.id;
  const store = createCollectionStore(ctx.accounts.db);
  if (isRead(ctx.method)) {
    sendJson(ctx.res, 200, { collections: store.list(userId) });
    return true;
  }
  if (ctx.method !== "POST") throw new HttpError(405, "method not allowed (use GET or POST)");
  const body = await readJson(ctx.req);
  const name = checkCollectionName(body.name);
  if (!name.ok) throw new HttpError(400, name.error);
  const page = "paperPage" in body ? checkPaperPage(body.paperPage) : { ok: true as const, value: null };
  if (!page.ok) throw new HttpError(400, page.error);
  const notebookId = optionalNotebook(ctx, userId, body);
  const before = store.list(userId).length;
  let collection = store.create(userId, name.value, ctx.accounts.now(), notebookId);
  const made = store.list(userId).length > before;
  if (made && page.value !== null) collection = store.setPaperPage(userId, collection.id, page.value)!;
  sendJson(ctx.res, made ? 201 : 200, { collection });
  return true;
}

/** POST adds a page to a collection, PATCH on a page sets its number. Local only. */
async function handlePages(ctx: RouteContext, id: string, page: number | undefined): Promise<boolean> {
  const userId = requireSession(ctx.who).user.id;
  const store = createCollectionStore(ctx.accounts.db);
  const adding = page === undefined;
  if (ctx.method !== (adding ? "POST" : "PATCH")) throw new HttpError(405, `method not allowed (use ${adding ? "POST" : "PATCH"})`);
  const body = await readJson(ctx.req);
  const number = adding && !("paperPage" in body) ? { ok: true as const, value: null } : checkPaperPage(body.paperPage);
  if (!number.ok) throw new HttpError(400, number.error);
  if (adding) {
    const added = store.addPage(userId, id, number.value);
    if (!added) throw new HttpError(404, "unknown collection");
    sendJson(ctx.res, 201, added);
    return true;
  }
  const collection = store.setPageNumber(userId, id, page, number.value);
  if (!collection) throw new HttpError(404, "unknown collection or page");
  sendJson(ctx.res, 200, { collection });
  return true;
}

/** PATCH renames and/or sets the page number of one collection, DELETE removes it with its entries and photos. Local only: no sync target is touched. */
async function handleOne(ctx: RouteContext, id: string, photoDir: string | undefined): Promise<boolean> {
  const userId = requireSession(ctx.who).user.id;
  const store = createCollectionStore(ctx.accounts.db);
  if (ctx.method === "DELETE") {
    const photoIds = collectionPhotoIds(ctx.accounts.db, userId, id);
    if (!store.remove(userId, id)) throw new HttpError(404, "unknown collection");
    if (photoDir) deletePhotoFiles(photoDir, photoIds);
    sendJson(ctx.res, 200, { ok: true });
    return true;
  }
  if (ctx.method !== "PATCH") throw new HttpError(405, "method not allowed (use PATCH or DELETE)");
  const body = await readJson(ctx.req);
  const hasName = "name" in body;
  const hasPage = "paperPage" in body;
  const hasNotebook = "notebookId" in body;
  if (!hasName && !hasPage && !hasNotebook) throw new HttpError(400, "send name, paperPage, notebookId or more");
  const name = hasName ? checkCollectionName(body.name) : undefined;
  if (name && !name.ok) throw new HttpError(400, name.error);
  const page = hasPage ? checkPaperPage(body.paperPage) : undefined;
  if (page && !page.ok) throw new HttpError(400, page.error);
  const notebookId = optionalNotebook(ctx, userId, body);
  let result: Collection | "taken" | undefined = store.get(userId, id);
  if (name?.ok) result = store.rename(userId, id, name.value);
  if (!result) throw new HttpError(404, "unknown collection");
  if (result === "taken") throw new HttpError(409, "another collection already has that name");
  if (notebookId !== undefined) result = store.setNotebook(userId, id, notebookId)!;
  if (page?.ok) result = store.setPaperPage(userId, id, page.value)!;
  sendJson(ctx.res, 200, { collection: result });
  return true;
}

/** The notebookId of a body, checked: a text naming one of the user's notebooks (400 otherwise, 404 when unknown). Undefined when the body has none. */
function optionalNotebook(ctx: RouteContext, userId: string, body: Record<string, unknown>): string | undefined {
  if (!("notebookId" in body)) return undefined;
  const id = body.notebookId;
  if (typeof id !== "string" || id === "") throw new HttpError(400, "notebookId must be a notebook id");
  if (!createNotebookStore(ctx.accounts.db).get(userId, id)) throw new HttpError(404, "unknown notebook");
  return id;
}
