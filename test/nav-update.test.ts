import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { PUBLIC_DIR } from "../src/app.ts";

type Update = { canReload(): boolean; start(): unknown };
type World = {
  active?: unknown;
  typing?: boolean;
  inbox?: string | null;
  editing?: boolean;
  sheet?: boolean | "throws";
  scan?: boolean | "throws";
  noKit?: boolean;
  noOverlays?: boolean;
  noQueue?: boolean;
  dailyDraft?: boolean;
};

/** Runs the real public/js/nav/update.js with a tiny fake page: the inbox field, an edit row, the overlays and the scan queue. */
function load(world: World) {
  const nodes: Record<string, unknown> = {};
  if (world.inbox !== undefined && world.inbox !== null) nodes[".inbox-add .inbox-input"] = { value: world.inbox };
  if (world.editing) nodes[".inbox-edit .inbox-input"] = {};
  const calls: Array<{ canReload: () => boolean }> = [];
  const sandbox: Record<string, any> = {
    document: {
      activeElement: world.active ?? null,
      querySelector: (selector: string) => nodes[selector] ?? null,
      querySelectorAll: (selector: string) => nodes[selector] ? [nodes[selector]] : [],
    },
    AppKit: world.noKit ? {} : { sw: { isTypingTarget: () => world.typing === true, autoReload: (options: { canReload: () => boolean }) => void calls.push(options) } },
    BujoNav: world.noOverlays
      ? {}
      : { overlays: { busy: () => { if (world.sheet === "throws") throw new Error("boom"); return world.sheet === true; } } },
  };
  if (world.dailyDraft !== undefined) sandbox.BujoLog = { sticky: { main: { hasDraft: () => world.dailyDraft } } };
  if (!world.noQueue) {
    sandbox.BujoScanq = { queue: { active: () => { if (world.scan === "throws") throw new Error("boom"); return world.scan === true; } } };
  }
  sandbox.window = sandbox;
  vm.runInNewContext(fs.readFileSync(path.join(PUBLIC_DIR, "js/nav/update.js"), "utf8"), sandbox);
  return { update: sandbox.BujoNav.update as Update, calls };
}

test("an idle page can reload", () => {
  assert.equal(load({ inbox: "" }).update.canReload(), true);
});

test("a typing target in focus blocks the reload", () => {
  assert.equal(load({ typing: true, inbox: "" }).update.canReload(), false);
});

test("text in the Inbox add field blocks the reload, whitespace alone does not", () => {
  assert.equal(load({ inbox: "buy milk" }).update.canReload(), false);
  assert.equal(load({ inbox: "   " }).update.canReload(), true);
});

test("a retained daily draft blocks the reload", () => {
  assert.equal(load({ dailyDraft: true }).update.canReload(), false);
  assert.equal(load({ dailyDraft: false }).update.canReload(), true);
});

test("an Inbox row being edited blocks the reload", () => {
  assert.equal(load({ editing: true }).update.canReload(), false);
});

test("an open sheet (a scan review or the migrate review) blocks the reload", () => {
  assert.equal(load({ sheet: true }).update.canReload(), false);
});

test("a scan being read or waiting in the queue blocks the reload", () => {
  assert.equal(load({ scan: true }).update.canReload(), false);
});

test("a lookup that throws counts as not safe and never throws out of the guard", () => {
  assert.equal(load({ sheet: "throws" }).update.canReload(), false);
  assert.equal(load({ scan: "throws" }).update.canReload(), false);
});

test("a page without the overlays, the scan queue or the Inbox does not throw and can reload", () => {
  const { update } = load({ noOverlays: true, noQueue: true });
  assert.equal(update.canReload(), true);
});

test("a page without the kit's typing rule does not throw", () => {
  assert.equal(load({ noKit: true }).update.canReload(), true);
});

test("start hands the one shared guard to AppKit.sw.autoReload", () => {
  const { update, calls } = load({ inbox: "" });
  update.start();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].canReload(), true);
});
