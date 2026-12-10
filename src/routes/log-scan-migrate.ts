import { readJson, sendJson } from "../app-kit/http.ts";
import { createCollectionStore } from "../log/collections.ts";
import { createEntryStore } from "../log/store.ts";
import { checkAnswer } from "../log/scan/check.ts";
import { applyMigration as applyMigrationSet, migrationOf, preparedPages } from "../log/scan/migrate-apply.ts";
import { parseMigrate, type MigrateRequest } from "../log/scan/migrate-request.ts";
import { requireSession, type RouteContext } from "./context.ts";
import { draftOf, readerOf, REVIEW_BODY_MAX, syncResults, type LogScanDeps } from "./log-scan-shared.ts";

/** The request body checked, with the drafts and collections of the signed-in person. */
async function requestOf(ctx: RouteContext, deps: LogScanDeps, userId: string): Promise<MigrateRequest> {
  const collections = createCollectionStore(ctx.accounts.db);
  const lookup = {
    draft: (id: string) => draftOf(deps, id),
    collection: (id: string) => !!collections.get(userId, id),
    collectionNamed: (name: string) => collections.list(userId).find((one) => one.name.toLowerCase() === name.toLowerCase())?.id ?? null,
  };
  return parseMigrate(await readJson(ctx.req, { max: REVIEW_BODY_MAX }), lookup);
}

/**
 * POST /api/log/scan/migrate/check { source, destinations, pairs? }: pairs each > line of yesterday's page with a line on the destination pages (forgiving
 * matcher) and answers { migrations, spots, pages }: per > line its task, status (matched, ambiguous, unmatched, kept), destination and candidates; every
 * destination line a task could still be paired with; and the normal check of every page. Writes nothing.
 */
export async function checkMigration(ctx: RouteContext, deps: LogScanDeps): Promise<void> {
  const session = requireSession(ctx.who);
  const set = await requestOf(ctx, deps, session.user.id);
  const reader = readerOf(ctx, session.user.id);
  const migration = migrationOf(set, reader);
  const { source, destinations } = preparedPages(set, migration);
  const pages = [source, ...destinations].map((page) => ({ draftId: page.draft.id, ...checkAnswer(reader, page.review, page.draft.fallbackDate) }));
  sendJson(ctx.res, 200, { migrations: migration.rows, spots: migration.spots, pages });
}

/**
 * POST /api/log/scan/migrate/apply, the same body: moves the paired tasks (id and sync link kept, a > trace left on yesterday), applies every destination
 * page, then yesterday's page last, in one transaction. Answers { migrations, pages: [{ draftId, kind, date, month, page, results }] }, the destinations
 * first. Once per draft (409). Nothing is deleted. A destination with `newCollection` (a name) makes that collection in the same transaction (or reuses the
 * one of that name, ignoring case); a collection page answers its `collection` { id, name }.
 */
export async function applyMigration(ctx: RouteContext, deps: LogScanDeps): Promise<void> {
  const session = requireSession(ctx.who);
  const userId = session.user.id;
  const set = await requestOf(ctx, deps, userId);
  const env = { db: ctx.accounts.db, store: createEntryStore(ctx.accounts.db), readerFor: () => readerOf(ctx, userId), userId, now: ctx.accounts.now() };
  const applied = applyMigrationSet(env, set);
  sendJson(ctx.res, 200, { migrations: applied.migrations, pages: applied.pages.map((page) => ({ ...page, results: syncResults(ctx, userId, page.results) })) });
}
