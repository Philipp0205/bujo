import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { demoSource } from "../src/caldav/source.ts";
import { api, signUp, withApp } from "./helpers.ts";

const DAY = "2026-11-28";
// A tiny made-up JPEG: the server checks the type and the first bytes only. Never a real page photo.
const JPEG = Buffer.from(
  "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=",
  "base64",
);

type Headers = { cookie: string };
type Page = { page: number; number: number | null };

async function made(base: string, headers: Headers, name: string, paperPage?: number): Promise<{ id: string; pages: Page[]; paperPage: number | null }> {
  const body = paperPage === undefined ? { name } : { name, paperPage };
  return (await api(base, "POST", "/api/collections", { headers, body })).json.collection;
}

function upload(base: string, headers: Headers, query: string): Promise<Response> {
  return fetch(`${base}/api/page-photos?${query}`, { method: "POST", headers: { "content-type": "image/jpeg", ...headers }, body: new Uint8Array(JPEG) });
}

test("a collection has pages: a new one has page 1 without a number, a page number fills it, and none of it needs a date", async () => {
  await withApp(demoSource(), async ({ base }) => {
    const { headers } = await signUp(base);
    const plain = await made(base, headers, "misc");
    assert.deepEqual(plain.pages, [{ page: 1, number: null }]);
    assert.equal("date" in plain, false, "a collection has no date");
    const numbered = await made(base, headers, "books", 14);
    assert.deepEqual(numbered.pages, [{ page: 1, number: 14 }]);
    assert.equal(numbered.paperPage, 14);
  });
});

test("adding a page to a blank collection fills its page 1; adding to a used one makes page 2, 3 with their own numbers", async () => {
  await withApp(demoSource(), async ({ base }) => {
    const { headers } = await signUp(base);
    const id = (await made(base, headers, "misc")).id;
    const first = await api(base, "POST", `/api/collections/${id}/pages`, { headers, body: { paperPage: 12 } });
    assert.equal(first.status, 201);
    assert.equal(first.json.page, 1, "the blank page 1 took the number");
    assert.deepEqual(first.json.collection.pages, [{ page: 1, number: 12 }]);

    const second = await api(base, "POST", `/api/collections/${id}/pages`, { headers, body: { paperPage: 15 } });
    assert.equal(second.json.page, 2);
    const third = await api(base, "POST", `/api/collections/${id}/pages`, { headers, body: {} });
    assert.equal(third.json.page, 3);
    assert.deepEqual(third.json.collection.pages, [{ page: 1, number: 12 }, { page: 2, number: 15 }, { page: 3, number: null }]);
    assert.equal(third.json.collection.paperPage, 12, "paperPage stays the number of the first page");

    const listed = (await api(base, "GET", "/api/collections", { headers })).json.collections;
    assert.deepEqual(listed.map((c: { name: string; pages: Page[] }) => [c.name, c.pages.length]), [["misc", 3]]);
  });
});

