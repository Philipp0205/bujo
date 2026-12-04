import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";

/** Loads the pure markdown renderer into a sandbox and returns it. */
function load(): (text: string) => string {
  const window: Record<string, any> = {};
  const source = fs.readFileSync(path.join(import.meta.dirname, "..", "public", "js", "log", "note", "render.js"), "utf8");
  vm.runInNewContext(source, { window });
  return window.BujoLog.note.render;
}

const render = load();

test("render: escapes script tags and event handler markup", () => {
  const html = render("<script>alert(1)</script>\n<img src=x onerror=alert(1)>");
  assert.ok(!html.includes("<script"));
  assert.ok(!html.includes("<img"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes("&lt;img src=x onerror=alert(1)&gt;"));
});

test("render: unsafe link schemes never become hrefs, safe ones do", () => {
  for (const url of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,x", "vbscript:x", " java\tscript:alert(1)"]) {
    const html = render(`[click](${url.replace(/ /g, "")})`);
    assert.ok(!html.includes("href"), html);
    assert.ok(html.includes("click"));
  }
  assert.ok(render("[a](https://example.com/x?a=1&b=2)").includes('href="https://example.com/x?a=1&amp;b=2"'));
  assert.ok(render("[a](mailto:me@example.com)").includes('href="mailto:me@example.com"'));
  assert.ok(render("[a](/notes)").includes('href="/notes"'));
  assert.ok(render('[a](https://x.com/"onmouseover="y)').includes("&quot;"));
});

test("render: headings, bold, italic", () => {
  assert.equal(render("# Title"), '<h3 class="md-h1">Title</h3>');
  assert.equal(render("## Sub"), '<h4 class="md-h2">Sub</h4>');
  assert.equal(render("a **bold** and *italic* word"), "<p>a <strong>bold</strong> and <em>italic</em> word</p>");
  assert.ok(!render("2 * 3 * 4").includes("<em>"));
});

test("render: bullet, numbered and checkbox lists", () => {
  assert.equal(render("- one\n* two"), '<ul><li class="md-d0">one</li><li class="md-d0">two</li></ul>');
  assert.equal(render("1. a\n2. b"), '<ol><li class="md-d0">a</li><li class="md-d0">b</li></ol>');
  const tasks = render("- [ ] open\n- [x] done");
  assert.ok(tasks.includes('data-checked="false"'));
  assert.ok(tasks.includes('data-checked="true"'));
  assert.ok(render("- a\n  - b").includes('class="md-d1"'));
});

test("render: paragraphs and line breaks", () => {
  assert.equal(render("one\ntwo\n\nthree"), "<p>one<br>two</p><p>three</p>");
  assert.equal(render("text\n# H\nmore"), '<p>text</p><h3 class="md-h1">H</h3><p>more</p>');
  assert.equal(render(""), "");
});
