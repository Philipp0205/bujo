import assert from "node:assert/strict";
import test from "node:test";
import { createOcrClient } from "../src/scan/ocr-client.ts";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

/** A fetch that records the headers it was called with and answers an empty page. */
function recorder() {
  const seen: Headers[] = [];
  const fetcher = (async (_url: string, init: RequestInit) => {
    seen.push(new Headers(init.headers));
    return new Response(JSON.stringify({ lines: [], width: 1, height: 1, ms: 1 }), { status: 200 });
  }) as unknown as typeof fetch;
  return { seen, fetcher };
}

test("the OCR client sends the token as a bearer header when one is set", async () => {
  const { seen, fetcher } = recorder();
  await createOcrClient("http://ocr.invalid", { fetch: fetcher, token: "test-token" })(PNG, "image/png");
  assert.equal(seen[0]?.get("authorization"), "Bearer test-token");
});

test("the OCR client sends no Authorization header when the token is unset or blank", async () => {
  for (const token of [undefined, "", "  "]) {
    const { seen, fetcher } = recorder();
    await createOcrClient("http://ocr.invalid", { fetch: fetcher, token })(PNG, "image/png");
    assert.equal(seen[0]?.has("authorization"), false, `token ${JSON.stringify(token)}`);
  }
});
