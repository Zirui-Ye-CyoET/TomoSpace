import { chunk } from "./mrc.mjs";
import { toParent, toWorld, toOriginal, validSpacing } from "./coordinates.mjs";
export function cropInfo(v, box, name, binSpacing = null) {
  const [start, endExclusive] = box,
    shape = endExclusive.map((x, i) => x - start[i]),
    spacing = binSpacing || (v.sessionCalibration ? v.spacing : v.disk).slice();
  if (!binSpacing && !spacing.every(validSpacing))
    throw Error(
      "Source voxel size missing. Correct the MRC header before export.",
    );
  const read = (i) => v.header.getFloat32(i * 4, v.le);
  const parentOrigin = [49, 50, 51].map(read);
  const parentStart = [0, 1, 2].map((i) =>
    v.header.getInt32((4 + v.order.indexOf(i + 1)) * 4, v.le),
  );
  const useStart =
    parentOrigin.every((x) => x === 0) && parentStart.some((x) => x !== 0);
  const origin = toWorld(
    start,
    useStart ? parentStart.map((x, i) => x * spacing[i]) : parentOrigin,
    spacing,
  );
  if (!origin.every((x) => Number.isFinite(Math.fround(x))))
    throw Error("Invalid source origin.");
  const angles = [13, 14, 15].map(read);
  if (angles.some((x) => x !== 0 && Math.abs(x - 90) > 0.001))
    throw Error("Only orthogonal MRC volumes are supported.");
  const file =
    v.name.replace(/\.[^.]+$/, "") + "_" + name.replace(" ", "_") + ".mrc";
  return {
    file,
    source: v.name,
    name,
    rootStartXYZ: toParent(start, v),
    rootEndExclusiveXYZ: toParent(endExclusive, v),
    rootShapeXYZ: v.rootShapeXYZ || v.shape,
    shapeXYZ: v.shape,
    cropShapeXYZ: shape,
    mode: v.mode,
    axisOrderCRS: v.order,
    units: "zero-based XYZ voxels, end exclusive",
    start,
    endExclusive,
    localToParentTranslation: start,
    formula: "parentXYZ = localXYZ + start",
    voxelSizeAngstrom: spacing,
    parentOriginAngstrom: parentOrigin,
    parentStartXYZ: parentStart,
    originBasis: useStart ? "parent grid start" : "parent ORIGIN",
    originAngstrom: origin,
  };
}
export function binRow(v, buf, dest, nx, base, row, plane, factor) {
  const { blocks, lut } = v;
  for (let x = 0; x < nx; x++) {
    let sum = 0,
      count = 0;
    for (let z = 0; z < factor; z++)
      for (let y = 0; y < factor; y++) {
        const offset = base + z * plane + y * row + x * factor;
        for (let i = offset; i < offset + factor; i++) {
          const raw = blocks[i >>> 23][i & (chunk - 1)],
            value = lut ? lut[raw] : raw;
          if (Number.isFinite(value)) {
            sum += value;
            count++;
          }
        }
      }
    buf[dest + x] = count ? sum / count : NaN;
  }
}
export async function binMRC(v, factor, progress, total = factor) {
  if (!Number.isInteger(factor) || factor < 2 || factor > Math.min(...v.shape))
    throw Error("Invalid binning factor");
  const spacing = v.spacing.map((a) => (validSpacing(a) ? a : 0));
  const shape = v.shape.map((d) => Math.floor(d / factor));
  const meta = cropInfo(v, [[0, 0, 0], v.shape], "bin" + factor, spacing);
  meta.totalBin = total;
  meta.cropShapeXYZ = shape;
  meta.voxelSizeAngstrom = spacing.map((a) => a * factor);
  const binOrigin = toWorld(
    toOriginal([0, 0, 0], [0, 0, 0], factor),
    meta.originAngstrom,
    spacing,
  );
  meta.originAngstrom = spacing.map((a, i) =>
    a ? binOrigin[i] : meta.parentOriginAngstrom[i],
  );
  return cropMRC(v, meta, progress, factor);
}
export async function cropMRC(v, m, progress, factor = 1) {
  const bin = factor > 1,
    mode = bin ? 2 : v.mode;
  const {
    start,
    cropShapeXYZ: shape,
    voxelSizeAngstrom: spacing,
    originAngstrom: origin,
  } = m;
  const h = new DataView(new ArrayBuffer(1024)),
    raw = new Uint8Array(h.buffer);
  const int = (i, n) => h.setInt32(i * 4, n, true),
    flt = (i, n) => h.setFloat32(i * 4, n, true);
  const dims = v.order.map((d) => shape[d - 1]);
  for (let i = 0; i < 3; i++) {
    int(i, dims[i]);
    int(7 + i, shape[i]);
    flt(10 + i, shape[i] * spacing[i]);
    flt(13 + i, 90);
    int(16 + i, v.order[i]);
    flt(49 + i, origin[i]);
  }
  int(3, mode);
  int(22, 1);
  int(27, 20140);
  if (mode === 0) {
    int(38, 1146047817);
    int(39, v.unsigned ? 0 : 1);
  }
  raw.set([77, 65, 80, 32, 68, 68], 208);
  const labels = bin
    ? [
        "TomoSpace mean bin " + (m.totalBin || factor),
        "PARENT_SHAPE_XYZ " + v.shape.join(" "),
      ]
    : [
        "TomoSpace ROI START_XYZ_0 " + m.rootStartXYZ.join(" "),
        "END_XYZ_EXCLUSIVE " + m.rootEndExclusiveXYZ.join(" "),
        "PARENT_SHAPE_XYZ " + m.rootShapeXYZ.join(" "),
        "PARENT " + v.name.replace(/[^ -~]/g, "?"),
      ];
  int(55, labels.length);
  raw.fill(32, 224);
  labels.forEach((s, i) =>
    raw.set(new TextEncoder().encode(s.slice(0, 80)), 224 + i * 80),
  );
  const [nx, ny, nz] = dims,
    [, row, plane] = v.order.map((a) => v.stride[a - 1]);
  const initial = start.reduce((n, x, i) => n + x * v.stride[i], 0);
  const Type = bin ? Float32Array : v.blocks[0].constructor,
    capacity = Math.max(1, Math.floor(4194304 / (Type.BYTES_PER_ELEMENT * nx)));
  const parts = [];
  let min = Infinity,
    max = -Infinity,
    mean = 0,
    m2 = 0,
    count = 0,
    last = performance.now();
  for (let first = 0; first < ny * nz; first += capacity) {
    const rows = Math.min(capacity, ny * nz - first),
      buf = new Type(nx * rows);
    for (let j = 0; j < rows; j++) {
      const n = first + j;
      const base = Math.floor(n / ny) * plane + (n % ny) * row;
      if (bin) {
        binRow(v, buf, j * nx, nx, base * factor, row, plane, factor);
        if ((j & 15) === 0 && performance.now() - last > 60) {
          progress(Math.floor((100 * n) / (ny * nz)));
          await new Promise((done) => setTimeout(done, 0));
          last = performance.now();
        }
        continue;
      }
      let p = initial + base,
        remain = nx,
        dest = j * nx;
      while (remain) {
        const block = v.blocks[Math.floor(p / chunk)],
          offset = p % chunk,
          len = Math.min(remain, block.length - offset);
        if (!len) throw Error("Source row out of bounds");
        buf.set(block.subarray(offset, offset + len), dest);
        p += len;
        dest += len;
        remain -= len;
      }
    }
    for (let i = 0; i < buf.length; i++) {
      const x = !bin && v.lut ? v.lut[buf[i]] : buf[i];
      if (!Number.isFinite(x)) continue;
      min = Math.min(min, x);
      max = Math.max(max, x);
      const delta = x - mean;
      mean += delta / ++count;
      m2 += delta * (x - mean);
    }
    parts.push(new Blob([buf]));
    if (performance.now() - last > 70) {
      progress(Math.round((100 * (first + rows)) / (ny * nz)));
      await new Promise((done) => setTimeout(done, 0));
      last = performance.now();
    }
  }
  flt(19, count ? min : 1);
  flt(20, count ? max : 0);
  flt(21, count ? mean : -1);
  flt(54, count ? Math.sqrt(Math.max(0, m2 / count)) : -1);
  return new Blob([raw, ...parts], { type: "application/octet-stream" });
}
