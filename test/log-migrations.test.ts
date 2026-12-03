import assert from "node:assert/strict";
import test from "node:test";
import { demoSource } from "../src/caldav/source.ts";
import { api, signUp, withApp } from "./helpers.ts";

type Listed = { id: string; title: string; migrations?: number };

/** Creates a task on a day through the API and answers its id. */
async function create(base: string, headers: Record<string, string>, title: string): Promise<string> {
  const made = await api(base, "POST", "/api/entries", { body: { date: "2026-11-10", type: "task", title }, headers });
  return made.json.entry.id as string;
}

/** Moves a task to a day through the API with the given trace (none for a plain move). */
async function move(base: string, headers: Record<string, string>, id: string, date: string, trace?: string): Promise<void> {
  const patch = await api(base, "PATCH", `/api/entries/${id}`, { body: trace ? { date, trace } : { date }, headers });
  assert.equal(patch.status, 200);
}

/** How many times each title was migrated, in the range list and in the open-before list. */
async function counts(base: string, headers: Record<string, string>): Promise<{ range: Record<string, number>; open: Record<string, number> }> {
  const range = await api(base, "GET", "/api/entries?from=2026-11-01&to=2026-11-30", { headers });
  const open = await api(base, "GET", "/api/entries?openBefore=2026-11-30", { headers });
  const tally = (list: Listed[]) => Object.fromEntries(list.map((entry) => [entry.title, entry.migrations ?? 0]));
  return { range: tally(range.json.entries), open: tally(open.json.entries) };
}

test("an entry reports how many times it was migrated, in the range list and the open-before list", async () => {
  await withApp(demoSource(), async ({ base }) => {
    const { headers } = await signUp(base);
    const twice = await create(base, headers, "twice");
    await move(base, headers, twice, "2026-11-15", "migrated");
    await move(base, headers, twice, "2026-11-20", "migrated");
    await create(base, headers, "never");
    const planned = await create(base, headers, "planned");
    await move(base, headers, planned, "2026-11-16", "scheduled");
    const tomorrow = await create(base, headers, "tomorrow");
    await move(base, headers, tomorrow, "2026-11-11");

    const seen = await counts(base, headers);
    assert.equal(seen.range.twice, 2);
    assert.equal(seen.open.twice, 2);
    assert.equal(seen.range.never, 0);
    assert.equal(seen.open.never, 0);
    assert.equal(seen.range.planned, 0);
    assert.equal(seen.open.planned, 0);
    assert.equal(seen.range.tomorrow, 0);
    assert.equal(seen.open.tomorrow, 0);
  });
});
