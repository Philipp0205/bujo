import assert from "node:assert/strict";
import test from "node:test";
import { CalDavClient, CalDavError } from "../src/caldav/client.ts";
import { buildNewTodo, editTodo, escapeText, foldLine, parseVTodos } from "../src/caldav/ics.ts";
import { LIST_PATHS, PASSWORD, startFakeCalDav, USER } from "./fake-caldav.ts";

const NOW = Date.UTC(2026, 10, 20, 12, 30, 45);

const unfolded = (ics: string) => ics.replace(/\r\n[ \t]/g, "");

test("buildNewTodo writes a folded, escaped VTODO with CRLF, DATE due and no DTSTART", () => {
  const ics = buildNewTodo(
    {
      uid: "u-1",
      summary: "Gutachten lesen, kommentieren; abgeben und danach noch einen sehr langen Satz mit Umlauten: äöü ß",
      description: "Zeile eins\nZeile zwei, mit Komma",
      due: "2026-12-01",
      priority: 1,
      categories: ["Arbeit, intern", "Büro"],
    },
    NOW,
  );
  assert.ok(ics.endsWith("\r\n"));
  assert.ok(!/[^\r]\n/.test(ics), "every line break is CRLF");
  for (const line of ics.split("\r\n")) assert.ok(Buffer.byteLength(line) <= 75, `line too long: ${line}`);
  const text = unfolded(ics);
  for (const expected of [
    "UID:u-1",
    "DTSTAMP:20261120T123045Z",
    "CREATED:20261120T123045Z",
    "LAST-MODIFIED:20261120T123045Z",
    "STATUS:NEEDS-ACTION",
    "PRIORITY:1",
    "DUE;VALUE=DATE:20261201",
    "CATEGORIES:Arbeit\\, intern,Büro",
    "DESCRIPTION:Zeile eins\\nZeile zwei\\, mit Komma",
  ]) {
    assert.ok(text.includes(expected), `missing ${expected}`);
  }
  assert.ok(!/DTSTART/i.test(ics));
  const [todo] = parseVTodos(ics);
  assert.equal(todo.summary, "Gutachten lesen, kommentieren; abgeben und danach noch einen sehr langen Satz mit Umlauten: äöü ß");
  assert.equal(todo.description, "Zeile eins\nZeile zwei, mit Komma");
  assert.deepEqual(todo.categories, ["Arbeit, intern", "Büro"]);
  assert.equal(todo.due?.date, "2026-12-01");
  assert.equal(todo.priority, 1);
});

test("foldLine never splits a multi-byte character and unfolding gives the line back", () => {
  const line = `SUMMARY:${"ä".repeat(100)}`;
  const folded = foldLine(line);
  assert.ok(folded.length > 1);
  for (const part of folded) assert.ok(Buffer.byteLength(part) <= 75);
  assert.equal(folded.join("\r\n").replace(/\r\n /g, ""), line);
  assert.equal(escapeText("a,b;c\\d\ne"), "a\\,b\\;c\\\\d\\ne");
});

test("editTodo keeps unknown props, a nested VALARM, a TZID DUE and the folding of untouched lines", () => {
  const original = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "BEGIN:VTODO",
    "UID:e-1",
    "SUMMARY:Alt",
    "DESCRIPTION:Eine lange Beschreibung, die in der Datei umgebrochen wurde und dabei ein",
    " e Folgezeile hat.",
    "DUE;TZID=Europe/Berlin:20261124T093000",
    "DTSTART;TZID=Europe/Berlin:20261120T090000",
    "RELATED-TO:parent-1",
    "X-CUSTOM;X-PARAM=1:keep me",
    "SEQUENCE:4",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "TRIGGER:-PT15M",
    "END:VALARM",
    "END:VTODO",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
  const { ics, changed } = editTodo(original, "e-1", { summary: "Neu, mit Komma", priority: 5 }, NOW);
  assert.ok(changed);
  for (const kept of [
    "DESCRIPTION:Eine lange Beschreibung, die in der Datei umgebrochen wurde und dabei ein\r\n e Folgezeile hat.",
    "DUE;TZID=Europe/Berlin:20261124T093000",
    "DTSTART;TZID=Europe/Berlin:20261120T090000",
    "RELATED-TO:parent-1",
    "X-CUSTOM;X-PARAM=1:keep me",
    "BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-PT15M\r\nEND:VALARM",
  ]) {
    assert.ok(ics.includes(kept), `lost: ${kept}`);
  }
  assert.ok(ics.includes("SUMMARY:Neu\\, mit Komma"));
  assert.ok(ics.includes("PRIORITY:5"));
  assert.ok(ics.includes("LAST-MODIFIED:20261120T123045Z"));
  assert.ok(ics.includes("DTSTAMP:20261120T123045Z"));
  assert.ok(ics.includes("SEQUENCE:5"));
  assert.equal(ics.match(/SEQUENCE/g)?.length, 1);
  // New properties sit before the VALARM block, not inside it.
  assert.ok(ics.indexOf("PRIORITY:5") < ics.indexOf("BEGIN:VALARM"));
  assert.ok(!ics.includes("DTSTART:"), "no DTSTART is added");
  // The same date leaves the TZID line alone, a new date replaces it with a DATE value.
  assert.ok(editTodo(original, "e-1", { due: "2026-11-24", summary: "Neu" }, NOW).ics.includes("DUE;TZID=Europe/Berlin:20261124T093000"));
  assert.ok(editTodo(original, "e-1", { due: "2026-11-25" }, NOW).ics.includes("DUE;VALUE=DATE:20261125"));
  // A patch that changes nothing returns the text as it came.
  const noop = editTodo(original, "e-1", { summary: "Alt", priority: null }, NOW);
  assert.equal(noop.changed, false);
  assert.equal(noop.ics, original);
});

