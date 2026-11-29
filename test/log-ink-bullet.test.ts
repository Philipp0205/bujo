import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

type Stroke = { d: string; width: number };
type Strokes = { viewBox: string; strokes: Stroke[] } | null;
type Model = {
  TYPES: string[];
  strokes: (type: string, seed: string) => Strokes;
  kindOf: (entry: { type: string; agent?: boolean }) => string;
  fieldsOf: (kind: string) => { type: string; agent?: boolean };
};

/** The browser files, loaded the way a page loads them: scripts that hang themselves on window.BujoLog. */
function loadModel(): Model {
  const window: { BujoLog?: { ink: { bulletModel: Model } } } = {};
  for (const file of ["scan/scribble.js", "ink/bullet-model.js"]) {
    vm.runInNewContext(readFileSync(new URL(`../public/js/log/${file}`, import.meta.url), "utf8"), { window, Math, Object, String });
  }
  return window.BujoLog!.ink.bulletModel;
}

const model = loadModel();

test("every bullet type has strokes", () => {
  assert.deepEqual([...model.TYPES].sort(), ["agent", "dropped", "done", "event", "migrated", "note", "scheduled", "task"].sort());
  for (const type of model.TYPES) {
    const result = model.strokes(type, "abc")!;
    assert.ok(result.strokes.length >= 1, type);
    for (const stroke of result.strokes) assert.match(stroke.d, /^M/);
  }
});

test("the x and the chevrons are drawn in two strokes, the rest in one or two", () => {
  assert.equal(model.strokes("done", "a")!.strokes.length, 2);
  assert.equal(model.strokes("migrated", "a")!.strokes.length, 2);
  assert.equal(model.strokes("scheduled", "a")!.strokes.length, 2);
  assert.equal(model.strokes("event", "a")!.strokes.length, 1);
});

test("the same type and seed give the same strokes", () => {
  for (const type of model.TYPES) assert.deepEqual(model.strokes(type, "id-1"), model.strokes(type, "id-1"));
});

test("a different seed wobbles differently", () => {
  for (const type of model.TYPES) assert.notDeepEqual(model.strokes(type, "id-1"), model.strokes(type, "id-2"), type);
});

test("stroke widths stay within a pen's range", () => {
  for (const type of model.TYPES) {
    for (const stroke of model.strokes(type, "w")!.strokes) assert.ok(stroke.width >= 1 && stroke.width <= 4.2, `${type} ${stroke.width}`);
  }
});

test("the dropped bullet is a dot with one diagonal slash through its middle", () => {
  for (const seed of ["a", "b", "c"]) {
    const { strokes } = model.strokes("dropped", seed)!;
    assert.equal(strokes.length, 2);
    const [slash] = strokes.slice(1).map((stroke) => stroke.d.match(/-?\d+(\.\d+)?/g)!.map(Number));
    const xs = slash.filter((_, index) => index % 2 === 0);
    const ys = slash.filter((_, index) => index % 2 === 1);
    assert.ok(Math.abs((Math.min(...xs) + Math.max(...xs)) / 2 - 8) < 0.7, "centred across");
    assert.ok(Math.abs((Math.min(...ys) + Math.max(...ys)) / 2 - 8) < 0.7, "centred down");
    assert.ok(xs[0] < xs[xs.length - 1] && ys[0] > ys[ys.length - 1], "runs from lower left to upper right");
  }
});

test("an unknown type has no bullet", () => {
  assert.equal(model.strokes("nope", "a"), null);
});

test("the agent ^ is two strokes that meet at the top, stable per seed and unlike the task dot or the moved >", () => {
  const { strokes } = model.strokes("agent", "id-1")!;
  assert.equal(strokes.length, 2);
  assert.deepEqual(model.strokes("agent", "id-1"), model.strokes("agent", "id-1"));
  assert.notDeepEqual(model.strokes("agent", "id-1"), model.strokes("task", "id-1"));
  assert.notDeepEqual(model.strokes("agent", "id-1"), model.strokes("migrated", "id-1"));
  const [left, right] = strokes.map((stroke) => stroke.d.match(/-?\d+(\.\d+)?/g)!.map(Number));
  const leftEnd = left.slice(-2);
  const rightStart = right.slice(0, 2);
  assert.ok(Math.abs(leftEnd[0] - rightStart[0]) < 1 && Math.abs(leftEnd[1] - rightStart[1]) < 1, "the strokes meet");
  assert.ok(leftEnd[1] < left[1] && rightStart[1] < right.slice(-1)[0], "the meeting point is the top");
});

test("kindOf shows the ^ only on an open agent task, fieldsOf maps a pick back to type and flag", () => {
  assert.equal(model.kindOf({ type: "task", agent: true }), "agent");
  assert.equal(model.kindOf({ type: "task", agent: false }), "task");
  assert.equal(model.kindOf({ type: "task" }), "task");
  for (const type of ["done", "migrated", "scheduled", "dropped"]) assert.equal(model.kindOf({ type, agent: true }), type);
  assert.deepEqual({ ...model.fieldsOf("agent") }, { type: "task", agent: true });
  assert.deepEqual({ ...model.fieldsOf("task") }, { type: "task", agent: false });
  assert.deepEqual({ ...model.fieldsOf("done") }, { type: "done" });
});
