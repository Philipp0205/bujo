import assert from "node:assert/strict";
import test from "node:test";
import { demoSource } from "../src/caldav/source.ts";
import { api, signUp, withApp } from "./helpers.ts";

const put = (base: string, headers: Record<string, string>, body: unknown) => api(base, "PUT", "/api/index/page", { body, headers });

test("PUT /api/index/page saves a number for a day, a month and a future log, and the index lists them", async () => {
  await withApp(demoSource(), async (app) => {
    const signed = await signUp(app.base);
    assert.equal((await put(app.base, signed.headers, { kind: "day", ref: "2026-12-03", number: 12 })).status, 200);
    assert.equal((await put(app.base, signed.headers, { kind: "month", ref: "2026-12", number: 5 })).status, 200);
    assert.equal((await put(app.base, signed.headers, { kind: "future", ref: "2027-01", number: 6 })).status, 200);
    const pages = (await api(app.base, "GET", "/api/index", { headers: signed.headers })).json.pages;
    assert.deepEqual(pages, [
      { number: 5, kind: "month", ref: "2026-12", page: 1 },
      { number: 6, kind: "future", ref: "2027-01", page: 1 },
      { number: 12, kind: "day", ref: "2026-12-03", page: 1 },
    ]);
  });
});

test("PUT /api/index/page replaces the number of the same key", async () => {
  await withApp(demoSource(), async (app) => {
    const signed = await signUp(app.base);
    await put(app.base, signed.headers, { kind: "day", ref: "2026-12-03", number: 12 });
    await put(app.base, signed.headers, { kind: "day", ref: "2026-12-03", number: 14 });
    const pages = (await api(app.base, "GET", "/api/index", { headers: signed.headers })).json.pages;
    assert.deepEqual(pages, [{ number: 14, kind: "day", ref: "2026-12-03", page: 1 }]);
  });
});

test("PUT /api/index/page refuses a bad number, kind, ref or body with 400", async () => {
  await withApp(demoSource(), async (app) => {
    const signed = await signUp(app.base);
    const bad: unknown[] = [
      { kind: "day", ref: "2026-12-03", number: 0 },
      { kind: "day", ref: "2026-12-03", number: 10000 },
      { kind: "day", ref: "2026-12-03", number: 1.5 },
      { kind: "day", ref: "2026-12-03", number: "12" },
      { kind: "day", ref: "2026-12-03" },
      { kind: "collection", ref: "2026-12-03", number: 3 },
      { kind: "week", ref: "2026-12-03", number: 3 },
      { kind: "day", ref: "2026-12", number: 3 },
      { kind: "day", ref: "2026-02-31", number: 3 },
      { kind: "month", ref: "2026-12-03", number: 3 },
      { kind: "future", ref: "2026-13", number: 3 },
      { kind: "day", ref: 5, number: 3 },
    ];
    for (const body of bad) assert.equal((await put(app.base, signed.headers, body)).status, 400, JSON.stringify(body));
    assert.deepEqual((await api(app.base, "GET", "/api/index", { headers: signed.headers })).json.pages, []);
  });
});

test("PUT /api/index/page needs a session and only accepts PUT", async () => {
  await withApp(demoSource(), async (app) => {
    const signed = await signUp(app.base);
    assert.equal((await put(app.base, {}, { kind: "day", ref: "2026-12-03", number: 1 })).status, 401);
    assert.equal((await api(app.base, "POST", "/api/index/page", { body: { kind: "day", ref: "2026-12-03", number: 1 }, headers: signed.headers })).status, 405);
  });
});

test("PUT /api/index/page saves for the signed-in user only", async () => {
  await withApp(demoSource(), async (app) => {
    const signed = await signUp(app.base);
    await put(app.base, signed.headers, { kind: "day", ref: "2026-12-03", number: 12 });
    const userId = (app.db.prepare("SELECT id FROM users").get() as { id: string }).id;
    app.db.exec("DROP TRIGGER users_single_user");
    app.db.prepare("INSERT INTO users (id, name, recovery_hash, created_at) VALUES ('other', 'Other', 'x', 0)").run();
    app.db.prepare("INSERT INTO paper_pages (user_id, kind, ref, page, number) VALUES ('other', 'day', '2026-12-03', 1, 99)").run();
    const rows = app.db.prepare("SELECT user_id, number FROM paper_pages ORDER BY number").all() as Array<{ user_id: string; number: number }>;
    assert.deepEqual(rows.map((row) => ({ ...row })), [{ user_id: userId, number: 12 }, { user_id: "other", number: 99 }]);
    assert.deepEqual((await api(app.base, "GET", "/api/index", { headers: signed.headers })).json.pages, [{ number: 12, kind: "day", ref: "2026-12-03", page: 1 }]);
  });
});
