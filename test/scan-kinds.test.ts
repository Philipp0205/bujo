import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

type Kind = { type: string; sub: string; label: string };
type Lookup = { subs(type: string): Kind[]; types(): string[] };

const SUB_LABELS = { daily: "Daily", monthly: "Monthly", future: "Future", list: "List", tracker: "Tracker", project: "Project", misc: "Misc" };

/** The real static lookup, with the labels of a scan copy. */
function lookup(): Lookup {
  const window: { BujoLog: Record<string, unknown> } = { BujoLog: { copy: { scan: { picker: { sub: SUB_LABELS } } } } };
  vm.runInContext(readFileSync(new URL("../public/js/log/scan/kinds.js", import.meta.url), "utf8"), vm.createContext({ window }));
  const kinds = (window.BujoLog.scan as { kinds: Lookup }).kinds;
  return { subs: (type) => JSON.parse(JSON.stringify(kinds.subs(type))), types: () => Array.from(kinds.types()) };
}

const found = lookup();
const subsOf = (type: string) => found.subs(type).map((item) => item.sub);

test("scan kinds: the log offers Daily, Monthly, Future in that order, with labels from the scan copy", () => {
  assert.deepEqual(subsOf("log"), ["daily", "monthly", "future"]);
  assert.deepEqual(found.subs("log").map((item) => item.label), ["Daily", "Monthly", "Future"]);
});

test("scan kinds: a collection offers list, tracker, project and misc in that order", () => {
  assert.deepEqual(subsOf("collection"), ["list", "tracker", "project", "misc"]);
});

test("scan kinds: types() is log first, then collection", () => {
  assert.deepEqual(found.types(), ["log", "collection"]);
});
