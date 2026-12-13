import type http from "node:http";
import { HttpError } from "../app-kit/http.ts";
import type { Accounts, Authentication, Principal } from "../accounts/accounts.ts";
import type { SyncService } from "../sync/service.ts";
import type { WhatsNewCatalog } from "../whats-new/catalog.ts";

export type RouteContext = {
  req: http.IncomingMessage;
  res: http.ServerResponse;
  url: URL;
  pathname: string;
  method: string;
  accounts: Accounts;
  /** Pushes entries to Nextcloud. Null when CalDAV is not set up: entries then stay local. */
  sync: SyncService | null;
  /** The what's-new catalog: the kit's id rule and the newest entry id. */
  whatsNew: WhatsNewCatalog;
  who: Authentication;
};

/** True for GET and HEAD, the methods that never change anything. */
export function isRead(method: string): boolean {
  return method === "GET" || method === "HEAD";
}

/** A logged-in browser session. No cookie or a stale one is 401. */
export function requireSession(who: Authentication): Principal {
  if (who.kind === "session") return who;
  throw new HttpError(401, "sign in first");
}

/** A string field, trimmed. Anything else is a 400 that names the field. */
export function textField(body: Record<string, unknown>, key: string, max: number): string {
  const value = body[key];
  if (typeof value !== "string") throw new HttpError(400, `${key} is required`);
  const trimmed = value.trim();
  if (trimmed === "") throw new HttpError(400, `${key} is required`);
  if (trimmed.length > max) throw new HttpError(400, `${key} is too long (at most ${max} characters)`);
  // A name or label is one line of plain text.
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) throw new HttpError(400, `${key} must be one line of plain text`);
  return trimmed;
}
