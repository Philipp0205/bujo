import assert from "node:assert/strict";
import test from "node:test";
import { loadCalDavConfig } from "../src/caldav/config.ts";
import { caldavSource, demoSource } from "../src/caldav/source.ts";
import { fakeEnv, PASSWORD, startFakeCalDav } from "./fake-caldav.ts";
import { api, signUp, withApp } from "./helpers.ts";

test("GET /healthz answers ok without signing in", async () => {
  await withApp(demoSource(), async ({ base }) => {
    const response = await fetch(`${base}/healthz`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true });
    assert.equal((await fetch(`${base}/healthz`, { method: "POST" })).status, 405);
  });
});

test("pages: signed out goes to sign-up first, then sign-in; signed in gets the app", async () => {
  await withApp(demoSource(), async ({ base }) => {
    const first = await api(base, "GET", "/");
    assert.equal(first.status, 302);
    assert.equal(first.response.headers.get("location"), "/signup");
    assert.equal(first.response.headers.get("cache-control"), "no-store");
    assert.equal((await api(base, "GET", "/signin")).response.headers.get("location"), "/signup");
    assert.equal((await fetch(`${base}/signup`)).status, 200);

    const { headers } = await signUp(base);
    const signedOut = await api(base, "GET", "/");
    assert.equal(signedOut.response.headers.get("location"), "/signin");
    assert.equal((await api(base, "GET", "/settings")).response.headers.get("location"), "/signin");
    assert.equal((await api(base, "GET", "/plugins")).response.headers.get("location"), "/signin");
    assert.equal((await api(base, "GET", "/plugins.html")).response.headers.get("location"), "/signin");
    for (const path of ["/open", "/journal"]) assert.equal((await api(base, "GET", path)).response.headers.get("location"), "/signin");
    assert.equal((await api(base, "GET", "/signup")).response.headers.get("location"), "/signin");
    assert.equal((await fetch(`${base}/signin`)).status, 200);
    assert.equal((await fetch(`${base}/lost`)).status, 200);
    assert.equal((await fetch(`${base}/verify`)).status, 200);
    assert.equal((await fetch(`${base}/recover`)).status, 200);

    const page = await fetch(`${base}/`, { headers });
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-type") ?? "", /text\/html/);
    assert.match(page.headers.get("content-security-policy") ?? "", /default-src 'self'/);
    assert.match(await page.text(), /bujo/);
    assert.equal((await fetch(`${base}/settings`, { headers })).status, 200);
    assert.equal((await fetch(`${base}/plugins`, { headers })).status, 200);
    assert.equal((await fetch(`${base}/plugins.html`, { headers })).status, 200);
    for (const path of ["/open", "/journal"]) assert.equal((await fetch(`${base}${path}`, { headers })).status, 200);
    assert.equal((await fetch(`${base}/notes`, { headers })).status, 404);
    assert.equal((await fetch(`${base}/backlog`, { headers })).status, 404);
    // A signed-in person is sent away from the sign-in pages.
    assert.equal((await api(base, "GET", "/signin", { headers })).response.headers.get("location"), "/");
  });
});

test("static files: the kit, the manifest and a 404 for a missing file", async () => {
  await withApp(demoSource(), async ({ base }) => {
    assert.equal((await fetch(`${base}/app-kit/ak-tokens.css`)).status, 200);
    const manifest = await fetch(`${base}/manifest.webmanifest?v=1`);
    assert.equal(manifest.status, 200);
    assert.match(manifest.headers.get("content-type") ?? "", /manifest\+json/);
    assert.equal((await fetch(`${base}/nope.js`)).status, 404);
    assert.equal((await fetch(`${base}/nope`)).status, 404);
    assert.equal((await fetch(`${base}/api/nope`)).status, 404);
  });
});
