import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

type Nudges = { open(ctx: unknown): void; applied(result: unknown, ctx: unknown): void };

/** The real nudges over stand-ins for the future-log reminder and the missing-page banner. */
function load(parts: { maybeShow?: (arg: { today: () => string; onOpenFuture: () => void }) => void; after?: (number: unknown) => void }): Nudges {
  const L = {
    remind: { future: { maybeShow: parts.maybeShow ?? (() => undefined) } },
    gap: { banner: { after: parts.after ?? (() => undefined) } },
  };
  const window: { BujoLog: Record<string, unknown> } = { BujoLog: L };
  const context = vm.createContext({ window, console: { error: () => undefined } });
  vm.runInContext(readFileSync(new URL("../public/js/log/nudges.js", import.meta.url), "utf8"), context);
  return window.BujoLog.nudges as Nudges;
}

test("open shows the future-log reminder with today and a way to open the Future view", () => {
  const seen: string[] = [];
  const nudges = load({
    maybeShow: (arg) => {
      seen.push(arg.today());
      arg.onOpenFuture();
    },
  });
  nudges.open({ today: () => "2026-11-29", openView: (view: string) => seen.push(`view:${view}`) });
  assert.deepEqual(seen, ["2026-11-29", "view:future"]);
});

test("applied names the pages left unscanned after the paper number of the result", () => {
  const seen: unknown[] = [];
  load({ after: (number) => seen.push(number) }).applied({ paperNumber: 7 }, {});
  assert.deepEqual(seen, [7]);
});

test("a throwing nudge does not stop the log", () => {
  const nudges = load({ maybeShow: () => { throw new Error("boom"); }, after: () => { throw new Error("boom"); } });
  nudges.open({ today: () => "2026-11-29", openView: () => undefined });
  nudges.applied({}, {});
});
