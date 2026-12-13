import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const ROOT = new URL("..", import.meta.url).pathname;
const SKIP = new Set(["node_modules", "app-kit", ".git", "test-results", "playwright-report"]);
const SELF = path.join(ROOT, "test", "no-plugins.test.ts");
const TEXT = /\.(ts|js|html|css|json|md|sh|webmanifest)$/;

/** Every text file under a folder, without the vendored app-kit dirs. */
function files(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return SKIP.has(entry.name) ? [] : files(full);
    return TEXT.test(entry.name) && full !== SELF ? [full] : [];
  });
}

test("the plugin system is gone: no files of it exist", () => {
  for (const gone of ["public/plugins.html", "public/js/plugins", "src/plugins", "docs/plugins.md"]) {
    assert.equal(fs.existsSync(path.join(ROOT, gone)), false, gone);
  }
});

test("nothing refers to the removed plugin registry or its files", () => {
  const banned = ["BujoPlugins", "serverRegistry", "/js/plugins/"];
  const checked = ["public", "src", "test", "docs"].flatMap((dir) => files(path.join(ROOT, dir)));
  const hits = checked.filter((file) => banned.some((word) => fs.readFileSync(file, "utf8").includes(word)));
  assert.deepEqual(hits.map((file) => path.relative(ROOT, file)), []);
});
