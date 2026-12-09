import { HttpError } from "../app-kit/http.ts";
import { createEntryStore } from "../log/store.ts";
import { createTraceStore } from "../log/trace.ts";
import type { ApplyOutcome } from "../log/scan/apply.ts";
import type { LogDraft } from "../log/scan/draft.ts";
import { storeReader } from "../log/scan/reader.ts";
import type { OcrClient } from "../scan/ocr-client.ts";
import type { DraftStore } from "../scan/store.ts";
import type { RouteContext } from "./context.ts";

/** The most bytes of a review body (a page of lines, or a whole migration). */
export const REVIEW_BODY_MAX = 256 * 1024;

export type LogScanDeps = { ocr: OcrClient; drafts: DraftStore<LogDraft>; now: () => number };

/** The draft of a request, or a 404 when it expired or never existed. */
export function draftOf(deps: LogScanDeps, id: string): LogDraft {
  const draft = deps.drafts.get(id);
  if (!draft) throw new HttpError(404, "This scan is gone. Drafts are kept for 24 hours.");
  return draft;
}

/** The slot reader of a request: entries and traces of the signed-in user, read once per slot. */
export function readerOf(ctx: RouteContext, userId: string) {
  return storeReader(createEntryStore(ctx.accounts.db), createTraceStore(ctx.accounts.db), userId);
}

/** The outcomes of an apply as the API answers them: queued for sync when sync is on, and without the internal unflag mark. */
export function syncResults(ctx: RouteContext, userId: string, results: readonly ApplyOutcome[]) {
  return results.map(({ unflag, ...result }) => (ctx.sync ? { ...result, entry: ctx.sync.enqueue(userId, result.entry, { unflag }) } : result));
}
