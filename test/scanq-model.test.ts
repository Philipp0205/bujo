import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

type Job = {
  id: string;
  kind: string;
  files: Array<{ size: number }>;
  status: string;
  order: number;
  bytes: number;
  results: unknown[];
  error: { status: number; message: string; expired?: boolean } | null;
  readyAt: number;
};
type Summary = { state: string; job: Job | null; count: number; same: number; reviewing: boolean };
type Model = {
  MAX_JOBS: number;
  MAX_BYTES: number;
  DRAFT_TTL_MS: number;
  nextOrder(jobs: Job[]): number;
  sorted(jobs: Job[]): Job[];
  create(input: { kind: string; path: string; files: Array<{ size: number }>; params?: object }, id: string, order: number): Job;
  admit(jobs: Job[], bytes: number): string;
  next(jobs: Job[]): Job | null;
  recover(job: Job): Job;
  start(job: Job): Job;
  finish(job: Job, results: unknown[], now: number): Job;
  fail(job: Job, error: object): Job;
  retry(job: Job): Job;
  review(job: Job): Job;
  isStale(job: Job, now: number): boolean;
  expire(job: Job, now: number): Job;
  reasonOf(error: object | null): { key: string; message: string };
  summary(jobs: Job[]): Summary;
  settleNotice(heldId: string | null, busy: boolean, jobs: Job[]): { notify: Job | null; held: string | null };
  readyOf(jobs: Job[], kind: string): { job: Job | null; count: number };
  active(jobs: Job[]): boolean;
};

/** The real queue model in a page-like sandbox. */
function load(): Model {
  const window: { BujoScanq: { model?: Model } } = { BujoScanq: {} };
  const context = vm.createContext({ window, Math, Object, Array });
  vm.runInContext(readFileSync(new URL("../public/js/scanq/model.js", import.meta.url), "utf8"), context);
  return window.BujoScanq.model!;
}

const model = load();
const MB = 1024 * 1024;
const input = (bytes = MB) => ({ kind: "log", path: "/api/log/scan", files: [{ size: bytes }] });
const job = (order: number, status = "waiting", bytes = MB): Job => ({ ...model.create(input(bytes), `j${order}`, order), status });
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));

test("a new job waits, carries its bytes and takes the place after the last one", () => {
  const made = model.create({ ...input(3 * MB), files: [{ size: MB }, { size: 2 * MB }], params: { day: "2026-11-15" } }, "a", 4);
  assert.equal(made.status, "waiting");
  assert.equal(made.bytes, 3 * MB);
  assert.equal(made.order, 4);
  assert.deepEqual(plain(made.results), []);
  assert.equal(model.nextOrder([]), 1);
  assert.equal(model.nextOrder([job(1), job(7), job(3)]), 8);
});

test("admit refuses a job past the count cap or the byte cap, with the reason", () => {
  const full = Array.from({ length: model.MAX_JOBS }, (_, i) => job(i + 1));
  assert.equal(model.admit(full.slice(0, -1), MB), "");
  assert.equal(model.admit(full, MB), "jobs");
  const heavy = [job(1, "waiting", model.MAX_BYTES - MB)];
  assert.equal(model.admit(heavy, MB), "");
  assert.equal(model.admit(heavy, MB + 1), "bytes");
});

test("next is first in, first out, and nothing starts while one job runs", () => {
  const jobs = [job(3), job(1), job(2)];
  assert.equal(model.next(jobs)!.id, "j1");
  assert.equal(model.next([model.start(jobs[1]), jobs[0], jobs[2]]), null);
  assert.equal(model.next([job(1, "ready"), job(2, "failed"), job(3, "reviewing")]), null);
  assert.equal(model.next([job(1, "ready"), job(2)])!.id, "j2");
});

test("active is true while a scan waits, runs or is under review, and false for ready, failed or none", () => {
  assert.equal(model.active([]), false);
  assert.equal(model.active([job(1, "ready"), job(2, "failed")]), false);
  for (const status of ["waiting", "running", "reviewing"]) assert.equal(model.active([job(1, "ready"), job(2, status)]), true);
});

test("start, finish, fail and retry move a job and never touch the original", () => {
  const waiting = job(1);
  const running = model.start(waiting);
  assert.equal(running.status, "running");
  assert.equal(waiting.status, "waiting");
  const ready = model.finish(running, [{ body: { draft: {} } }], 500);
  assert.equal(ready.status, "ready");
  assert.equal(ready.readyAt, 500);
  assert.equal(ready.results.length, 1);
  const failed = model.fail(running, { status: 502, message: "x" });
  assert.equal(failed.status, "failed");
  assert.equal(failed.files.length, 1, "the photos stay on a failed job");
  const again = model.retry(failed);
  assert.equal(again.status, "waiting");
  assert.equal(again.error, null);
});

