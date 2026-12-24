import assert from "node:assert/strict";
import test from "node:test";
import { createOcrClient } from "../src/scan/ocr-client.ts";
import { line, startFakeOcr, type FakeOcr } from "./fake-ocr.ts";
import { api, signUp, withApp, type Signed } from "./helpers.ts";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const YESTERDAY = "2026-11-19";
const TODAY = "2026-11-20";

type Ctx = { base: string; ocr: FakeOcr; signed: Signed };
type Item = { id: string; type: string; title: string; tags: string[]; time: string | null; include: boolean };

/** The app with the fake OCR. Nothing here reaches a real list. */
async function withScan(fn: (ctx: Ctx) => Promise<void>): Promise<void> {
  const ocr = await startFakeOcr([]);
  try {
    await withApp(async ({ base }) => {
      await fn({ base, ocr, signed: await signUp(base) });
    }, { ocr: createOcrClient(ocr.url, { timeoutMs: 1500 }) });
  } finally {
    await ocr.close();
  }
}

/** The sticky note's lines as the app lists them: everything in the range that is not on paper yet. */
const unwritten = async (ctx: Ctx) =>
  ((await api(ctx.base, "GET", `/api/entries?from=${YESTERDAY}&to=${TODAY}&onPaper=0`, { headers: ctx.signed.headers })).json.entries as Array<{ title: string }>).map((e) => e.title);

const jot = (ctx: Ctx, date: string, title: string) =>
  api(ctx.base, "POST", "/api/entries", { body: { date, type: "task", title }, headers: ctx.signed.headers });

test("a scan applied to today's page marks the sticky note lines it finds as written, from today and from yesterday", async () => {
  await withScan(async (ctx) => {
    await jot(ctx, YESTERDAY, "Pick up parcel");
    await jot(ctx, TODAY, "Call mum");
    await jot(ctx, TODAY, "Order printer paper");
    assert.deepEqual((await unwritten(ctx)).sort(), ["Call mum", "Order printer paper", "Pick up parcel"]);

    ctx.ocr.setLines([line("none", "20.11.2026"), line("•", "Pick up parcel"), line("•", "Call mum")]);
    const response = await fetch(`${ctx.base}/api/log/scan`, { method: "POST", headers: { "content-type": "image/png", ...ctx.signed.headers }, body: new Uint8Array(PNG) });
    const draft = (await response.json()).draft as { id: string; items: Item[] };
    const items = draft.items.map((i) => ({ id: i.id, type: i.type, title: i.title, tags: i.tags, time: i.time, include: i.include }));
    const applied = await api(ctx.base, "POST", `/api/log/scan/${draft.id}/apply`, { body: { date: TODAY, items }, headers: ctx.signed.headers });
    assert.equal(applied.status, 200);

    assert.deepEqual(await unwritten(ctx), ["Order printer paper"], "only the line the page does not show stays on the note");
  });
});
