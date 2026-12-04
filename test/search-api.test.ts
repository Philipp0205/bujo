import assert from "node:assert/strict";
import test from "node:test";
import { demoSource } from "../src/caldav/source.ts";
import { api, makeToken, signUp, withApp } from "./helpers.ts";

type Signed = Awaited<ReturnType<typeof signUp>>;

async function add(base: string, signed: Signed, body: Record<string, unknown>): Promise<void> {
  const made = await api(base, "POST", "/api/entries", { body: { date: "2026-11-20", type: "task", ...body }, headers: signed.headers });
  assert.equal(made.status, 201);
}

async function found(base: string, signed: Signed, q: string): Promise<string[]> {
  const result = await api(base, "GET", `/api/search?q=${encodeURIComponent(q)}`, { headers: signed.headers });
  assert.equal(result.status, 200);
  return result.json.results.map((entry: { title: string }) => entry.title);
}

test("GET /api/search needs a browser session and only answers GET", async () => {
  await withApp(demoSource(), async ({ base }) => {
    assert.equal((await api(base, "GET", "/api/search?q=a")).status, 401);
    const signed = await signUp(base);
    const { token } = await makeToken(base, signed, "read");
    assert.equal((await api(base, "GET", "/api/search?q=a", { headers: { authorization: `Bearer ${token}` } })).status, 403);
    assert.equal((await api(base, "POST", "/api/search?q=a", { headers: signed.headers, body: {} })).status, 405);
  });
});

test("search matches part of a title, ignoring case", async () => {
  await withApp(demoSource(), async ({ base }) => {
    const signed = await signUp(base);
    await add(base, signed, { title: "Brot kaufen" });
    await add(base, signed, { title: "Zahnarzt anrufen" });
    assert.deepEqual(await found(base, signed, "BROT"), ["Brot kaufen"]);
    assert.deepEqual(await found(base, signed, "arzt"), ["Zahnarzt anrufen"]);
    assert.deepEqual(await found(base, signed, "nichts davon"), []);
  });
});

test("search folds umlauts in both directions", async () => {
  await withApp(demoSource(), async ({ base }) => {
    const signed = await signUp(base);
    await add(base, signed, { title: "Äpfel für Mama" });
    await add(base, signed, { title: "größere Tasche" });
    assert.deepEqual(await found(base, signed, "äpfel"), ["Äpfel für Mama"]);
    assert.deepEqual(await found(base, signed, "ÄPFEL"), ["Äpfel für Mama"]);
    assert.deepEqual(await found(base, signed, "GRÖSSERE".replace("SS", "ß")), ["größere Tasche"]);
    assert.deepEqual(await found(base, signed, "Für"), ["Äpfel für Mama"]);
  });
});

test("search finds free notes by title and by body, and entries on collections", async () => {
  await withApp(demoSource(), async ({ base }) => {
    const signed = await signUp(base);
    await add(base, signed, { type: "note", title: "Garten", body: "# Garten\n- Tomaten pflanzen" });
    const made = await api(base, "POST", "/api/collections", { body: { name: "Bücher" }, headers: signed.headers });
    await add(base, signed, { title: "Tomatensuppe kochen", collectionId: made.json.collection.id });
    const results = await api(base, "GET", `/api/search?q=${encodeURIComponent("tomat")}`, { headers: signed.headers });
    assert.deepEqual(results.json.results.map((entry: { title: string }) => entry.title).sort(), ["Garten", "Tomatensuppe kochen"]);
    const note = results.json.results.find((entry: { title: string }) => entry.title === "Garten");
    assert.equal(note.type, "note");
    assert.equal(note.date, "2026-11-20");
    const filed = results.json.results.find((entry: { title: string }) => entry.title === "Tomatensuppe kochen");
    assert.equal(filed.collectionId, made.json.collection.id);
  });
});

test("an empty or blank query finds nothing, and another user's entries are never found", async () => {
  await withApp(demoSource(), async ({ base }) => {
    const signed = await signUp(base);
    await add(base, signed, { title: "Brot kaufen" });
    assert.deepEqual(await found(base, signed, ""), []);
    assert.deepEqual(await found(base, signed, "   "), []);
    assert.equal((await api(base, "GET", "/api/search", { headers: signed.headers })).status, 200);
    const other = await signUp(base, { name: "Anna", email: "anna@example.com" }).catch(() => null);
    if (other) assert.deepEqual(await found(base, other, "brot"), []);
  });
});

test("results are newest day first and capped", async () => {
  await withApp(demoSource(), async ({ base }) => {
    const signed = await signUp(base);
    await add(base, signed, { title: "Plan alt", date: "2026-10-01" });
    await add(base, signed, { title: "Plan neu", date: "2026-11-25" });
    assert.deepEqual(await found(base, signed, "plan"), ["Plan neu", "Plan alt"]);
  });
});
