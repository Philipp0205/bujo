import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

type Job = { id: string; status: string; files: Array<{ size: number }>; results: Array<{ body?: unknown; error?: { status: number; message: string } }>; error: unknown };
type Queue = {
  init(): Promise<void>;
  add(input: { kind: string; path: string; files: Array<{ size: number }>; params?: object }): Promise<{ ok: boolean; reason?: string; job?: Job }>;
  retry(id: string): void;
  discard(id: string): void;
  beginReview(id: string): Job | null;
  finishReview(id: string): void;
  fail(id: string, error: object): void;
  on(listener: (jobs: Job[]) => void): () => void;
  get(id: string): Job | null;
};
type Upload = { path: string; file: { size: number; name: string }; resolve(body: unknown): void; reject(error: Error & { status?: number }): void };

/** The real queue runner with the real model, an in-memory store and an upload the test settles by hand. */
function load(stored: Job[] = []) {
  const kept = new Map<string, Job>(stored.map((job) => [job.id, job]));
  const uploads: Upload[] = [];
  const window: { BujoScanq: { model?: unknown; store?: unknown; queue?: Queue } } = { BujoScanq: {} };
  const Bujo = {
    upload: (path: string, file: Upload["file"]) => new Promise((resolve, reject) => uploads.push({ path, file, resolve, reject })),
  };
  const context = vm.createContext({ window, Bujo, Promise, Math, Object, Array, String, Date });
  vm.runInContext(readFileSync(new URL("../public/js/scanq/model.js", import.meta.url), "utf8"), context);
  window.BujoScanq.store = {
    all: async () => [...kept.values()],
    put: async (job: Job) => (kept.set(job.id, structuredClone(job)), true),
    remove: async (id: string) => (kept.delete(id), null),
  };
  vm.runInContext(readFileSync(new URL("../public/js/scanq/queue.js", import.meta.url), "utf8"), context);
  return { queue: window.BujoScanq.queue!, uploads, kept };
}

const photo = (name: string, size = 1000) => ({ size, name });
const input = (name: string) => ({ kind: "log", path: `/api/log/scan?n=${name}`, files: [photo(name)] });
const tick = () => new Promise((resolve) => setImmediate(resolve));
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));

test("two scans run one after the other, oldest first, and each answer is kept on its job", async () => {
  const { queue, uploads } = load();
  const a = (await queue.add(input("a"))).job!;
  const b = (await queue.add(input("b"))).job!;
  await tick();
  assert.equal(uploads.length, 1, "only the first scan is sent");
  assert.equal(uploads[0].file.name, "a");
  assert.equal(queue.get(a.id)!.status, "running");
  assert.equal(queue.get(b.id)!.status, "waiting");

  uploads[0].resolve({ draft: { id: "d1" } });
  await tick();
  assert.equal(queue.get(a.id)!.status, "ready");
  assert.deepEqual(plain(queue.get(a.id)!.results), [{ body: { draft: { id: "d1" } } }]);
  assert.equal(uploads.length, 2);
  assert.equal(uploads[1].file.name, "b");
  assert.equal(queue.get(b.id)!.status, "running");
});

test("a failed scan keeps its photo, Retry sends it again, and a retried scan can finish", async () => {
  const { queue, uploads, kept } = load();
  const job = (await queue.add(input("a"))).job!;
  await tick();
  uploads[0].reject(Object.assign(new Error("ocr down"), { status: 502 }));
  await tick();
  assert.equal(queue.get(job.id)!.status, "failed");
  assert.deepEqual(plain(queue.get(job.id)!.error), { status: 502, message: "ocr down" });
  assert.equal(kept.get(job.id)!.files.length, 1, "the stored photo survives the failure");

  queue.retry(job.id);
  await tick();
  assert.equal(uploads.length, 2);
  assert.equal(queue.get(job.id)!.status, "running");
  uploads[1].resolve({ draft: {} });
  await tick();
  assert.equal(queue.get(job.id)!.status, "ready");
});

test("a request that never got an answer fails as offline (status 0) and keeps the photo", async () => {
  const { queue, uploads } = load();
  const job = (await queue.add(input("a"))).job!;
  await tick();
  uploads[0].reject(new TypeError("Failed to fetch"));
  await tick();
  assert.deepEqual(plain(queue.get(job.id)!.error), { status: 0, message: "" });
});