test("a collection with entries or a photo is not blank: the next page is a new one", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bujo-pages-"));
  try {
    await withApp(demoSource(), async ({ base }) => {
      const { headers } = await signUp(base);
      const filled = await made(base, headers, "with entry");
      await api(base, "POST", "/api/entries", { headers, body: { date: DAY, type: "task", title: "x", collectionId: filled.id } });
      assert.equal((await api(base, "POST", `/api/collections/${filled.id}/pages`, { headers, body: { paperPage: 5 } })).json.page, 2);

      const photographed = await made(base, headers, "with photo");
      assert.equal((await upload(base, headers, `collection=${photographed.id}`)).status, 201);
      assert.equal((await api(base, "POST", `/api/collections/${photographed.id}/pages`, { headers, body: { paperPage: 6 } })).json.page, 2);
    }, { photoDir: dir });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the number of a page can be set, changed and cleared; bad numbers and unknown pages are refused", async () => {
  await withApp(demoSource(), async ({ base }) => {
    const { headers } = await signUp(base);
    const id = (await made(base, headers, "misc", 3)).id;
    await api(base, "POST", `/api/collections/${id}/pages`, { headers, body: { paperPage: 8 } });

    const set = await api(base, "PATCH", `/api/collections/${id}/pages/2`, { headers, body: { paperPage: 9 } });
    assert.deepEqual(set.json.collection.pages, [{ page: 1, number: 3 }, { page: 2, number: 9 }]);
    const cleared = await api(base, "PATCH", `/api/collections/${id}/pages/2`, { headers, body: { paperPage: null } });
    assert.deepEqual(cleared.json.collection.pages[1], { page: 2, number: null });
    const first = await api(base, "PATCH", `/api/collections/${id}/pages/1`, { headers, body: { paperPage: 4 } });
    assert.equal(first.json.collection.paperPage, 4, "page 1 is the paperPage");

    assert.equal((await api(base, "PATCH", `/api/collections/${id}/pages/2`, { headers, body: { paperPage: 0 } })).status, 400);
    assert.equal((await api(base, "PATCH", `/api/collections/${id}/pages/2`, { headers, body: { paperPage: "7" } })).status, 400);
    assert.equal((await api(base, "POST", `/api/collections/${id}/pages`, { headers, body: { paperPage: 10000 } })).status, 400);
    assert.equal((await api(base, "PATCH", `/api/collections/${id}/pages/9`, { headers, body: { paperPage: 5 } })).status, 404);
    assert.equal((await api(base, "PATCH", `/api/collections/nope/pages/1`, { headers, body: { paperPage: 5 } })).status, 404);
    assert.equal((await api(base, "POST", `/api/collections/nope/pages`, { headers, body: {} })).status, 404);
    assert.equal((await api(base, "GET", `/api/collections/${id}/pages`, { headers })).status, 405);
  });
});

test("the index lists every numbered page of a collection, each with its page, and drops a cleared one", async () => {
  await withApp(demoSource(), async ({ base }) => {
    const { headers } = await signUp(base);
    const id = (await made(base, headers, "misc", 20)).id;
    await api(base, "POST", `/api/collections/${id}/pages`, { headers, body: { paperPage: 7 } });
    await api(base, "POST", `/api/collections/${id}/pages`, { headers, body: {} });
    const rows = (await api(base, "GET", "/api/index", { headers })).json.pages;
    assert.deepEqual(rows.map((r: { number: number; kind: string; page: number; label: string }) => [r.number, r.kind, r.page, r.label]), [[7, "collection", 2, "misc"], [20, "collection", 1, "misc"]], "the page without a number is not listed");

    await api(base, "PATCH", `/api/collections/${id}/pages/2`, { headers, body: { paperPage: null } });
    assert.deepEqual((await api(base, "GET", "/api/index", { headers })).json.pages.map((r: { number: number }) => r.number), [20]);
  });
});

