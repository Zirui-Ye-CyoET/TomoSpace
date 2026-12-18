import test from "node:test";
import assert from "node:assert/strict";
import * as s from "../../src/core/index.mjs";
function fixture(order = [1, 2, 3], le = true) {
  const shape = [4, 6, 2],
    dims = order.map((i) => shape[i - 1]);
  const bytes = new ArrayBuffer(1024 + 96),
    h = new DataView(bytes);
  const int = (i, v) => h.setInt32(4 * i, v, le);
  dims.forEach((v, i) => {
    int(i, v);
    int(7 + i, shape[i]);
    int(16 + i, order[i]);
    h.setFloat32(40 + 4 * i, shape[i] * (i + 2), le);
  });
  int(3, 1);
  h.setUint8(212, le ? 68 : 17);
  for (let z = 0; z < 2; z++)
    for (let y = 0; y < 6; y++)
      for (let x = 0; x < 4; x++) {
        const [i, j, k] = order.map((a) => [x, y, z][a - 1]);
        h.setInt16(
          1024 + 2 * (i + dims[0] * (j + dims[1] * k)),
          100 * z + 10 * y + x,
          le,
        );
      }
  return new File([bytes], "input.mrc");
}
for (const order of [
  [1, 2, 3],
  [1, 3, 2],
  [2, 1, 3],
  [2, 3, 1],
  [3, 1, 2],
  [3, 2, 1],
])
  for (const le of [false, true]) {
    test("MRC " + order + " little endian " + le, async () => {
      const f = fixture(order, le),
        v = await s.readMRC(f);
      assert.deepEqual(v.shape, [4, 6, 2]);
      assert.deepEqual(v.spacing, [2, 3, 4]);
      assert.equal(
        s.voxel(v, v.stride[0] + 2 * v.stride[1] + v.stride[2]),
        121,
      );
      const preview = await s.readMRC(f, null, true);
      assert.equal(preview.raw[9], 121);
      const out = await s.binMRC(v, 2, () => {});
      const b = await s.readMRC(new File([out], "bin.mrc"));
      assert.deepEqual(b.shape, [2, 3, 1]);
      assert.deepEqual(b.spacing, [4, 6, 8]);
      assert.deepEqual(
        s.origin(b.header, b.le, b.order, b.spacing),
        [1, 1.5, 2],
      );
      assert.equal(s.voxel(b, 0), 55.5);
      assert.equal(s.voxel(b, b.stride[0] + 2 * b.stride[1]), 97.5);
      const meta = s.cropInfo(
        v,
        [
          [1, 2, 0],
          [4, 5, 2],
        ],
        "region",
      );
      const c = await s.readMRC(
        new File([await s.cropMRC(v, meta, () => {})], "crop.mrc"),
      );
      assert.deepEqual(s.toParent([1, 1, 1], c), [2, 3, 1]);
      assert.equal(s.voxel(c, 0), 21);
    });
  }
test("voxel centres, anisotropic spacing and units", () => {
  const start = [17, 12, 0],
    p = [1, 3, 5];
  const q = s.toOriginal(p, start, 4);
  assert.deepEqual(q, [22.5, 25.5, 21.5]);
  assert.deepEqual(s.toWorking(q, start, 4), p);
  const spacing = [2, 3, 4];
  assert.deepEqual(
    s.fromWorld(s.toWorld(q, start, spacing), start, spacing),
    q,
  );
  assert.equal(s.angstromToNm(15), 1.5);
});
test("histogram excludes missing values", () => {
  const h = s.histogram([NaN, 2, 2, 5], 2, 2, [0, 0], [2, 2], 0, 1);
  assert.deepEqual(
    [h.min, h.max, h.count, h.bins[0], h.bins[255]],
    [2, 5, 3, 2, 1],
  );
});
test("invalid inputs", async () => {
  await assert.rejects(s.readMRC(fixture().slice(0, 32)), /Incomplete/);
  await assert.rejects(s.readMRC(fixture().slice(0, 1024)), /truncated/);
  await assert.rejects(s.readMRC(fixture([1, 1, 3])), /MAPC/);
});
test("source metadata reads header only, mask checks geometry", async () => {
  const f = fixture(),
    ranges = [];
  const provider = new s.VolumeSource(f, s, {
    size: f.size,
    readRange(a, b) {
      ranges.push([a, b]);
      return f.slice(a, b).arrayBuffer();
    },
  });
  assert.deepEqual((await provider.getMetadata()).shape, [4, 6, 2]);
  assert.deepEqual(ranges, [[0, 1024]]);
  assert.equal((await provider.getPreview()).raw[0], 100);
  const v = await provider.getVolume();
  assert.equal((await provider.getMask(v)).inside, 47);
  await assert.rejects(
    provider.getMask({ ...v, spacing: [3, 3, 4] }),
    /spacing/,
  );
  assert.equal(s.distanceNm(3, 2), 0.6);
  assert.equal(s.distanceNm(3, NaN), "?");
});
