import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { camera, sliceBasis } from "../../src/engine/camera.mjs";
import { createRenderer } from "../../src/engine/webgl.mjs";
import {
  migrateProject,
  packSession,
  unpackSession,
} from "../../src/app/project.mjs";
import * as h from "../../src/app/history.mjs";
const source = readFileSync(
  new URL("../../src/app/runtime.ts", import.meta.url),
  "utf8",
);
const js = ts.transpileModule(source, {
  compilerOptions: {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
  },
}).outputText;
const { ProjectState, PreviewTasks, ToolManager, modeLabel } = await import(
  "data:text/javascript;base64," + Buffer.from(js).toString("base64")
);
test("oblique basis stays orthonormal", () => {
  for (const angles of [
    [0, 0, 0],
    [45, -90, 0],
    [13, 35, 140],
  ]) {
    const b = sliceBasis(angles);
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++)
        assert(
          Math.abs(
            b[i].reduce((sum, x, k) => sum + x * b[j][k], 0) - Number(i === j),
          ) < 1e-12,
        );
  }
});
test("ROI projection respects physical scale and pan", () => {
  const v = { pan: [5, -4], zoom: 3 };
  const c = camera(v, 800, 600, [2, 4, 6], [8, 16, 20], [1, 2, 4], 0, 0);
  assert.deepEqual(c.proj([5, 10, 13]), [405, 296, 0]);
  assert.equal(c.proj([6, 10, 13])[0], 408);
  assert.equal(c.proj([5, 10, 14])[1], 284);
});
function device(valid = true) {
  const deleted = [];
  const gl = {
    createProgram: () => 1,
    createShader: () => 2,
    createTexture: () => 3,
    createBuffer: () => 4,
    getShaderParameter: () => valid,
    getShaderInfoLog: () => "bad shader",
    getProgramParameter: () => true,
    isContextLost: () => false,
    getExtension: () => null,
  };
  for (const op of [
    "useProgram",
    "compileShader",
    "attachShader",
    "shaderSource",
    "linkProgram",
  ])
    gl[op] = () => {};
  for (const kind of ["Shader", "Program", "Texture", "Buffer"])
    gl["delete" + kind] = () => deleted.push(kind);
  return { canvas: { getContext: () => gl }, deleted };
}
test("WebGL disposal is idempotent and scoped to the owning renderer", () => {
  const a = device(),
    b = device();
  const render = createRenderer(a, ({ buffer, texture }) => {
    buffer();
    texture();
    return () => 7;
  });
  const other = createRenderer(b, () => () => 8);
  assert.equal(render(), 7);
  render.dispose();
  render.dispose();
  assert.deepEqual(a.deleted, [
    "Shader",
    "Shader",
    "Texture",
    "Buffer",
    "Program",
  ]);
  assert.equal(render(), null);
  assert.equal(other(), 8);
  other.dispose();
});
test("shader compilation failure cleans up program and shader", () => {
  const a = device(false);
  assert.throws(() => createRenderer(a, () => {}), /bad shader/);
  assert.deepEqual(a.deleted, ["Shader", "Program"]);
});
test("context restoration invalidates only the lost view", () => {
  const a = device(),
    events = [];
  createRenderer({ ...a, onState: (v) => events.push(v) }, () => () => true);
  a.canvas.onwebglcontextlost({ preventDefault() {} });
  a.canvas.onwebglcontextrestored();
  assert.deepEqual(events, [null, undefined]);
});
test("preview scheduler limits concurrent work, cancels queued work and evicts oversized stacks", async () => {
  const tasks = new PreviewTasks(4096),
    controller = tasks.begin();
  let release;
  const gate = new Promise((r) => (release = r)),
    ran = [];
  const q = tasks.queue(
    controller.signal,
    (x) => x,
    async (x) => {
      ran.push(x);
      await gate;
    },
  );
  q.add(1);
  q.add(2);
  q.add(3);
  await Promise.resolve();
  assert.deepEqual(ran, [1, 2]);
  tasks.begin();
  release();
  await q.drain();
  assert.deepEqual(ran, [1, 2]);
  const tile = { stack: { bytes: 2049 } };
  tasks.retain(tile, tasks.share(2));
  assert.equal(tile.stack, null);
});
test("large preview jobs run serially", async () => {
  const tasks = new PreviewTasks(1);
  let active = 0,
    peak = 0;
  const q = tasks.queue(
    tasks.begin().signal,
    () => 250 * 1024 ** 2,
    async () => {
      peak = Math.max(peak, ++active);
      await Promise.resolve();
      active--;
    },
  );
  q.add(1);
  q.add(2);
  await q.drain();
  assert.equal(peak, 1);
});
test("shortcuts respect capture priority, IME and cleanup", () => {
  const host = new EventTarget(),
    m = new ToolManager(host),
    seen = [];
  const off = m.shortcut(
    "view",
    (e) => {
      seen.push("view");
      e.stopImmediatePropagation();
    },
    true,
  );
  m.shortcut("app", () => seen.push("app"));
  host.dispatchEvent(
    Object.assign(new Event("keydown"), { isComposing: true }),
  );
  host.dispatchEvent(new Event("keydown"));
  off();
  host.dispatchEvent(new Event("keydown"));
  assert.deepEqual(seen, ["view", "app"]);
  assert.equal(
    modeLabel({ model: true, adding: true, paint: true }),
    "MODEL · ADD",
  );
});
test("edits during asynchronous save remain dirty", () => {
  const project = new ProjectState();
  project.touch();
  const rev = project.revision;
  project.touch();
  project.saved("abc", "Demo", rev);
  assert.equal(project.dirty, true);
  project.saved("abc", "Demo", project.revision);
  assert.equal(project.dirty, false);
});
test("TSP2 migration rejects unknown schemas and mismatched identifiers", () => {
  const raw = { format: "TomoSpace/2", id: "a" },
    marker = "TSP2a\n";
  assert.equal(migrateProject(raw, marker).schema, 1);
  assert.throws(() => migrateProject({ ...raw, schema: 2 }, marker));
  assert.throws(() => migrateProject(raw, "TSP2b\n"));
});
test("session preserves shared identities and bytes, excluding transient undo stacks", () => {
  const a = { x: new Uint8Array([1, 3]) };
  const doc = {
    layerSerial: 1,
    sequence: 3,
    active: 0,
    reviewOnly: true,
    entries: [{ name: "t", hash: "a".repeat(64) }],
    a,
    b: a,
    modHistory: [1],
  };
  const env = {
    views: [],
    oblique: {},
    segEncode: (x) => Buffer.from(x).toString("base64"),
  };
  const out = unpackSession(packSession(doc, env), env);
  assert.equal(out.a, out.b);
  assert.deepEqual(out.a.x, a.x);
  assert.deepEqual(out.modHistory, []);
});
test("annotation redo is isolated by volume and invalidated by a new edit", () => {
  let n = 0;
  const a = [],
    b = [];
  h.rememberRedo(a, 3, () => n++);
  assert.equal(h.replayNext(b, 3), false);
  assert.equal(h.replayNext(a, 4), false);
  assert.equal(n, 0);
});
test("QC history is local and a branch discards redo", () => {
  const r = {},
    other = {};
  h.toggleRating(r, "grade", "Good");
  assert.equal(h.stepRating(other, false), false);
  h.stepRating(r, false);
  assert.equal(r.grade, undefined);
  h.stepRating(r, true);
  assert.equal(r.grade, "Good");
  h.stepRating(r, false);
  h.toggleRating(r, "grade", "Review");
  assert.equal(h.stepRating(r, true), false);
});
test("model snapshot undo and redo remain bounded", () => {
  const s = [];
  for (let i = 0; i < 35; i++) h.checkpoint(s, i);
  assert.equal(s.length, 30);
  assert.equal(
    h.stepModel(s, () => 35, false),
    34,
  );
  assert.equal(
    h.stepModel(s, () => 34, true),
    35,
  );
});