test("discarding a running scan drops its late answer and starts the next one", async () => {
  const { queue, uploads, kept } = load();
  const a = (await queue.add(input("a"))).job!;
  const b = (await queue.add(input("b"))).job!;
  await tick();
  queue.discard(a.id);
  assert.equal(queue.get(a.id), null);
  assert.equal(kept.has(a.id), false, "the photo is deleted with the job");
  uploads[0].resolve({ draft: {} });
  await tick();
  assert.equal(queue.get(a.id), null, "the late answer does not bring the job back");
  assert.equal(uploads[1].file.name, "b");
  assert.equal(queue.get(b.id)!.status, "running");
});

test("review hands a ready scan over once, and the photo is deleted when the review ends", async () => {
  const { queue, uploads, kept } = load();
  const job = (await queue.add(input("a"))).job!;
  await tick();
  assert.equal(queue.beginReview(job.id), null, "a scan that is still running cannot be reviewed");
  uploads[0].resolve({ draft: {} });
  await tick();
  const taken = queue.beginReview(job.id)!;
  assert.equal(taken.status, "reviewing");
  assert.equal(queue.beginReview(job.id), null, "a second tap opens nothing");
  assert.equal(kept.has(job.id), true, "the photo stays during the review");
  queue.finishReview(job.id);
  assert.equal(queue.get(job.id), null);
  assert.equal(kept.has(job.id), false);
});

test("the review can fail a scan whose answer is unusable, and Retry reads the photo again", async () => {
  const { queue, uploads } = load();
  const job = (await queue.add(input("a"))).job!;
  await tick();
  uploads[0].resolve({ draft: {} });
  await tick();
  queue.beginReview(job.id);
  queue.fail(job.id, { status: 422, message: "No text was read from this page." });
  assert.equal(queue.get(job.id)!.status, "failed");
  queue.retry(job.id);
  await tick();
  assert.equal(uploads.length, 2);
});

test("a scan is refused with a reason when the line is full or too heavy, and nothing is stored for it", async () => {
  const { queue, uploads, kept } = load();
  for (let i = 0; i < 5; i++) assert.equal((await queue.add(input(`p${i}`))).ok, true);
  const refused = await queue.add(input("extra"));
  assert.deepEqual({ ok: refused.ok, reason: refused.reason }, { ok: false, reason: "jobs" });
  assert.equal(kept.size, 5);
  await tick();
  assert.equal(uploads.length, 1);

  const heavy = load();
  const big = await heavy.queue.add({ kind: "log", path: "/x", files: [photo("big", 61 * 1024 * 1024)] });
  assert.deepEqual({ ok: big.ok, reason: big.reason }, { ok: false, reason: "bytes" });
});

test("after a reload the stored scans come back: a cut-off one starts again, a ready one stays ready", async () => {
  const cutOff = { id: "scan-1", kind: "log", path: "/api/log/scan?n=cut", files: [photo("cut")], params: {}, bytes: 1000, status: "running", results: [], error: null, order: 1, readyAt: 0 };
  const done = { ...cutOff, id: "scan-2", path: "/api/log/scan?n=done", status: "ready", order: 2, readyAt: Date.now(), results: [{ body: { draft: {} } }] };
  const { queue, uploads } = load([done, cutOff]);
  await queue.init();
  await tick();
  assert.equal(uploads.length, 1);
  assert.equal(uploads[0].path, "/api/log/scan?n=cut");
  assert.equal(queue.get("scan-1")!.status, "running");
  assert.equal(queue.get("scan-2")!.status, "ready");
});

test("a ready scan stored more than a day ago is a failure after a reload, so its draft is never opened", async () => {
  const old = { id: "scan-1", kind: "log", path: "/x", files: [photo("old")], params: {}, bytes: 1000, status: "ready", results: [{ body: {} }], error: null, order: 1, readyAt: Date.now() - 25 * 3600 * 1000 };
  const { queue, uploads } = load([old]);
  await queue.init();
  assert.equal(queue.get("scan-1")!.status, "failed");
  assert.equal(queue.beginReview("scan-1"), null);
  assert.equal(uploads.length, 0);
});

test("listeners hear every change, and the one that stopped hears no more", async () => {
  const { queue, uploads } = load();
  const seen: string[][] = [];
  const stop = queue.on((jobs) => seen.push(jobs.map((job) => job.status)));
  await queue.add(input("a"));
  await tick();
  uploads[0].resolve({ draft: {} });
  await tick();
  assert.deepEqual(plain(seen[0]), []);
  assert.ok(seen.some((statuses) => statuses[0] === "running"));
  assert.deepEqual(plain(seen[seen.length - 1]), ["ready"]);
  stop();
  const count = seen.length;
  await queue.add(input("b"));
  assert.equal(seen.length, count);
});
