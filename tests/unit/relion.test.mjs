import {Runtime} from "../live.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
const {
  relFrame,
  relGrid,
  relMatch,
  relParse,
  relMatrix,
  relWrite,
  relAngles,
  relApply,
} = Runtime;
const {
  rescaleObjects,
  moveParticle,
  validateRecords,
} = Runtime;
const close = (a, b) =>
  assert(
    a.flat().every((x, i) => Math.abs(x - b.flat()[i]) < 1e-7),
    JSON.stringify([a, b]),
  );
const input = {
  dims: [41, 51, 61],
  spacing: [6, 6, 6],
  size: [164, 204, 244],
  pixel: 1.5,
  bin: 4,
  name: "TS_001",
  out: 2,
};
test("RELION particle-to-tomo matrix conventions and singularities", () => {
  close(relMatrix([0, 90, 0])[2], [-1, 0, 0]);
  close(relMatrix([0, 90, 90])[2], [0, 1, 0]);
  for (let i = 0; i < 1000; i++) {
    const M = relMatrix([i * 17, i % 181, i * 41]);
    close(relMatrix(relAngles(M)), M);
  }
});
test("Third point defines +X and survives movement and mean binning", () => {
  const r = { uid: "r", tail: [0, 0, 0], head: [0, 0, 6], side: [2, 0, 4] },
    p = [0, 0, 3];
  close(relFrame(r, [1, 1, 1]), relMatrix([0, 0, 0]));
  moveParticle(r, p, "center", [5, 5, 5], [10, 10, 10]);
  close(r.side, [7, 5, 6]);
  const o = rescaleObjects(
    [{ uid: "o", records: [r], items: [[p]], size: 4 }],
    2,
  )[0];
  validateRecords(o, new Set());
  close(o.records[0].side, [3.25, 2.25, 2.75]);
  assert.throws(() => relFrame({ ...r, side: p }, [1, 1, 1]));
});
test("Bin 1 dimensions, fractional centers, flips, crop, R3 output bin", () => {
  const g = relGrid(input);
  close(g.encode([20, 25, 30], 5), [-3, -3, -3]);
  close(g.encode([20, 25, 30], 3), [40, 50, 60]);
  assert.throws(() => relGrid({ ...input, pixel: 2 }));
  for (const v of [3, 5])
    for (const sign of [
      [1, 1, 1],
      [-1, 1, 1],
      [1, -1, -1],
    ]) {
      const grid = relGrid({ ...input, offset: [7, 8, 9], sign }),
        p = [3.25, 27, 14],
        frame = relMatrix([20, 30, 40]);
      const star = relWrite(
        [
          {
            name: "A B", grid,
            cls: 1,
            pos: grid.encode(p, v),
            frame: grid.transform(frame),
          },
        ],
        v,
        (s) => "'" + s + "'",
      );
      const row = relParse(star).rows[0],
        { center, r } = grid.decode(row);
      close(center, p);
      close(relFrame(r, [1, 1, 1]), frame);
      assert.equal(row.name, "A B");
    }
});
test("R5 composed pose, origin shift and angle split preservation", () => {
  const g = relGrid(input),
    a = [0, 90, 0],
    b = [31, 72, -56];
  const { center, r } = g.decode({
    pos: [0, 0, 0],
    centered: true,
    a,
    b,
    origin: [0, 0, 6],
  });
  close(center, [21.5, 25.5, 30.5]);
  const frame = relFrame(r, [1, 1, 1]);
  close(
    frame,
    relMatrix(b).map((v) => relApply(relMatrix(a), v)),
  );
  const row = relParse(
    relWrite(
      [{ name: "A", grid:g, pos: g.encode(center, 5), frame, rel: r.rel, cls: 3 }],
      5,
      (s) => s,
    ),
  ).rows[0];
  close(row.a, a);
  close(row.b, b);
  assert.throws(() => g.decode({ ...row, pos: [9999, 0, 0] }));
});
test("STAR project references, metadata, exact and ambiguous matches", () => {
  const data = relParse(
    "data_\n_rlnTomoParticlesFile 'Job A/particles.star'\ndata_global\nloop_\n_rlnTomoName #1\n_rlnTomoSizeX\n_rlnTomoSizeY\n_rlnTomoSizeZ\n_rlnTomoTiltSeriesPixelSize\n_rlnTomoTomogramBinning\nTS_001 164 204 244 1.5 4\n",
  );
  assert.deepEqual(data.refs, ["Job A/particles.star"]);
  assert.equal(relMatch("iso_TS_001_half1.mrc", data.meta).bin, 4);
  assert.equal(relMatch("iso_TS_0012.mrc", data.meta), undefined);
  assert.throws(() => relMatch("TS_001.mrc", [...data.meta, ...data.meta]));
  assert.throws(() => relParse("loop_\n_rlnTomoName\n_rlnCoordinateX\nA 1"));
  assert.throws(() => relParse("loop_\n_rlnTomoName\n_rlnCoordinateX\nA"));
});
test("R5 bin-1 sampling, IDs, optics provenance and crop safeguards",()=>{
  const grid=relGrid(input),row={grid,name:'A B',pos:[0,0,0],cls:2,optics:4};
  const text=relWrite([row,row],5);
  assert.match(text,/^# version 50001/);
  const rows=relParse(text).rows;
  assert.deepEqual(rows.map(r=>r.pixel),[1.5,1.5]);
  assert.deepEqual(rows.map(r=>r.id),['A B/1','A B/2']);
  assert.equal(rows[0].rawRow._rlnOpticsGroup,'4');
  assert.doesNotMatch(relWrite([row,{...row,optics:null}],5),/OpticsGroup/);
  assert.throws(()=>relGrid({...input,pixel:6,confirmed:true}),/sampling mismatch/);
  assert.throws(()=>grid.decode({...rows[0],pixel:6}),/sampling mismatch/);
  assert.throws(()=>relGrid({...input,size:[200,204,244]}),/crop/);
  assert.throws(()=>relWrite([{...row,grid:null}],5),/bin-1/);
});
