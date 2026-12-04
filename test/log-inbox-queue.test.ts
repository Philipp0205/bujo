import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

type Item = { id: string; date: string; type: string; title: string; queuedAt: number };
type Storage = { getItem(key: string): string | null; setItem(key: string, value: string): void };
type Queue = {
  KEY: string;
  newItem(values: { date: string; type: string; title: string }, id: string, now: number): Item;
  isUuid(id: unknown): boolean;
  add(items: Item[], item: Item): Item[];
  remove(items: Item[], id: string): Item[];
  load(storage: Storage): Item[];
  save(storage: Storage, items: Item[]): void;
  shown(items: Item[]): Array<Record<string, unknown>>;
  merge(entries: Array<{ id: string }>, items: Item[]): Array<Record<string, unknown>>;
  retryable(error: { status?: number } | null): boolean;
};

/** The real queue model in a page-like sandbox (it needs nothing else). */
function load(): Queue {
  const window: { BujoLog: { inbox?: { queue: Queue } } } = { BujoLog: {} };
  const context = vm.createContext({ window, JSON, Array, Object, String, Number, RegExp });
  vm.runInContext(readFileSync(new URL("../public/js/log/inbox/queue.js", import.meta.url), "utf8"), context);
  return window.BujoLog.inbox!.queue;
}

const queue = load();
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const ID_A = "3f2b8c1e-9a4d-4e7f-8b6a-1c2d3e4f5a6b";
const ID_B = "7c1e2a90-5b3d-4f6e-9a8c-0d1e2f3a4b5c";
const values = (title: string) => ({ date: "2026-12-04", type: "task", title });
const memory = (): Storage & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value) };
};

test("a queued item keeps its client id, the day, a task type and the trimmed title", () => {
  const item = queue.newItem(values("  Brot kaufen "), ID_A, 5);
  assert.deepEqual(plain(item), { id: ID_A, date: "2026-12-04", type: "task", title: "Brot kaufen", queuedAt: 5 });
  assert.equal(queue.isUuid(item.id), true);
  assert.equal(queue.isUuid("not-an-id"), false);
  assert.equal(queue.isUuid(undefined), false);
});

test("add keeps the order of adding, and an id that is already queued is not added twice", () => {
  const first = queue.newItem(values("Eins"), ID_A, 1);
  const second = queue.newItem(values("Zwei"), ID_B, 2);
  const items = queue.add(queue.add([], first), second);
  assert.deepEqual(items.map((item) => item.title), ["Eins", "Zwei"]);
  assert.deepEqual(queue.add(items, { ...first, title: "Anders" }).map((item) => item.title), ["Eins", "Zwei"]);
});

test("remove drops the synced item by its id and keeps the others in order", () => {
  const items = [queue.newItem(values("Eins"), ID_A, 1), queue.newItem(values("Zwei"), ID_B, 2)];
  assert.deepEqual(queue.remove(items, ID_A).map((item) => item.title), ["Zwei"]);
  assert.equal(queue.remove(items, "other").length, 2);
});

test("the queue survives a reload: saved to storage, loaded back in the same order", () => {
  const storage = memory();
  const items = [queue.newItem(values("Eins"), ID_A, 1), queue.newItem(values("Zwei"), ID_B, 2)];
  queue.save(storage, items);
  assert.deepEqual(plain(queue.load(storage)), plain(items));
});

test("a broken or foreign stored value loads as an empty queue, and bad rows are dropped", () => {
  const storage = memory();
  assert.deepEqual(plain(queue.load(storage)), []);
  storage.setItem(queue.KEY, "{not json");
  assert.deepEqual(plain(queue.load(storage)), []);
  storage.setItem(queue.KEY, JSON.stringify([{ id: "x", title: "no uuid" }, queue.newItem(values("Gut"), ID_A, 1), { id: ID_B, title: "", date: "2026-12-04", type: "task", queuedAt: 1 }]));
  assert.deepEqual(queue.load(storage).map((item) => item.title), ["Gut"]);
});

test("shown draws the queued items as pending tasks that sort after the synced ones of their day", () => {
  const shown = queue.shown([queue.newItem(values("Eins"), ID_A, 7)]);
  assert.equal(shown.length, 1);
  assert.equal(shown[0].pending, true);
  assert.equal(shown[0].onPaper, false);
  assert.equal(shown[0].id, ID_A);
  assert.equal(shown[0].type, "task");
  assert.equal((shown[0].position as number) > 1e6, true);
  assert.equal(shown[0].createdAt, 7);
});

test("merge adds the queued items to the server list, but not one the server already holds", () => {
  const items = [queue.newItem(values("Eins"), ID_A, 1), queue.newItem(values("Zwei"), ID_B, 2)];
  const merged = queue.merge([{ id: ID_A }, { id: "other" }], items);
  assert.deepEqual(merged.map((entry) => entry.id), [ID_A, "other", ID_B]);
  assert.equal(merged[0].pending, undefined);
  assert.equal(merged[2].pending, true);
});

test("a failed send is retried for a missing connection, a timeout and a server error, never for a refusal", () => {
  assert.equal(queue.retryable({}), true);
  assert.equal(queue.retryable(null), true);
  assert.equal(queue.retryable({ status: 500 }), true);
  assert.equal(queue.retryable({ status: 503 }), true);
  assert.equal(queue.retryable({ status: 408 }), true);
  assert.equal(queue.retryable({ status: 400 }), false);
  assert.equal(queue.retryable({ status: 409 }), false);
  assert.equal(queue.retryable({ status: 422 }), false);
});
