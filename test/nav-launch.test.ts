import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { PUBLIC_DIR } from "../src/app.ts";

type Launch = {
  decide(input: { standalone: boolean; coldStart: boolean; pathname: string; search: string; hash: string }): string | null;
  apply(): boolean;
};

/** Runs the real public/js/nav/launch.js in a page-like sandbox with a fake location, history and sessionStorage. */
function load(options: { standalone?: boolean; iosStandalone?: boolean; marker?: boolean; storageThrows?: boolean; url?: string }) {
  const url = new URL(options.url ?? "https://bujo.test/journal");
  const store = new Map<string, string>();
  if (options.marker) store.set("bujo-nav:session", "1");
  const replaced: string[] = [];
  const sandbox: Record<string, any> = {
    location: { pathname: url.pathname, search: url.search, hash: url.hash },
    history: { state: null, replaceState: (_s: unknown, _t: string, address: string) => void replaced.push(address) },
    navigator: { standalone: options.iosStandalone === true },
    matchMedia: () => ({ matches: options.standalone === true }),
    sessionStorage: {
      getItem: (key: string) => {
        if (options.storageThrows) throw new Error("blocked");
        return store.get(key) ?? null;
      },
      setItem: (key: string, value: string) => {
        if (options.storageThrows) throw new Error("blocked");
        store.set(key, value);
      },
    },
    BujoNav: { tabs: { PATHS: { inbox: "/", open: "/open", journal: "/journal" } } },
  };
  sandbox.window = sandbox;
  vm.runInNewContext(fs.readFileSync(path.join(PUBLIC_DIR, "js/nav/launch.js"), "utf8"), sandbox);
  return { launch: sandbox.BujoNav.launch as Launch, replaced, store };
}

const cold = { standalone: true, coldStart: true, search: "", hash: "" };

test("an installed cold start on a plain tab address starts on the daily log", () => {
  const { launch } = load({});
  for (const pathname of ["/journal", "/open", "/", "/journal/"]) {
    assert.equal(launch.decide({ ...cold, pathname }), "journal", pathname);
  }
});

test("a browser tab, or a reload within the session, keeps the address", () => {
  const { launch } = load({});
  assert.equal(launch.decide({ ...cold, standalone: false, pathname: "/journal" }), null);
  assert.equal(launch.decide({ ...cold, coldStart: false, pathname: "/journal" }), null);
});

test("deep links and the sign-in fragment are never touched", () => {
  const { launch } = load({});
  for (const search of ["?day=2026-11-15", "?scan=1", "?review=abc", "?view=month", "?month=2026-11"]) {
    assert.equal(launch.decide({ ...cold, pathname: "/journal", search }), null, search);
  }
  assert.equal(launch.decide({ ...cold, pathname: "/", search: "?scan=1" }), null);
  assert.equal(launch.decide({ ...cold, pathname: "/journal", hash: "#t=abc" }), null);
});

test("apply: installed cold start on /journal replaces the address with /", () => {
  const page = load({ standalone: true });
  assert.equal(page.launch.apply(), true);
  assert.deepEqual(page.replaced, ["/"]);
  assert.equal(page.store.get("bujo-nav:session"), "1");
});

test("apply: iOS navigator.standalone counts as installed", () => {
  const page = load({ iosStandalone: true, url: "https://bujo.test/open" });
  assert.equal(page.launch.apply(), true);
  assert.deepEqual(page.replaced, ["/"]);
});

test("apply: a reload (marker set) keeps /journal", () => {
  const page = load({ standalone: true, marker: true });
  assert.equal(page.launch.apply(), false);
  assert.deepEqual(page.replaced, []);
});

test("apply: a browser tab keeps /journal and still sets the marker", () => {
  const page = load({});
  assert.equal(page.launch.apply(), false);
  assert.deepEqual(page.replaced, []);
  assert.equal(page.store.get("bujo-nav:session"), "1");
});

test("apply: a ?day= link stays on the Journal", () => {
  const page = load({ standalone: true, url: "https://bujo.test/journal?day=2026-11-15" });
  assert.equal(page.launch.apply(), false);
  assert.deepEqual(page.replaced, []);
});

test("apply: blocked storage changes nothing", () => {
  const page = load({ standalone: true, storageThrows: true });
  assert.equal(page.launch.apply(), false);
  assert.deepEqual(page.replaced, []);
});
