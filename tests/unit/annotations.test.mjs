import test from "node:test";
import assert from "node:assert/strict";
import {
  direction,
  components,
  spherePlanes,
  moveParticle,
  motiveAngles,
  particleTables,
  validateRecords,
} from "../../src/features/annotations.mjs";
test("directed edits preserve identity, unknown poses and fractional centers", () => {
  const r = { uid: "abc", tail: [10, 20, 4], head: [14, 20, 7] },
    center = [12, 20, 5.5];
  const o = {
    type: 0,
    items: [[center], [[2, 3, 4]]],
    records: [r, { uid: "xyz" }],
  };
  const t = particleTables(o, [1, 1, 2]);
  assert.equal(t.directed.length, 1);
  assert.equal(t.coords.split("\n")[2].split(",").slice(6).join(""), "");
  assert.equal(t.motl.split("\n")[1].split(",").length, 20);
  assert.deepEqual(
    direction(r.tail, r.head, [1, 1, 2]).length,
    Math.hypot(4, 6),
  );
  moveParticle(r, center, "center", [13, 21, 6.5], [40, 40, 40]);
  assert.deepEqual(r.tail, [11, 21, 5]);
  moveParticle(r, center, "head", [19, 21, 7], [40, 40, 40]);
  assert.deepEqual(center, [15, 21, 6]);
  assert.throws(() => moveParticle(r, center, "tail", r.head, [40, 40, 40]));
  assert.throws(() => validateRecords({ ...o, records: [r, r] }, new Set()));
});
test("PEET column order rotates reference Y to axis, even for axial roll and pole cases", () => {
  for (const d of [
    [0, 1, 0],
    [0, -1, 0],
    [1, 0, 0],
    [0, 0, 1],
    [0, 0, -1],
    [1, 3, -7],
    [-4, 3, 7],
  ])
    for (const roll of [0, Math.PI, 1.3, 4]) {
      const [a, c, b] = motiveAngles(d, roll).map((x) => (x * Math.PI) / 180);
      const x = -Math.sin(a),
        y = Math.cos(a) * Math.cos(b),
        z = Math.cos(a) * Math.sin(b);
      const result = [
        x * Math.cos(c) - y * Math.sin(c),
        x * Math.sin(c) + y * Math.cos(c),
        z,
      ];
      assert(
        result.every((n, k) => Math.abs(n - d[k] / Math.hypot(...d)) < 1e-7),
      );
    }
});
test("bounded masks respect spacing and six-connected components", () => {
  const m = new Uint8Array(125);
  spherePlanes(
    [2, 2, 2],
    2,
    [1, 1, 2],
    [
      [0, 0, 0],
      [5, 5, 5],
    ],
    (plane, z) => m.set(plane, z * 25),
  );
  assert.equal(
    m.reduce((n, x) => n + x),
    15,
  );
  m[0] = 1;
  assert.deepEqual(components(m, [5, 5, 5], [2, 1, 0], 2), [
    { point: [4, 3, 2], count: 15 },
  ]);
});
import {
  tracePath,
  resample,
  maskTiles,
  refineMask,
} from "../../src/features/annotations.mjs";
test("arc length and control points respect anisotropy", () => {
  const p = [
      [0, 0, 0],
      [0, 0, 4],
      [0, 3, 4],
    ],
    s = [1, 1, 2];
  const path = tracePath(p, s, true);
  assert.deepEqual(path[16], p[1]);
  assert.equal(resample(p, s, 1).length, 11);
  assert.equal(resample(p, s, 1).samples.length, 12);
  assert.throws(() => resample(p, s, 0));
});
test("sparse refinement and tile boundaries", () => {
  const m = new Uint8Array(125);
  m[62] = 1;
  const out = refineMask(m, [5, 5, 5], "Dilate");
  assert.equal(
    out.reduce((a, b) => a + b),
    7,
  );
  assert.deepEqual(refineMask(out, [5, 5, 5], "Erode"), m);
  assert.equal(
    [
      ...maskTiles([
        [1, 2, 3],
        [66, 67, 68],
      ]),
    ].length,
    8,
  );
});
import { rescaleObjects } from "../../src/features/annotations.mjs";
test("rescaling preserves source endpoints, stable IDs and physical radius", () => {
  const o = {
    uid: "class",
    size: 6,
    type: 0,
    items: [[[4, 5, 6]]],
    records: [{ uid: "point", head: [5, 6, 7], tail: [3, 4, 5] }],
  };
  const b = rescaleObjects([o], 2);
  assert.deepEqual(b[0].items[0][0], [1.75, 2.25, 2.75]);
  assert.deepEqual(rescaleObjects(b, 0.5), [o]);
});
import {
  loftTriangles,
  nearestSurface,
} from "../../src/features/annotations.mjs";
test("loft queries use physical distance inside and beyond triangle edges", () => {
  const rows = [1, 3].map((z) => [
    [0, 0, z],
    [10, 0, z],
  ]);
  const faces = loftTriangles(rows, true);
  const near = (p) => nearestSurface(p, rows.flat(), faces, [1, 2, 3]);
  assert.equal(near([2, 4, 2]).distance, 8);
  assert.equal(near([13, 2, 3]).distance, 5);
  assert.equal(near([2, 0, 4]).distance, 3);
  assert.throws(() => loftTriangles(rows, false));
});
