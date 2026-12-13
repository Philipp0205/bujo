import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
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
  ["/api", "/v1"],
  ["/m", "cp\\b"],
  ["handle", "ApiV1"],
  ["handle", "Mcp"],
  ["Agent", "Token"],
  ["Bearer ", "bujo_"],
  ["bujo_", "\\.\\.\\."],
  ["Bujo", "Tokens"],
  ["Task", "Source"],
].map((parts) => parts.join(""));

test("no source, page, test or doc mentions the removed agent API", () => {
  const self = path.join("test", "no-agent-api.test.ts");
  const dbFile = path.join("src", "db.ts");
  const dropTest = path.join("test", "db-drop-agent-tokens.test.ts");
  const hits: string[] = [];
  for (const file of [...filesUnder("src"), ...filesUnder("public"), ...filesUnder("test"), ...filesUnder("docs")]) {
    if (file === self) continue;
    const text = fs.readFileSync(path.join(ROOT, file), "utf8");
    for (const word of FORBIDDEN) {
      if (new RegExp(word).test(text)) hits.push(`${file}: ${word}`);
    }
    if (/agent_tokens/.test(text) && file !== dbFile && file !== dropTest) hits.push(`${file}: agent_tokens`);
  }
  assert.deepEqual(hits, []);
});

test("the removed files do not exist", () => {
  for (const file of [
    "src/routes/v1.ts", "src/routes/mcp.ts", "src/routes/tokens.ts", "src/routes/scan.ts", "src/mcp/handler.ts", "src/api/tasks.ts",
    "src/accounts/agent-tokens.ts", "src/caldav/source.ts", "src/caldav/demo.ts", "src/scan/apply.ts",
    "public/js/tokens/section.js", ["public/js/", "plugins/first-party/agent-tokens.js"].join(""),
  ]) {
    assert.equal(fs.existsSync(path.join(ROOT, file)), false, file);
  }
});

test("v1, mcp, scan and token routes answer 404, with or without a session", async () => {
  await withApp(async ({ base }) => {
    const signed = await signUp(base);
    for (const p of ["/api/v1/tasks", "/api/v1/lists", "/mcp", "/api/scan", "/api/tokens"]) {
      for (const method of ["GET", "POST"]) {
        const body = method === "POST" ? {} : undefined;
        assert.equal((await api(base, method, p, { headers: signed.headers, body })).status, 404, `${method} ${p} signed in`);
        assert.equal((await api(base, method, p, { body })).status, 404, `${method} ${p} signed out`);
      }
    }
  });
});

test("a bearer header is ignored: a normal unauthenticated request, and a cookie still works", async () => {
  await withApp(async ({ base }) => {
    const signed = await signUp(base);
    const bearer = { authorization: "Bearer bujo_abc" };
    const range = "?from=2026-12-01&to=2026-12-14";
    const anon = await api(base, "GET", `/api/entries${range}`, { headers: bearer });
    assert.equal(anon.status, 401);
    assert.equal(anon.json.error, "sign in first");
    const both = await api(base, "GET", `/api/entries${range}`, { headers: { ...bearer, ...signed.headers } });
    assert.equal(both.status, 200);
  });
});

test("the app starts and runs with no sync service (CalDAV not set up)", async () => {
  await withApp(async ({ base }) => {
    const signed = await signUp(base);
    const made = await api(base, "POST", "/api/entries", { headers: signed.headers, body: { date: "2026-12-13", type: "task", title: "local only" } });
    assert.equal(made.status, 201);
    assert.equal(made.json.entry.sync, "local");
  });
});
