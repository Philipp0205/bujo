import http from "node:http";
import type { AddressInfo } from "node:net";
import { stubMailer } from "../src/app-kit/mailer.ts";
import { createApp, type AppOptions } from "../src/app.ts";
import { openDb, type Db } from "../src/db.ts";

export type TestApp = {
  base: string;
  db: Db;
  mailer: ReturnType<typeof stubMailer>;
  close(): Promise<void>;
};

/** A limiter that never says no, so a test is not slowed by the real 10-per-10-minutes cap. */
export const looseLimiter = { hit: () => true };

/** The clock every test app starts with (20 Nov 2026, noon UTC), so the suite does not change with the calendar. A test can pass its own `now`. */
export const PINNED_APP_NOW = Date.UTC(2026, 10, 20, 12);

/** A clock per app that starts at PINNED_APP_NOW and moves one ms per read, so edits made in a row still get later timestamps. */
function pinnedClock(): () => number {
  let tick = PINNED_APP_NOW;
  return () => tick++;
}

/**
 * The app on a random 127.0.0.1 port with an in-memory database and the kit's stubMailer.
 * No real mail is sent and no real Nextcloud is reached. Pass `db` when something else (the sync service)
 * must share the database.
 */
export async function startApp(options: Partial<AppOptions> = {}): Promise<TestApp> {
  const db = options.db ?? openDb(":memory:");
  const mailer = stubMailer();
  const origin = options.origin ?? "http://localhost";
  const server = http.createServer(
    createApp({ mailer, limiter: looseLimiter, origin, now: pinnedClock(), ...options, db }),
  );
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  return {
    base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    db,
    mailer,
    async close() {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
    },
  };
}

export async function withApp(
  fn: (app: TestApp) => Promise<void>,
  options: Partial<AppOptions> = {},
): Promise<void> {
  const app = await startApp(options);
  try {
    await fn(app);
  } finally {
    await app.close();
  }
}

/** The name=value part of the session cookie in a response, or undefined. */
export function sessionCookieOf(response: Response): string | undefined {
  const header = response.headers.getSetCookie().find((value) => value.startsWith("bujo_session="));
  if (!header) return undefined;
  const pair = header.split(";")[0];
  return pair === "bujo_session=" ? undefined : pair;
}

export type Signed = { cookie: string; recoveryCode: string; headers: { cookie: string } };

/** Creates the one account over HTTP and returns the session cookie and the recovery code. */
export async function signUp(base: string, body: { name?: string; email?: string } = {}): Promise<Signed> {
  const response = await fetch(`${base}/api/auth/signup`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: body.name ?? "Philipp", email: body.email ?? "philipp@example.com" }),
  });
  if (response.status !== 201) throw new Error(`signup answered ${response.status}`);
  const cookie = sessionCookieOf(response);
  if (!cookie) throw new Error("signup set no session cookie");
  const json = (await response.json()) as { recoveryCode: string };
  return { cookie, recoveryCode: json.recoveryCode, headers: { cookie } };
}

/** JSON request helper. Pass headers (a cookie) to sign it. */
export async function api(
  base: string,
  method: string,
  path: string,
  options: { body?: unknown; headers?: Record<string, string> } = {},
): Promise<{ status: number; json: any; response: Response }> {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { ...(options.body === undefined ? {} : { "content-type": "application/json" }), ...options.headers },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    redirect: "manual",
  });
  const text = await response.text();
  let json: unknown = undefined;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    json = undefined;
  }
  return { status: response.status, json, response };
}