test("a job whose every photo failed fails as a whole, a batch with one good page is ready", () => {
  const running = model.start(job(1));
  const bad = { error: { status: 502, message: "" } };
  const good = { body: { draft: {} } };
  assert.equal(model.finish(running, [bad], 1).status, "failed");
  assert.equal(model.finish(running, [bad, bad], 1).status, "failed");
  assert.equal(model.finish(running, [bad, good], 1).status, "ready");
  assert.deepEqual(plain(model.finish(running, [bad], 1).error), { status: 502, message: "" });
});

test("after a reload a running job starts again and a job under review is ready again", () => {
  assert.equal(model.recover(job(1, "running")).status, "waiting");
  assert.equal(model.recover(job(1, "reviewing")).status, "ready");
  for (const status of ["waiting", "ready", "failed"]) assert.equal(model.recover(job(1, status)).status, status);
});

test("a ready job turns into an expired failure before its 24 hour draft runs out, with its photo kept", () => {
  const ready = { ...job(1, "ready"), readyAt: 1000 };
  const early = 1000 + model.DRAFT_TTL_MS - 10 * 60 * 1000;
  const late = 1000 + model.DRAFT_TTL_MS - 60 * 1000;
  assert.equal(model.isStale(ready, early), false);
  assert.equal(model.expire(ready, early), ready);
  assert.equal(model.isStale(ready, late), true);
  const gone = model.expire(ready, late);
  assert.equal(gone.status, "failed");
  assert.equal(gone.error!.expired, true);
  assert.equal(gone.files.length, 1);
  assert.equal(model.isStale(job(1, "failed"), late), false);
  assert.equal(model.isStale(job(1, "running"), late), false);
});

test("reasonOf names why a scan failed", () => {
  assert.deepEqual(plain(model.reasonOf(null)), { key: "generic", message: "" });
  assert.equal(model.reasonOf({ expired: true, status: 0 }).key, "expired");
  assert.equal(model.reasonOf({ status: 0, message: "" }).key, "offline");
  assert.equal(model.reasonOf({ status: 502, message: "boom" }).key, "unavailable");
  assert.equal(model.reasonOf({ status: 503, message: "boom" }).key, "unavailable");
  assert.deepEqual(plain(model.reasonOf({ status: 413, message: "Too big" })), { key: "server", message: "Too big" });
  assert.equal(model.reasonOf({ status: 500, message: "" }).key, "generic");
});

test("the summary shows the most urgent state, counts the scans in the line and flags an open review", () => {
  assert.deepEqual(plain(model.summary([])), { state: "idle", job: null, count: 0, same: 0, reviewing: false });

  const one = model.summary([job(1, "running")]);
  assert.equal(one.state, "running");
  assert.equal(one.count, 1);

  const two = model.summary([job(1, "running"), job(2, "waiting")]);
  assert.equal(two.state, "running");
  assert.equal(two.count, 2);
  assert.equal(two.job!.id, "j1");

  const ready = model.summary([job(2, "running"), job(1, "ready"), job(3, "ready")]);
  assert.equal(ready.state, "ready");
  assert.equal(ready.job!.id, "j1", "the oldest ready scan is reviewed first");
  assert.equal(ready.same, 2);
  assert.equal(ready.count, 3);

  const failed = model.summary([job(1, "ready"), job(2, "failed")]);
  assert.equal(failed.state, "failed");
  assert.equal(failed.job!.id, "j2");

  const reviewing = model.summary([job(1, "reviewing"), job(2, "ready")]);
  assert.equal(reviewing.reviewing, true);
  assert.equal(reviewing.count, 1, "a scan under review is not counted");
  assert.equal(model.summary([job(1, "reviewing")]).state, "idle");
});

test("a finish notice is held while a sheet is open and shown once it is closed, only for a scan still ready or failed", () => {
  const ready = [job(1, "ready")];
  assert.deepEqual(plain(model.settleNotice(null, false, ready)), { notify: null, held: null });
  assert.deepEqual(plain(model.settleNotice("j1", true, ready)), { notify: null, held: "j1" }, "held while busy");
  assert.equal(model.settleNotice("j1", false, ready).notify!.id, "j1");
  assert.equal(model.settleNotice("j1", false, ready).held, null, "shown once");
  assert.equal(model.settleNotice("j1", false, [job(1, "failed")]).notify!.status, "failed");
  for (const status of ["reviewing", "waiting", "running"]) {
    assert.deepEqual(plain(model.settleNotice("j1", false, [job(1, status)])), { notify: null, held: null }, status);
  }
  assert.deepEqual(plain(model.settleNotice("j1", true, [])), { notify: null, held: null }, "a discarded scan loses its notice");
});

test("readyOf names the oldest ready scan of a kind and counts them, leaving other kinds and states out", () => {
  const task = { ...job(1, "ready"), kind: "task" };
  const jobs = [task, job(3, "ready"), job(2, "ready"), job(4, "failed"), job(5, "reviewing")];
  const found = model.readyOf(jobs, "log");
  assert.equal(found.job!.id, "j2");
  assert.equal(found.count, 2);
  assert.deepEqual(plain(model.readyOf([job(1, "running")], "log")), { job: null, count: 0 });
});