test("editTodo someday adds or removes only that tag", () => {
  const base = buildNewTodo({ uid: "s-1", summary: "x", categories: ["Haushalt"] }, NOW);
  const added = editTodo(base, "s-1", { someday: true }, NOW).ics;
  assert.deepEqual(parseVTodos(added)[0].categories, ["Haushalt", "someday"]);
  const removed = editTodo(added, "s-1", { someday: false }, NOW).ics;
  assert.deepEqual(parseVTodos(removed)[0].categories, ["Haushalt"]);
  assert.equal(editTodo(base, "s-1", { someday: false }, NOW).changed, false);
});

test("buildNewTodo cancel writes STATUS:CANCELLED, and editTodo cancel turns a finished task into a cancelled one", () => {
  const fresh = buildNewTodo({ uid: "c-1", summary: "x", cancel: true }, NOW);
  assert.equal(parseVTodos(fresh)[0].status, "CANCELLED");
  assert.equal(fresh.includes("COMPLETED"), false);
  const done = editTodo(buildNewTodo({ uid: "c-2", summary: "x" }, NOW), "c-2", { complete: true }, NOW).ics;
  const cancelled = editTodo(done, "c-2", { cancel: true }, NOW + 1000);
  assert.equal(cancelled.changed, true);
  assert.equal(parseVTodos(cancelled.ics)[0].status, "CANCELLED");
  assert.equal(/COMPLETED:|PERCENT-COMPLETE/.test(cancelled.ics), false);
  assert.equal(editTodo(cancelled.ics, "c-2", { cancel: true }, NOW + 2000).changed, false);
});

test("the client PUTs a new object with If-None-Match: * and cannot overwrite one that exists", async () => {
  const fake = await startFakeCalDav();
  try {
    const client = new CalDavClient({ base: fake.base, user: USER, password: PASSWORD });
    const ics = buildNewTodo({ uid: "new-uid-1", summary: "Zahnarzt, Kontrolle; später" }, NOW);
    await client.putNew(LIST_PATHS.Aufgaben, "new-uid-1", ics);
    const put = fake.requests.find((request) => request.method === "PUT")!;
    assert.equal(put.url, `${LIST_PATHS.Aufgaben}new-uid-1.ics`);
    assert.equal(put.ifNoneMatch, "*");
    assert.equal(put.ifMatch, undefined);
    // The fixture file is gutachten.ics, so this uid names an existing resource: 412.
    await assert.rejects(client.putNew(LIST_PATHS.Aufgaben, "gutachten", ics), (error: unknown) => error instanceof CalDavError && error.status === 412);
    assert.ok(!fake.read(LIST_PATHS.Aufgaben, "gutachten.ics")!.includes("Zahnarzt, Kontrolle"));
  } finally {
    await fake.close();
  }
});

test("a PUT of a changed object carries If-Match, and a stale ETag is a 412 that overwrites nothing", async () => {
  const fake = await startFakeCalDav();
  try {
    const client = new CalDavClient({ base: fake.base, user: USER, password: PASSWORD });
    const href = `${LIST_PATHS.Aufgaben}termin.ics`;
    const current = await client.getResource(href);
    const edited = editTodo(current.text, "fx-termin", { summary: "Zahnarzt anrufen, morgen" }, NOW);
    await client.putExisting(href, edited.ics, current.etag!);
    const put = fake.requests.find((request) => request.method === "PUT")!;
    assert.equal(put.ifMatch, current.etag);
    assert.equal(put.ifNoneMatch, undefined);
    // The same ETag is now stale.
    await assert.rejects(client.putExisting(href, edited.ics.replace("morgen", "übermorgen"), current.etag!), (error: unknown) => error instanceof CalDavError && error.status === 412);
    assert.ok(!fake.read(LIST_PATHS.Aufgaben, "termin.ics")!.includes("übermorgen"));
  } finally {
    await fake.close();
  }
});

test("the client refuses a PUT without an ETag, and a write session never sends DELETE or anything but PUT after reads", async () => {
  const fake = await startFakeCalDav();
  try {
    const client = new CalDavClient({ base: fake.base, user: USER, password: PASSWORD });
    const href = `${LIST_PATHS.Arbeit}bericht.ics`;
    const current = await client.getResource(href);
    await client.putExisting(href, editTodo(current.text, "fx-bericht", { complete: true }, NOW).ics, current.etag!);
    const methods = new Set(fake.requests.map((request) => request.method));
    assert.deepEqual([...methods].sort(), ["GET", "PUT"]);
    for (const request of fake.requests.filter((item) => item.method === "PUT")) assert.ok(request.ifMatch !== undefined || request.ifNoneMatch === "*");
  } finally {
    await fake.close();
  }
  const offline = new CalDavClient({ base: "http://127.0.0.1:1", user: USER, password: PASSWORD });
  await assert.rejects(offline.putExisting("/x/y.ics", "BEGIN:VCALENDAR", ""), /ETag/);
});

