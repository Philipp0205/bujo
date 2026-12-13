import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { loadCalDavConfig } from "../src/caldav/config.ts";
import { openDb } from "../src/db.ts";
import { loadSyncConfig } from "../src/sync/config.ts";
import { createSyncService } from "../src/sync/service.ts";
import { LIST_PATHS, startFakeCalDav, syncEnv } from "./fake-caldav.ts";
import { api, signUp, withApp } from "./helpers.ts";

const ROOT = path.resolve(import.meta.dirname, "..");

/** Every text file under a folder, skipping the vendored kit. */
function filesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "app-kit" && entry.name !== "node_modules") out.push(...filesUnder(rel));
    } else if (/\.(ts|js|html|css|json|md|webmanifest)$/.test(entry.name)) out.push(rel);
  }
  return out;
}

// Built from parts so this file does not match itself.
const FORBIDDEN = [
  ["VE", "VENT"],
  ["ve", "vent"],
  ["BUJO_CALDAV_", "EVENT_CALENDAR"],
  ["bujo-test", "-cal"],
  ["event", "Calendar"],
  ["query", "Events"],
  ["event", "WriteRefusal"],
  ["EVENT_", "CALENDAR"],
].map((parts) => parts.join(""));

test("no source, page, test or doc mentions the removed event sync", () => {
  const exempt = new Set([
    path.join("test", "no-event-sync.test.ts"),
    path.join("public", "whats-new.json"),
    path.join("src", "db.ts"),
    path.join("test", "db-drop-event-links.test.ts"),
  ]);
  const hits: string[] = [];
  for (const file of [...filesUnder("src"), ...filesUnder("public"), ...filesUnder("test"), ...filesUnder("docs"), "README.md"]) {
    if (exempt.has(file)) continue;
    const text = fs.readFileSync(path.join(ROOT, file), "utf8");
    for (const word of FORBIDDEN) if (text.includes(word)) hits.push(`${file}: ${word}`);
  }
  assert.deepEqual(hits, []);
});

test("the removed files do not exist", () => {
  for (const file of ["src/caldav/vevent.ts", "src/sync/startup.ts", "test/vevent.test.ts", "test/sync-event.test.ts"]) {
    assert.equal(fs.existsSync(path.join(ROOT, file)), false, file);
  }
});

test("an event entry stays local and sends nothing, a task still syncs to bujo-test", async () => {
  const fake = await startFakeCalDav();
  const db = openDb(":memory:");
  const service = createSyncService({ db, caldav: loadCalDavConfig(syncEnv(fake))!, sync: { listName: "bujo-test", live: false }, log: () => undefined });
  try {
    await withApp(async ({ base }) => {
      const signed = await signUp(base);
      const body = { date: "2026-12-13", title: "Zahnarzt", tags: ["Arzt"], time: "10:00" };
      const event = await api(base, "POST", "/api/entries", { headers: signed.headers, body: { ...body, type: "event" } });
      assert.equal(event.status, 201);
      await service.idle();
      assert.equal(fake.requests.length, 0, "an event sends no request at all");
      const listed = await api(base, "GET", "/api/entries?from=2026-12-01&to=2026-12-31", { headers: signed.headers });
      assert.equal(listed.json.entries.find((e: { id: string }) => e.id === event.json.entry.id).sync, "local");

      const task = await api(base, "POST", "/api/entries", { headers: signed.headers, body: { date: "2026-12-13", type: "task", title: "Brot" } });
      await service.idle();
      const after = await api(base, "GET", "/api/entries?from=2026-12-01&to=2026-12-31", { headers: signed.headers });
      assert.equal(after.json.entries.find((e: { id: string }) => e.id === task.json.entry.id).sync, "synced");
      const box = LIST_PATHS["bujo-test"];
      assert.equal(fake.names(box).length, 1);
      assert.ok(fake.read(box, fake.names(box)[0])!.includes("BEGIN:VTODO"));
      assert.ok(fake.requests.some((r) => r.method === "PUT"));
    }, { db, sync: service });
  } finally {
    await service.idle();
    await fake.close();
  }
});

test("setting the old event calendar variable has no effect", () => {
  const config = loadSyncConfig({ [["BUJO_CALDAV_", "EVENT_CALENDAR"].join("")]: "x=/dav/calendars/test/x/" });
  assert.deepEqual(config, { listName: "bujo-test", live: false });
});
