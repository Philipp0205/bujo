import { HttpError, readJson, sendJson } from "../app-kit/http.ts";
import { checkLines, checkPages, checkTopic, createIndexEntryStore } from "../log/index-entries.ts";
import { createNotebookStore } from "../log/notebooks.ts";
import { isRead, requireSession, type RouteContext } from "./context.ts";

/**
 * /api/index/entries, the handwritten index of a notebook (the lines of the paper index: topic and page numbers as written). Browser sessions
 * only. Local to bujo: nothing here reaches Nextcloud. An entry is { id, notebookId, topic, pages, position, source } with source "scan" or "typed".
 * topic is one line (at most 80 characters), pages "" or numbers like "12", "14-15", "20, 23" (tidied: "12,13" is kept as "12, 13").
 *   GET    /api/index/entries?notebookId=   { notebook: { id, name }, entries } in the order written, of notebookId (404 unknown) or the active notebook
 *   POST   /api/index/entries               { topic, pages?, notebookId? } adds a line at the end (201): { entry }. 400 bad value
 *   PATCH  /api/index/entries/:id           { topic?, pages? } at least one: { entry }. 400 bad value or empty body, 404 unknown
 *   DELETE /api/index/entries/:id           removes the line: { ok: true }. 404 unknown
 *   POST   /api/index/entries/scan          { lines: [{ topic, pages }], notebookId? } the lines of a reviewed index page scan: a topic that is there
 *                                           already (ignoring case) takes the new pages, any other is added at the end: { entries }, the whole index
 */
export async function handleIndexEntries(ctx: RouteContext): Promise<boolean> {
  const one = /^\/api\/index\/entries\/([^/]+)$/.exec(ctx.pathname);
  if (one && one[1] !== "scan") return handleOne(ctx, decodeURIComponent(one[1]!));
  if (ctx.pathname !== "/api/index/entries" && ctx.pathname !== "/api/index/entries/scan") return false;
  const userId = requireSession(ctx.who).user.id;
  if (ctx.pathname === "/api/index/entries/scan") return scan(ctx, userId);
  if (isRead(ctx.method)) return list(ctx, userId);
  if (ctx.method !== "POST") throw new HttpError(405, "method not allowed (use GET or POST)");
  const body = await readJson(ctx.req);
  const line = lineOf(body, true);
  const notebook = notebookOf(ctx, userId, body.notebookId);
  sendJson(ctx.res, 201, { entry: createIndexEntryStore(ctx.accounts.db).add(userId, notebook.id, { topic: line.topic!, pages: line.pages ?? "" }, "typed") });
  return true;
}

/** The notebook named by id (404 when it is not the user's, 400 when not text), else the active one. */
function notebookOf(ctx: RouteContext, userId: string, id: unknown): { id: string; name: string } {
  const store = createNotebookStore(ctx.accounts.db);
  if (id === undefined || id === null) return store.active(userId, ctx.accounts.now());
  if (typeof id !== "string" || id === "") throw new HttpError(400, "notebookId must be a notebook id");
  const found = store.get(userId, id);
  if (!found) throw new HttpError(404, "unknown notebook");
  return found;
}

/** GET: the entries of one notebook. */
function list(ctx: RouteContext, userId: string): boolean {
  const notebook = notebookOf(ctx, userId, ctx.url.searchParams.get("notebookId"));
  sendJson(ctx.res, 200, { notebook: { id: notebook.id, name: notebook.name }, entries: createIndexEntryStore(ctx.accounts.db).list(userId, notebook.id) });
  return true;
}

/** The checked topic and pages of a body. A topic is required when `needTopic`; a body with neither is a 400. */
function lineOf(body: Record<string, unknown>, needTopic: boolean): { topic?: string; pages?: string } {
  const out: { topic?: string; pages?: string } = {};
  if (needTopic || "topic" in body) {
    const topic = checkTopic(body.topic);
    if (!topic.ok) throw new HttpError(400, topic.error);
    out.topic = topic.value;
  }
  if ("pages" in body) {
    const pages = checkPages(body.pages);
    if (!pages.ok) throw new HttpError(400, pages.error);
    out.pages = pages.value;
  }
  if (out.topic === undefined && out.pages === undefined) throw new HttpError(400, "send topic, pages or both");
  return out;
}

/** POST scan: merges the reviewed lines into the index. */
async function scan(ctx: RouteContext, userId: string): Promise<boolean> {
  if (ctx.method !== "POST") throw new HttpError(405, "method not allowed (use POST)");
  const body = await readJson(ctx.req);
  const lines = checkLines(body.lines);
  if (!lines.ok) throw new HttpError(400, lines.error);
  const notebook = notebookOf(ctx, userId, body.notebookId);
  sendJson(ctx.res, 200, { entries: createIndexEntryStore(ctx.accounts.db).merge(userId, notebook.id, lines.value) });
  return true;
}

/** PATCH edits one line, DELETE removes it. */
async function handleOne(ctx: RouteContext, id: string): Promise<boolean> {
  const userId = requireSession(ctx.who).user.id;
  const store = createIndexEntryStore(ctx.accounts.db);
  if (ctx.method === "DELETE") {
    if (!store.remove(userId, id)) throw new HttpError(404, "unknown index entry");
    sendJson(ctx.res, 200, { ok: true });
    return true;
  }
  if (ctx.method !== "PATCH") throw new HttpError(405, "method not allowed (use PATCH or DELETE)");
  const entry = store.update(userId, id, lineOf(await readJson(ctx.req), false));
  if (!entry) throw new HttpError(404, "unknown index entry");
  sendJson(ctx.res, 200, { entry });
  return true;
}
