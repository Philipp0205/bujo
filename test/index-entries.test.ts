import assert from "node:assert/strict";
import test from "node:test";
import { indexLinesOf, isIndexTitle, parseIndexLine } from "../src/log/index-lines.ts";
import { createIndexEntryStore } from "../src/log/index-entries.ts";
import { createOcrClient } from "../src/scan/ocr-client.ts";
import { line, startFakeOcr } from "./fake-ocr.ts";
import { api, signUp, withApp, type Signed } from "./helpers.ts";

// Fixture OCR lines only: never a real page photo.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("an index line splits into the topic and the trailing page numbers", () => {
  assert.deepEqual(parseIndexLine("Future log 2-5"), { topic: "Future log", pages: "2-5" });
  assert.deepEqual(parseIndexLine("Goals 12"), { topic: "Goals", pages: "12" });
  assert.deepEqual(parseIndexLine("December 6, 7"), { topic: "December", pages: "6, 7" });
  assert.deepEqual(parseIndexLine("Books ..... 20,23"), { topic: "Books", pages: "20, 23" });
  assert.deepEqual(parseIndexLine("Trip \u2013 14\u201315"), { topic: "Trip", pages: "14-15" });
});

test("an index line with no trailing number keeps the whole text as the topic", () => {
  assert.deepEqual(parseIndexLine("Gift ideas"), { topic: "Gift ideas", pages: "" });
  assert.deepEqual(parseIndexLine("  Gift   ideas  "), { topic: "Gift ideas", pages: "" });
  assert.deepEqual(parseIndexLine("2026 plans"), { topic: "2026 plans", pages: "" });
});

test("a page that starts with Index or Inhalt is an index page", () => {
  assert.equal(isIndexTitle("Index"), true);
  assert.equal(isIndexTitle("# inhalt:"), true);
  assert.equal(isIndexTitle("Indexing ideas"), false);
  assert.equal(isIndexTitle(""), false);
});

test("the lines of an index page are the entries under its title", () => {
  const lines = [line("none", "Index"), line("none", "Future log 2-5"), line("•", "Goals 12"), line("none", ""), line("none", "Books")];
  assert.deepEqual(indexLinesOf(lines), [
    { topic: "Future log", pages: "2-5" },
    { topic: "Goals", pages: "12" },
    { topic: "Books", pages: "" },
  ]);
  assert.equal(indexLinesOf([line("none", "Groceries"), line("•", "Milk")]), null);
});

test("the store keeps entries in the order written, per notebook, and a merge updates matching topics", async () => {
  await withApp(async ({ base, db }) => {
    const signed = await signUp(base);
    const user = (db.prepare("SELECT id FROM users").get() as { id: string }).id;
    const notebook = (await api(base, "GET", "/api/notebooks", { headers: signed.headers })).json.notebooks[0].id as string;
    const store = createIndexEntryStore(db);
    store.add(user, notebook, { topic: "Goals", pages: "12" }, "typed");
    store.add(user, notebook, { topic: "Books", pages: "" }, "typed");
    const merged = store.merge(user, notebook, [{ topic: " goals ", pages: "12, 13" }, { topic: "Trip", pages: "20" }]);
    assert.deepEqual(merged.map((entry) => [entry.topic, entry.pages, entry.source]), [["Goals", "12, 13", "typed"], ["Books", "", "typed"], ["Trip", "20", "scan"]]);
    assert.deepEqual(store.list(user, notebook).map((entry) => entry.position), [1, 2, 3]);
  });
});

const entries = (base: string, signed: Signed) => api(base, "GET", "/api/index/entries", { headers: signed.headers });

test("the index entry routes need a session and answer the active notebook", async () => {
  await withApp(async ({ base }) => {
    assert.equal((await api(base, "GET", "/api/index/entries")).status, 401);
    const signed = await signUp(base);
    const first = await entries(base, signed);
    assert.equal(first.status, 200);
    assert.deepEqual(first.json.entries, []);
    assert.equal(typeof first.json.notebook.id, "string");
    assert.equal((await api(base, "GET", "/api/index/entries?notebookId=nope", { headers: signed.headers })).status, 404);
  });
});

