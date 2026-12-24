import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";

type Plans = Record<string, { mark: string; to: string | null }>;
type Entry = { id: string; title: string; date: string };
type Section = { month: string | null; items: Array<{ entry: Entry; plan: { mark: string; to: string | null } }> };
type Plan = {
  nextMark(mark: string | null): string | null;
  kindOf(mark: string): string;
  defaultTo(mark: string, today: string): string | null;
  targetsOf(mark: string, today: string): string[];
  cycle(plans: Plans, id: string, today: string): Plans;
  retarget(plans: Plans, id: string, today: string): Plans;
  allToNext(plans: Plans, entries: Entry[], today: string): Plans;
  unmarked(plans: Plans, entries: Entry[]): Entry[];
  prune(plans: Plans, entries: Entry[]): Plans;
  writeDown(plans: Plans, entries: Entry[], today: string): Array<{ key: string; sections: Section[] }>;
};
type Store = { load(): Plans; save(plans: Plans): void; KEY: string };

const TODAY = "2026-11-15";

/** Loads the plan model and the plan store into a sandbox with a fake localStorage. */
function load(storage: Record<string, string> = {}): { plan: Plan; store: Store } {
  const localStorage = {
    getItem: (key: string) => (key in storage ? storage[key] : null),
    setItem: (key: string, value: string) => { storage[key] = value; },
  };
  const window: Record<string, any> = {};
  const read = (file: string) => fs.readFileSync(path.join(import.meta.dirname, "..", "public", "js", "open", file), "utf8");
  for (const file of ["plan.js", "store.js"]) vm.runInNewContext(read(file), { window, localStorage, JSON });
  return { plan: window.BujoOpen.plan, store: window.BujoOpen.store };
}

const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const entry = (id: string, date = TODAY): Entry => ({ id, title: `t-${id}`, date });

test("a tap cycles open, x, >, <, and back to open", () => {
  const { plan } = load();
  let plans: Plans = {};
  const seen: Array<string | null> = [];
  for (let n = 0; n < 5; n += 1) {
    plans = plan.cycle(plans, "a", TODAY);
    seen.push(plans.a ? plans.a.mark : null);
  }
  assert.deepEqual(seen, ["x", ">", "<", null, "x"]);
  assert.equal(plan.nextMark(null), "x");
  assert.deepEqual([plan.kindOf("x"), plan.kindOf(">"), plan.kindOf("<")], ["done", "migrated", "scheduled"]);
});

test("a tap never touches the plans of other entries or the input", () => {
  const { plan } = load();
  const before: Plans = { b: { mark: ">", to: "tomorrow" } };
  const after = plan.cycle(before, "a", TODAY);
  assert.deepEqual(plain(before), { b: { mark: ">", to: "tomorrow" } });
  assert.deepEqual(plain(after).b, { mark: ">", to: "tomorrow" });
});

test("default targets: > goes to tomorrow, < to next month, x has none", () => {
  const { plan } = load();
  assert.equal(plan.defaultTo("x", TODAY), null);
  assert.equal(plan.defaultTo(">", TODAY), "tomorrow");
  assert.equal(plan.defaultTo("<", TODAY), "2026-12");
  assert.equal(plan.defaultTo("<", "2026-12-20"), "2027-01");
});

test("retarget cycles > between tomorrow and the monthly, and < through three months then tasks", () => {
  const { plan } = load();
  let plans: Plans = { a: { mark: ">", to: "tomorrow" } };
  plans = plan.retarget(plans, "a", TODAY);
  assert.equal(plans.a.to, "month");
  plans = plan.retarget(plans, "a", TODAY);
  assert.equal(plans.a.to, "tomorrow");
  assert.deepEqual(plain(plan.targetsOf("<", TODAY)), ["2026-12", "2027-01", "2027-02", "tasks"]);
  plans = { a: { mark: "<", to: "tasks" } };
  assert.equal(plan.retarget(plans, "a", TODAY).a.to, "2026-12");
  assert.deepEqual(plain(plan.retarget({ a: { mark: "x", to: null } }, "a", TODAY)), { a: { mark: "x", to: null } });
});

test("All open to > marks only the unmarked entries, and the old plans give the undo", () => {
  const { plan } = load();
  const entries = [entry("a"), entry("b"), entry("c")];
  const before: Plans = { b: { mark: "x", to: null } };
  assert.deepEqual(plain(plan.unmarked(before, entries).map((item) => item.id)), ["a", "c"]);
  const after = plan.allToNext(before, entries, TODAY);
  assert.deepEqual(plain(after), {
    a: { mark: ">", to: "tomorrow" }, b: { mark: "x", to: null }, c: { mark: ">", to: "tomorrow" },
  });
  assert.deepEqual(plain(before), { b: { mark: "x", to: null } });
});

test("write down groups the plans by target and leaves empty groups out", () => {
  const { plan } = load();
  const entries = [entry("a"), entry("b"), entry("c"), entry("d"), entry("e"), entry("f"), entry("g")];
  const plans: Plans = {
    a: { mark: ">", to: "tomorrow" }, b: { mark: ">", to: "month" }, c: { mark: "<", to: "2027-01" },
    d: { mark: "<", to: "2026-12" }, e: { mark: "<", to: "tasks" }, f: { mark: "x", to: null },
  };
  const groups = plan.writeDown(plans, entries, TODAY);
  assert.deepEqual(plain(groups.map((group) => group.key)), ["tomorrow", "month", "future", "tasks", "done"]);
  const future = groups.find((group) => group.key === "future")!;
  assert.deepEqual(plain(future.sections.map((section) => [section.month, section.items.map((item) => item.entry.id)])), [["2026-12", ["d"]], ["2027-01", ["c"]]]);
  assert.deepEqual(plain(plan.writeDown({ a: plans.a }, entries, TODAY).map((group) => group.key)), ["tomorrow"]);
  assert.deepEqual(plain(plan.writeDown({}, entries, TODAY)), []);
});

test("stale plans of entries that are no longer open are dropped", () => {
  const { plan } = load();
  const plans: Plans = { a: { mark: ">", to: "tomorrow" }, gone: { mark: "x", to: null } };
  assert.deepEqual(plain(plan.prune(plans, [entry("a")])), { a: { mark: ">", to: "tomorrow" } });
  assert.deepEqual(plain(plan.writeDown(plans, [entry("a")], TODAY).map((group) => group.key)), ["tomorrow"]);
});

test("the store keeps plans across loads and ignores damaged data", () => {
  const storage: Record<string, string> = {};
  const first = load(storage);
  first.store.save({ a: { mark: "<", to: "2026-12" } });
  assert.deepEqual(plain(load(storage).store.load()), { a: { mark: "<", to: "2026-12" } });
  storage[first.store.KEY] = "{not json";
  assert.deepEqual(plain(load(storage).store.load()), {});
  storage[first.store.KEY] = JSON.stringify({ a: { mark: "?", to: null }, b: { mark: "x", to: null } });
  assert.deepEqual(plain(load(storage).store.load()), { b: { mark: "x", to: null } });
});
