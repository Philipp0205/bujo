import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { PUBLIC_DIR } from "../src/app.ts";

const read = (file: string) => fs.readFileSync(path.join(PUBLIC_DIR, file), "utf8");

/** The paths in the `shell` list of public/sw.js. */
function shellList(): string[] {
  const body = /shell:\s*\[([\s\S]*?)\n\s*\],/.exec(read("sw.js"))![1];
  return [...body.matchAll(/'([^']+)'/g)].map((match) => match[1]);
}

/** The /app-kit/, /js/ and /css/ files a page loads with a script or stylesheet tag. */
function loaded(page: string): string[] {
  const tags = [...read(page).matchAll(/<(?:script src|link rel="stylesheet" href)="(\/(?:app-kit|js|css)\/[^"]+)"/g)];
  return tags.map((match) => match[1]);
}

for (const page of ["index.html", "settings.html", "plugins.html"]) {
  test(`every app-kit, js and css file ${page} loads is in the sw shell list`, () => {
    const shell = new Set(shellList());
    const missing = loaded(page).filter((file) => !shell.has(file));
    assert.deepEqual(missing, []);
  });
}

test("the keyboard files and the update guard are loaded by the Inbox page and cached by the shell", () => {
  const shell = shellList();
  const index = loaded("index.html");
  for (const file of ["/app-kit/ak-keyboard.css", "/app-kit/ak-keyboard.js", "/css/keyboard.css", "/js/nav/keyboard.js", "/js/nav/update.js"]) {
    assert.ok(index.includes(file), `${file} is loaded by index.html`);
    assert.ok(shell.includes(file), `${file} is in the sw shell`);
  }
});

test("the settings page, which has fields, loads the keyboard files and the update guard, and the plugins page the guard", () => {
  const settings = loaded("settings.html");
  for (const file of ["/app-kit/ak-keyboard.css", "/app-kit/ak-keyboard.js", "/css/keyboard.css", "/js/nav/keyboard.js", "/js/nav/update.js"]) {
    assert.ok(settings.includes(file), `${file} is loaded by settings.html`);
  }
  assert.ok(loaded("plugins.html").includes("/js/nav/update.js"));
});

test("every page that registers the service worker also loads the update guard", () => {
  for (const page of ["index.html", "settings.html", "plugins.html"]) {
    assert.ok(read(page).includes("/js/nav/update.js"), `${page} loads update.js`);
  }
});
