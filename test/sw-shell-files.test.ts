import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { PUBLIC_DIR } from "../src/app.ts";

/** The paths in the `shell` list of public/sw.js, without a query string. */
function shellPaths(): string[] {
  const source = fs.readFileSync(path.join(PUBLIC_DIR, "sw.js"), "utf8");
  const body = /shell:\s*\[([\s\S]*?)\n\s*\],/.exec(source)![1];
  return [...body.matchAll(/'([^']+)'/g)].map((match) => match[1].split("?")[0]);
}

test("every entry of the sw shell list is a file under public/", () => {
  const missing = shellPaths().filter((entry) => !fs.statSync(path.join(PUBLIC_DIR, entry), { throwIfNoEntry: false })?.isFile());
  assert.deepEqual(missing, []);
});