test("collection photos are not forced to page 1: each page keeps its own, an unknown page is refused, the number follows the page", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bujo-pages-"));
  try {
    await withApp(demoSource(), async ({ base, db }) => {
      const { headers } = await signUp(base);
      const id = (await made(base, headers, "misc", 20)).id;
      await api(base, "POST", `/api/collections/${id}/pages`, { headers, body: { paperPage: 21 } });

      assert.equal((await upload(base, headers, `collection=${id}`)).status, 201, "page 1 is the default, as before");
      assert.equal((await upload(base, headers, `collection=${id}&page=2`)).status, 201);
      assert.equal((await upload(base, headers, `collection=${id}&page=2`)).status, 201);
      assert.equal((await upload(base, headers, `collection=${id}&page=3`)).status, 404, "no such page");
      assert.equal((await upload(base, headers, `collection=${id}&page=0`)).status, 400);
      assert.equal((await upload(base, headers, `collection=nope&page=1`)).status, 404);

      const rows = db.prepare("SELECT page, number FROM page_photos WHERE collection_id = ? ORDER BY page, rowid").all(id) as Page[];
      assert.deepEqual(rows.map((r) => [Number(r.page), Number(r.number)]), [[1, 20], [2, 21], [2, 21]]);

      const notebook = (await api(base, "GET", "/api/notebooks", { headers })).json.notebooks[0];
      const detail = (await api(base, "GET", `/api/notebooks/${notebook.id}`, { headers })).json;
      const counts = detail.pages.map((p: { number: number; page: number; photos: unknown[] }) => [p.number, p.page, p.photos.length]);
      assert.deepEqual(counts, [[20, 1, 1], [21, 2, 2]]);
    }, { photoDir: dir });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a scanned page filed on a collection is a note with a quiet date, and the collection holds it", async () => {
  await withApp(demoSource(), async ({ base }) => {
    const { headers } = await signUp(base);
    const id = (await made(base, headers, "misc")).id;
    const entry = await api(base, "POST", "/api/entries", { headers, body: { date: DAY, type: "note", title: "Page", body: "- a\n- b", noteKind: "misc", collectionId: id } });
    assert.equal(entry.status, 201);
    const listed = await api(base, "GET", `/api/entries?collection=${id}`, { headers });
    assert.deepEqual(listed.json.entries.map((e: { title: string; noteKind: string }) => [e.title, e.noteKind]), [["Page", "misc"]]);
    assert.equal(listed.json.collection.count, 1);
  });
});

test("the page of a collection lists its kept photos by page, the newest of a page first, and none for a blank one", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bujo-pages-"));
  try {
    await withApp(demoSource(), async ({ base }) => {
      const { headers } = await signUp(base);
      const id = (await made(base, headers, "scanned", 20)).id;
      const blank = (await made(base, headers, "blank")).id;
      await api(base, "POST", `/api/collections/${id}/pages`, { headers, body: { paperPage: 21 } });
      const older = ((await (await upload(base, headers, `collection=${id}&page=1`)).json()) as { id: string }).id;
      const newer = ((await (await upload(base, headers, `collection=${id}&page=1`)).json()) as { id: string }).id;
      const second = ((await (await upload(base, headers, `collection=${id}&page=2`)).json()) as { id: string }).id;

      const listed = (await api(base, "GET", `/api/entries?collection=${id}`, { headers })).json;
      assert.deepEqual(listed.photos.map((p: { id: string; page: number }) => [p.page, p.id]), [[1, newer], [1, older], [2, second]]);
      assert.deepEqual((await api(base, "GET", `/api/entries?collection=${blank}`, { headers })).json.photos, []);
    }, { photoDir: dir });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("deleting a collection removes its added pages too", async () => {
  await withApp(demoSource(), async ({ base, db }) => {
    const { headers } = await signUp(base);
    const id = (await made(base, headers, "misc", 1)).id;
    await api(base, "POST", `/api/collections/${id}/pages`, { headers, body: { paperPage: 2 } });
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM collection_pages").get()!.n, 1);
    assert.equal((await api(base, "DELETE", `/api/collections/${id}`, { headers })).status, 200);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM collection_pages").get()!.n, 0);
  });
});

test("the highest page of a notebook counts the numbers of added collection pages", async () => {
  await withApp(demoSource(), async ({ base }) => {
    const { headers } = await signUp(base);
    const id = (await made(base, headers, "misc", 5)).id;
    await api(base, "POST", `/api/collections/${id}/pages`, { headers, body: { paperPage: 150 } });
    const notebook = (await api(base, "GET", "/api/notebooks", { headers })).json.notebooks[0];
    const small = await api(base, "PATCH", `/api/notebooks/${notebook.id}`, { headers, body: { pageCount: 100 } });
    assert.equal(small.status, 400);
    assert.match(small.json.error, /page 150/);
  });
});
