import assert from "node:assert/strict";
import test from "node:test";
import { demoSource } from "../src/caldav/source.ts";
import { createOcrClient } from "../src/scan/ocr-client.ts";
import { line, startFakeOcr } from "./fake-ocr.ts";
import { api, signUp, withApp, type Signed } from "./helpers.ts";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const TODAY = "2026-11-25";
const header = line("none", "25.11.2026");

type Moved = { date: string; migrations?: number };
type Item = { title: string; movedFrom?: Moved };

/** Runs a test against the app with a fake OCR service, signed in. */
async function withScan(fn: (base: string, signed: Signed, lines: (items: ReturnType<typeof line>[]) => Promise<Item[]>) => Promise<void>): Promise<void> {
  const ocr = await startFakeOcr([]);
  try {
    await withApp(demoSource(), async ({ base }) => {
      const signed = await signUp(base);
      const scan = async (items: ReturnType<typeof line>[]): Promise<Item[]> => {
        ocr.setLines(items);
        const response = await fetch(`${base}/api/log/scan`, { method: "POST", headers: { "content-type": "image/png", ...signed.headers }, body: new Uint8Array(PNG) });
        return (await response.json()).draft.items as Item[];
      };
      await fn(base, signed, scan);
    }, { ocr: createOcrClient(ocr.url, { timeoutMs: 1500 }) });
  } finally {
    await ocr.close();
  }
}

/** A task on a day, moved on through the API with the given traces (none for a plain move to tomorrow). */
async function seedMoved(base: string, signed: Signed, title: string, moves: Array<{ date: string; trace?: string }>): Promise<void> {
  const made = await api(base, "POST", "/api/entries", { body: { date: "2026-11-20", type: "task", title }, headers: signed.headers });
  for (const move of moves) {
    const patch = await api(base, "PATCH", `/api/entries/${made.json.entry.id}`, { body: move, headers: signed.headers });
    assert.equal(patch.status, 200);
  }
}

test("a carried task tells the review how often it was migrated before", async () => {
  await withScan(async (base, signed, scan) => {
    await seedMoved(base, signed, "Post abholen", [{ date: "2026-11-21", trace: "migrated" }, { date: "2026-11-22", trace: "migrated" }, { date: "2026-11-23", trace: "migrated" }]);
    const items = await scan([header, line("•", "Post abholen")]);
    assert.equal(items[0].movedFrom?.migrations, 3);
    assert.ok(TODAY > items[0].movedFrom!.date);
  });
});

test("scheduled and tomorrow moves count as zero migrations", async () => {
  await withScan(async (base, signed, scan) => {
    await seedMoved(base, signed, "Paket abgeben", [{ date: "2026-11-21", trace: "scheduled" }, { date: "2026-11-22" }]);
    await seedMoved(base, signed, "Brot kaufen", [{ date: "2026-11-21", trace: "migrated" }]);
    const items = await scan([header, line("•", "Paket abgeben"), line("•", "Brot kaufen")]);
    const byTitle = Object.fromEntries(items.map((item) => [item.title, item.movedFrom]));
    assert.equal(byTitle["Paket abgeben"]?.migrations ?? 0, 0);
    assert.equal(byTitle["Brot kaufen"]?.migrations, 1);
  });
});
