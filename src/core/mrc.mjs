import { levels } from "./statistics.mjs";
import { origin } from "./coordinates.mjs";
import { LocalVolumeSource } from "./volume-source.mjs";
export const chunk = 2 ** 23;
export function parseHeader(header, size) {
  if (header.byteLength < 1024) throw Error("Incomplete MRC header");
  const le = header.getUint8(212) !== 17;
  const int = (k) => header.getInt32(k * 4, le),
    float = (k) => header.getFloat32(k * 4, le);
  const dims = [int(0), int(1), int(2)],
    mode = int(3),
    offset = 1024 + int(23);
  const Type = {
    0: Int8Array,
    1: Int16Array,
    2: Float32Array,
    6: Uint16Array,
    12: Uint16Array,
  }[mode];
  if (!Type) throw Error("Unsupported MRC mode " + mode);
  const bytes = Type.BYTES_PER_ELEMENT,
    count = dims.reduce((a, b) => a * b);
  if (
    dims.some((n) => n < 1 || n > 16384) ||
    offset < 1024 ||
    offset + count * bytes > size
  )
    throw Error("Invalid dimensions, byte order or truncated MRC");
  if (count > 2 ** 32 || count * bytes > 8 * 2 ** 30 || count / Math.min(...dims) > 16777216)
    throw Error("Volume exceeds 8 GiB, 4 Gvoxels or 16 MP per plane. Use a smaller grid.");
  const order = [int(16), int(17), int(18)];
  if (order.every((x) => !x)) order.splice(0, 3, 1, 2, 3);
  if (order.slice().sort().join() !== "1,2,3")
    throw Error("Invalid MAPC/MAPR/MAPS");
  const shape = order.map((_, i) => dims[order.indexOf(i + 1)]);
  const stride = order.map(
    (_, i) => [1, dims[0], dims[0] * dims[1]][order.indexOf(i + 1)],
  );
  const spacing = order.map((_, i) => float(10 + i) / int(7 + i));

  return {
    int,
    float,
    le,
    mode,
    offset,
    Type,
    bytes,
    count,
    order,
    shape,
    stride,
    spacing,
  };
}
export async function readMRC(
  file,
  progress = null,
  middle = false,
  maskSource = null,
  source = new LocalVolumeSource(file),
) {
  const header = new DataView(await source.readRange(0, 1024));
  const {
    int,
    float,
    le,
    mode,
    offset,
    Type,
    bytes,
    count,
    order,
    shape,
    stride,
    spacing,
  } = parseHeader(header, source.size);
  const blocks = [],
    sample = [];
  let lut = null;
  if (mode === 12)
    lut = Float32Array.from({ length: 65536 }, (_, v) => {
      const exp = (v >> 10) & 31,
        f = v & 1023;
      return (
        (v & 32768 ? -1 : 1) *
        (exp === 31
          ? NaN
          : exp
            ? (1 + f / 1024) * 2 ** (exp - 15)
            : f * 2 ** -24)
      );
    });
  const unsigned = mode === 0 && int(38) === 1146047817 && !(int(39) & 1);
  async function readBlock(n, end) {
    const buf = await source.readRange(
      offset + n * bytes,
      offset + end * bytes,
    );
    if (buf.byteLength !== (end - n) * bytes)
      throw Error("Incomplete voxel data");
    if (!le && bytes > 1) {
      let a = new Uint8Array(buf);
      for (let i = 0; i < a.length; i += bytes)
        for (let j = 0; j < bytes / 2; j++) {
          let t = a[i + j];
          a[i + j] = a[i + bytes - 1 - j];
          a[i + bytes - 1 - j] = t;
        }
    }
    return unsigned ? new Uint8Array(buf) : new Type(buf);
  }
  if (maskSource) {
    if (shape.some((n, i) => n !== maskSource.shape[i]))
      throw Error("Mask must match the full XYZ dimensions.");
    // Compare physical origins, respecting storage order and the grid-start fallback.
    const ref = maskSource.spacing,
      base = origin(maskSource.header, maskSource.le, maskSource.order, ref);
    const pos = origin(header, le, order, spacing);
    if (
      spacing.some(
        (s, i) => s > 0 && ref[i] > 0 && Math.abs(s - ref[i]) > ref[i] * 1e-4,
      )
    )
      throw Error("Mask voxel spacing differs.");
    if (
      pos.some(
        (p, i) =>
          !Number.isFinite(p - base[i]) ||
          Math.abs(p - base[i]) > 1e-3 * (ref[i] > 0 ? ref[i] : 1),
      )
    )
      throw Error("Mask origin differs.");
    if (
      [13, 14, 15].some((k) =>
        [float(k), maskSource.header.getFloat32(k * 4, maskSource.le)].some(
          (a) => a !== 0 && Math.abs(a - 90) > 0.001,
        ),
      )
    )
      throw Error("Non-orthogonal grid.");
    const bits = new Uint8Array(Math.ceil(count / 8));
    let inside = 0;
    for (let n = 0; n < count; n += chunk) {
      progress?.(n / count);
      const block = await readBlock(n, Math.min(count, n + chunk));
      for (let i = 0; i < block.length; i++) {
        const value = lut ? lut[block[i]] : block[i];
        if (value > 0 && Number.isFinite(value)) {
          bits[(n + i) >>> 3] |= 1 << (i & 7);
          inside++;
        }
      }
    }
    return {
      bits,
      stride,
      inside,
      uncalibrated: spacing.some((s, i) => !(s > 0 && ref[i] > 0)),
    };
  }

  if (middle) {
    // Traverse in storage order, including files with a permuted section axis.
    const [w, h, d] = shape,
      z = d >> 1,
      raw = new Float32Array(w * h);
    const fast = stride[0] <= stride[1] ? 0 : 1,
      slow = 1 - fast;
    const end = z * stride[2] + (w - 1) * stride[0] + (h - 1) * stride[1] + 1;
    let block,
      first = -1;
    for (let i = 0; i < shape[slow]; i++) {
      const base = z * stride[2] + i * stride[slow];
      for (let j = 0; j < shape[fast]; j++) {
        const n = base + j * stride[fast];
        if (!block || n >= first + block.length) {
          first = n;
          block = await readBlock(n, Math.min(end, n + chunk));
        }
        const x = block[n - first];
        raw[(fast ? i : j) + (fast ? j : i) * w] = lut ? lut[x] : x;
      }
    }
    const step = Math.max(1, Math.ceil(raw.length / 60000));
    for (let i = 0; i < raw.length; i += step)
      if (Number.isFinite(raw[i])) sample.push(raw[i]);
    const { lo, hi } = levels(sample);
    const tag = new TextDecoder()
      .decode(new Uint8Array(header.buffer, 224, 80))
      .match(/^TomoSpace mean bin (\d+)/);
    return {
      binTag: tag ? Number(tag[1]) : null,
      raw,
      shape,
      spacing,
      z,
      lo,
      gain: 255 / (hi - lo || 1),
    };
  }
  for (let n = 0; n < count; n += chunk) {
    if (progress) progress(n / count);

    const block = await readBlock(n, Math.min(count, n + chunk));
    blocks.push(block);
    for (
      let i = 0;
      i < block.length;
      i += Math.max(1, Math.floor(count / 90001))
    ) {
      let v = lut ? lut[block[i]] : block[i];
      if (Number.isFinite(v)) sample.push(v);
    }
  }
  const { lo, hi } = levels(sample);
  const labels = new TextDecoder().decode(
    new Uint8Array(header.buffer, 224, 240),
  );
  const starts = labels.match(/^TomoSpace ROI START_XYZ_0 (\d+) (\d+) (\d+)/);
  const ends = labels.slice(80).match(/^END_XYZ_EXCLUSIVE (\d+) (\d+) (\d+)/);
  const parentShape = labels
    .slice(160)
    .match(/^PARENT_SHAPE_XYZ (\d+) (\d+) (\d+)/);
  const offsetXYZ =
    starts &&
    ends &&
    parentShape &&
    shape.every(
      (n, i) =>
        +starts[i + 1] + n === +ends[i + 1] &&
        +ends[i + 1] <= +parentShape[i + 1],
    )
      ? starts.slice(1).map(Number)
      : null;
  return {
    file,
    header,
    le,
    order,
    unsigned,
    offsetXYZ,
    rootShapeXYZ: offsetXYZ ? parentShape.slice(1).map(Number) : shape,
    grid: [int(7), int(8), int(9)],
    disk: spacing.slice(),
    name: file.name,
    mode,
    shape,
    stride,
    blocks,
    lut,
    spacing,
    sampleMin: sample[0],
    sampleMax: sample.at(-1),
    center: (lo + hi) / 2,
    width: hi - lo || sample.at(-1) - sample[0] || 1,
  };
}
export function voxel(v, n) {
  const x = v.blocks[n >>> 23][n & (chunk - 1)];
  return v.lut ? v.lut[x] : x;
}
