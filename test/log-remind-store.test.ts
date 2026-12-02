import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

type Store = {
  monthlyDue(today: string): boolean;
  futureDue(today: string): boolean;
  dismissMonthly(today: string): void;
  dismissFuture(today: string): void;
  snoozeMonthly(today: string, day: string): boolean;
  snoozeFuture(today: string, day: string): boolean;
  shownMonthly(): void;
  shownFuture(): void;
};

/** The real remind/store.js in a page-like sandbox with a fake localStorage (or one that always throws). */
function load(options: { saved?: Record<string, string>; blocked?: boolean } = {}): { store: Store; data: Map<string, string> } {
  const data = new Map<string, string>(Object.entries(options.saved ?? {}));
  const localStorage = {
    getItem: (key: string) => {
      if (options.blocked) throw new Error("blocked");
      return data.get(key) ?? null;
    },
    setItem: (key: string, value: string) => {
      if (options.blocked) throw new Error("blocked");
      data.set(key, value);
    },
    removeItem: (key: string) => {
      if (options.blocked) throw new Error("blocked");
      data.delete(key);
    },
  };
  const window: { BujoLog?: { remind: { store: Store } }; localStorage: typeof localStorage } = { localStorage };
  const context = vm.createContext({ window, String });
  for (const file of ["snooze.js", "store.js"]) {
    vm.runInContext(readFileSync(new URL(`../public/js/log/remind/${file}`, import.meta.url), "utf8"), context);
  }
  return { store: window.BujoLog!.remind.store, data };
}

test("both nudges show when nothing is stored", () => {
  const { store } = load();
  assert.equal(store.monthlyDue("2026-11-25"), true);
  assert.equal(store.futureDue("2026-11-25"), true);
});

test("the monthly nudge hides for the stored day and shows again the next day", () => {
  const { store } = load({ saved: { "bujo-remind-month": "2026-11-25" } });
  assert.equal(store.monthlyDue("2026-11-25"), false);
  assert.equal(store.monthlyDue("2026-11-26"), true);
});

test("the future nudge hides for the stored month, on any day of it, and shows again in the next month", () => {
  const { store } = load({ saved: { "bujo-remind-future": "2026-11" } });
  assert.equal(store.futureDue("2026-11-02"), false);
  assert.equal(store.futureDue("2026-11-30"), false);
  assert.equal(store.futureDue("2026-12-01"), true);
});

test("a dismissal is stored as the day or the month and hides the nudge", () => {
  const { store, data } = load();
  store.dismissMonthly("2026-11-25");
  store.dismissFuture("2026-11-25");
  assert.equal(data.get("bujo-remind-month"), "2026-11-25");
  assert.equal(data.get("bujo-remind-future"), "2026-11");
  assert.equal(store.monthlyDue("2026-11-25"), false);
  assert.equal(store.futureDue("2026-11-25"), false);
});

test("a snooze hides the future nudge even when this month was dismissed, until its day, then shows it once", () => {
  const { store, data } = load({ saved: { "bujo-remind-future": "2026-11" } });
  assert.equal(store.snoozeFuture("2026-11-25", "2026-11-28"), true);
  assert.equal(data.get("bujo-remind-future-snooze"), "2026-11-28");
  assert.equal(store.futureDue("2026-11-27"), false);
  assert.equal(store.futureDue("2026-11-28"), true);
  assert.equal(store.futureDue("2026-12-05"), true);
  store.shownFuture();
  assert.equal(data.has("bujo-remind-future-snooze"), false);
  assert.equal(store.futureDue("2026-11-28"), false, "the month was dismissed, the snooze is gone");
});

test("a monthly snooze hides the nudge until its day and is cleared when it shows", () => {
  const { store, data } = load();
  assert.equal(store.snoozeMonthly("2026-11-25", "2026-12-01"), true);
  assert.equal(data.get("bujo-remind-month"), "2026-11-25");
  assert.equal(store.monthlyDue("2026-11-30"), false);
  assert.equal(store.monthlyDue("2026-12-01"), true);
  store.shownMonthly();
  assert.equal(data.has("bujo-remind-month-snooze"), false);
  assert.equal(store.monthlyDue("2026-12-01"), true, "not dismissed that day");
});

test("a day outside the bounds is refused and stores nothing", () => {
  const { store, data } = load();
  assert.equal(store.snoozeFuture("2026-11-25", "2026-11-25"), false);
  assert.equal(store.snoozeMonthly("2026-11-25", "2027-03-01"), false);
  assert.equal(store.snoozeMonthly("2026-11-25", ""), false);
  assert.equal(data.size, 0);
});

test("a snooze beyond the maximum or no real day never holds the nudge back", () => {
  const { store } = load({ saved: { "bujo-remind-month-snooze": "2030-01-01", "bujo-remind-future-snooze": "soon" } });
  assert.equal(store.monthlyDue("2026-11-25"), true);
  assert.equal(store.futureDue("2026-11-25"), true);
});

test("blocked storage: snoozing and clearing never throw and nothing is snoozed", () => {
  const { store } = load({ blocked: true });
  assert.doesNotThrow(() => store.snoozeFuture("2026-11-25", "2026-12-01"));
  assert.doesNotThrow(() => store.snoozeMonthly("2026-11-25", "2026-12-01"));
  assert.doesNotThrow(() => store.shownFuture());
  assert.doesNotThrow(() => store.shownMonthly());
  assert.equal(store.futureDue("2026-11-25"), true);
  assert.equal(store.monthlyDue("2026-11-25"), true);
});

test("blocked storage never throws: the nudges simply show", () => {
  const { store } = load({ blocked: true });
  assert.doesNotThrow(() => store.dismissMonthly("2026-11-25"));
  assert.doesNotThrow(() => store.dismissFuture("2026-11-25"));
  assert.equal(store.monthlyDue("2026-11-25"), true);
  assert.equal(store.futureDue("2026-11-25"), true);
});