test("add, edit and delete one index entry, with validated input", async () => {
  await withApp(async ({ base }) => {
    const signed = await signUp(base);
    const headers = signed.headers;
    const made = await api(base, "POST", "/api/index/entries", { headers, body: { topic: "  Goals ", pages: "12,13" } });
    assert.equal(made.status, 201);
    assert.equal(made.json.entry.topic, "Goals");
    assert.equal(made.json.entry.pages, "12, 13");
    assert.equal(made.json.entry.source, "typed");
    await api(base, "POST", "/api/index/entries", { headers, body: { topic: "Books" } });
    assert.deepEqual((await entries(base, signed)).json.entries.map((entry: { topic: string }) => entry.topic), ["Goals", "Books"]);
    for (const body of [{ topic: "" }, { topic: 4 }, { topic: "x".repeat(200) }, { topic: "A", pages: "abc" }, { topic: "A", pages: 5 }, { topic: "A", pages: "1".repeat(50) }]) {
      assert.equal((await api(base, "POST", "/api/index/entries", { headers, body })).status, 400, JSON.stringify(body));
    }
    const id = made.json.entry.id as string;
    const edited = await api(base, "PATCH", `/api/index/entries/${id}`, { headers, body: { topic: "Big goals", pages: "14-15" } });
    assert.equal(edited.status, 200);
    assert.equal(edited.json.entry.topic, "Big goals");
    assert.equal(edited.json.entry.pages, "14-15");
    assert.equal((await api(base, "PATCH", `/api/index/entries/${id}`, { headers, body: {} })).status, 400);
    assert.equal((await api(base, "PATCH", "/api/index/entries/nope", { headers, body: { topic: "A" } })).status, 404);
    assert.equal((await api(base, "DELETE", `/api/index/entries/${id}`, { headers })).status, 200);
    assert.equal((await api(base, "DELETE", `/api/index/entries/${id}`, { headers })).status, 404);
    assert.deepEqual((await entries(base, signed)).json.entries.map((entry: { topic: string }) => entry.topic), ["Books"]);
  });
});

test("POST /api/index/entries/scan adds the reviewed lines and a rescan updates instead of duplicating", async () => {
  await withApp(async ({ base }) => {
    const signed = await signUp(base);
    const headers = signed.headers;
    const first = await api(base, "POST", "/api/index/entries/scan", { headers, body: { lines: [{ topic: "Goals", pages: "12" }, { topic: "Books", pages: "20" }] } });
    assert.equal(first.status, 200);
    assert.equal(first.json.entries.length, 2);
    const again = await api(base, "POST", "/api/index/entries/scan", { headers, body: { lines: [{ topic: "goals", pages: "12-13" }, { topic: "Trip", pages: "30" }] } });
    assert.deepEqual(again.json.entries.map((entry: { topic: string; pages: string }) => [entry.topic, entry.pages]), [["Goals", "12-13"], ["Books", "20"], ["Trip", "30"]]);
    assert.equal((await api(base, "POST", "/api/index/entries/scan", { headers, body: { lines: "no" } })).status, 400);
    assert.equal((await api(base, "POST", "/api/index/entries/scan", { headers, body: { lines: [{ topic: "", pages: "1" }] } })).status, 400);
  });
});

test("a scanned page titled Index answers its lines as index entries and writes nothing", async () => {
  const ocr = await startFakeOcr([line("none", "Index"), line("none", "Future log 2-5"), line("none", "Goals 12")]);
  try {
    await withApp(async ({ base, db }) => {
      const signed = await signUp(base);
      const response = await fetch(`${base}/api/log/scan?date=2026-11-20`, { method: "POST", headers: { "content-type": "image/png", ...signed.headers }, body: new Uint8Array(PNG) });
      const body = await response.json();
      assert.equal(response.status, 201);
      assert.deepEqual(body.index, { lines: [{ topic: "Future log", pages: "2-5" }, { topic: "Goals", pages: "12" }] });
      assert.equal((db.prepare("SELECT COUNT(*) AS n FROM index_entries").get() as { n: number }).n, 0);
      ocr.setLines([line("none", "20.11.2026"), line("•", "Milk")]);
      const plain = await (await fetch(`${base}/api/log/scan?date=2026-11-20`, { method: "POST", headers: { "content-type": "image/png", ...signed.headers }, body: new Uint8Array(PNG) })).json();
      assert.equal(plain.index, null);
    }, { ocr: createOcrClient(ocr.url, { timeoutMs: 1500 }) });
  } finally {
    await ocr.close();
  }
});
