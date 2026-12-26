function createScience(exports) {
  "use strict";
  function histogram(raw, width, height, l, u, i, j) {
    const bins = new Uint32Array(256);
    let min = Infinity, max = -Infinity, count = 0;
    for (let pass = 0; pass < 2; pass++) {
      for (let y = height - u[j]; y < height - l[j]; y++) {
        for (let x = l[i], p = y * width + x; x < u[i]; x++, p++) {
          const value = raw[p];
          if (!Number.isFinite(value)) continue;
          if (!pass) {
            min = Math.min(min, value);
            max = Math.max(max, value);
            count++;
          } else bins[Math.round((value - min) / (max - min || 1) * 255)]++;
        }
      }
    }
    return { bins, min, max, count };
  }
  function levels(sample) {
    sample.sort((a, b) => a - b);
    return {
      lo: sample[Math.floor(sample.length * 5e-3)] ?? 0,
      hi: sample[Math.floor(sample.length * 0.995)] ?? 1
    };
  }
  function toParent(point, v) {
    return point.map((x, i) => x + (v?.offsetXYZ?.[i] || 0));
  }
  function origin(h, l, axes, step) {
    const o = [49, 50, 51].map((i) => h.getFloat32(4 * i, l));
    return o.some((x) => x !== 0) ? o : step.map(
      (s, i) => h.getInt32(4 * (4 + (Array.isArray(axes) && axes.length === 3 ? axes : [1, 2, 3]).indexOf(i + 1)), l) * (s > 0 ? s : 1)
    );
  }
  function toWorking(p, start, factor = 1) {
    return p.map((x, i) => (x - start[i] + 0.5) / factor - 0.5);
  }
  function toOriginal(p, start, factor = 1) {
    return p.map((x, i) => start[i] + (x + 0.5) * factor - 0.5);
  }
  function toWorld(p, origin2, spacing) {
    return p.map((x, i) => origin2[i] + x * spacing[i]);
  }
  function fromWorld(p, origin2, spacing) {
    return p.map((x, i) => (x - origin2[i]) / spacing[i]);
  }
  function angstromToNm(x) {
    return Number.isFinite(x) && x > 0 ? x / 10 : 0;
  }
  const validSpacing = (x) => Number.isFinite(x) && x > 0;
  function distanceNm(n, step) {
    return validSpacing(step) ? Number((n * step / 10).toFixed(3)) : "?";
  }
  class LocalVolumeSource {
    constructor(file) {
      this.file = file;
    }
    get size() {
      return this.file.size;
    }
    readRange(start, end) {
      return this.file.slice(start, end).arrayBuffer();
    }
  }
  class VolumeSource {
    constructor(file, decoder, reader = new LocalVolumeSource(file)) {
      this.file = file;
      this.decoder = decoder;
      this.reader = reader;
    }
    async getMetadata() {
      const h = new DataView(await this.reader.readRange(0, 1024));
      const { shape, order, spacing, mode, stride } = this.decoder.parseHeader(
        h,
        this.reader.size
      );
      return { shape, order, spacing, mode, stride };
    }
    getPreview() {
      return this.decoder.readMRC(this.file, null, true, null, this.reader);
    }
    getVolume(progress) {
      return this.decoder.readMRC(this.file, progress, false, null, this.reader);
    }
    getMask(reference, progress) {
      return this.decoder.readMRC(
        this.file,
        progress,
        false,
        reference,
        this.reader
      );
    }
  }
  const chunk = 2 ** 23;
  function parseHeader(header, size) {
    if (header.byteLength < 1024) throw Error("Incomplete MRC header");
    const le = header.getUint8(212) !== 17;
    const int = (k) => header.getInt32(k * 4, le), float = (k) => header.getFloat32(k * 4, le);
    const dims = [int(0), int(1), int(2)], mode = int(3), offset = 1024 + int(23);
    const Type = {
      0: Int8Array,
      1: Int16Array,
      2: Float32Array,
      6: Uint16Array,
      12: Uint16Array
    }[mode];
    if (!Type) throw Error("Unsupported MRC mode " + mode);
    const bytes = Type.BYTES_PER_ELEMENT, count = dims.reduce((a, b) => a * b);
    if (dims.some((n) => n < 1 || n > 16384) || offset < 1024 || offset + count * bytes > size)
      throw Error("Invalid dimensions, byte order or truncated MRC");
    if (count > 2 ** 32 || count * bytes > 8 * 2 ** 30 || count / Math.min(...dims) > 16777216)
      throw Error("Volume exceeds 8 GiB, 4 Gvoxels or 16 MP per plane. Use a smaller grid.");
    const order = [int(16), int(17), int(18)];
    if (order.every((x) => !x)) order.splice(0, 3, 1, 2, 3);
    if (order.slice().sort().join() !== "1,2,3")
      throw Error("Invalid MAPC/MAPR/MAPS");
    const shape = order.map((_, i) => dims[order.indexOf(i + 1)]);
    const stride = order.map(
      (_, i) => [1, dims[0], dims[0] * dims[1]][order.indexOf(i + 1)]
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
      spacing
    };
  }
  async function readMRC(file, progress = null, middle = false, maskSource = null, source = new LocalVolumeSource(file)) {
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
      spacing
    } = parseHeader(header, source.size);
    const blocks = [], sample = [];
    let lut = null;
    if (mode === 12)
      lut = Float32Array.from({ length: 65536 }, (_, v) => {
        const exp = v >> 10 & 31, f = v & 1023;
        return (v & 32768 ? -1 : 1) * (exp === 31 ? NaN : exp ? (1 + f / 1024) * 2 ** (exp - 15) : f * 2 ** -24);
      });
    const unsigned = mode === 0 && int(38) === 1146047817 && !(int(39) & 1);
    async function readBlock(n, end) {
      const buf = await source.readRange(
        offset + n * bytes,
        offset + end * bytes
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
      const ref = maskSource.spacing, srcOrder = Array.isArray(maskSource.order) && maskSource.order.length === 3 ? maskSource.order : [1, 2, 3], base = maskSource.header ? origin(maskSource.header, maskSource.le ?? true, srcOrder, ref) : [0, 0, 0];
      const pos = origin(header, le, order, spacing);
      if (spacing.some(
        (s, i) => s > 0 && ref[i] > 0 && Math.abs(s - ref[i]) > ref[i] * 1e-4
      ))
        throw Error("Mask voxel spacing differs.");
      if (pos.some(
        (p, i) => !Number.isFinite(p - base[i]) || Math.abs(p - base[i]) > 1e-3 * (ref[i] > 0 ? ref[i] : 1)
      ))
        throw Error("Mask origin differs.");
      if (maskSource.header && [13, 14, 15].some(
        (k) => [float(k), maskSource.header.getFloat32(k * 4, maskSource.le ?? true)].some(
          (a) => a !== 0 && Math.abs(a - 90) > 1e-3
        )
      ))
        throw Error("Non-orthogonal grid.");
      const bits = new Uint8Array(Math.ceil(count / 8));
      let inside = 0;
      for (let n = 0; n < count; n += chunk) {
        progress?.(n / count);
        const block = await readBlock(n, Math.min(count, n + chunk));
        for (let i = 0; i < block.length; i++) {
          const value = lut ? lut[block[i]] : block[i];
          if (value > 0 && Number.isFinite(value)) {
            bits[n + i >>> 3] |= 1 << (i & 7);
            inside++;
          }
        }
      }
      return {
        bits,
        stride,
        inside,
        uncalibrated: spacing.some((s, i) => !(s > 0 && ref[i] > 0))
      };
    }
    if (middle) {
      const [w, h, d] = shape, z = d >> 1, raw = new Float32Array(w * h);
      const fast = stride[0] <= stride[1] ? 0 : 1, slow = 1 - fast;
      const end = z * stride[2] + (w - 1) * stride[0] + (h - 1) * stride[1] + 1;
      let block, first = -1;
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
      const step = Math.max(1, Math.ceil(raw.length / 6e4));
      for (let i = 0; i < raw.length; i += step)
        if (Number.isFinite(raw[i])) sample.push(raw[i]);
      const { lo: lo2, hi: hi2 } = levels(sample);
      const tag = new TextDecoder().decode(new Uint8Array(header.buffer, 224, 80)).match(/^TomoSpace mean bin (\d+)/);
      return {
        binTag: tag ? Number(tag[1]) : null,
        raw,
        shape,
        spacing,
        z,
        lo: lo2,
        gain: 255 / (hi2 - lo2 || 1)
      };
    }
    for (let n = 0; n < count; n += chunk) {
      if (progress) progress(n / count);
      const block = await readBlock(n, Math.min(count, n + chunk));
      blocks.push(block);
      for (let i = 0; i < block.length; i += Math.max(1, Math.floor(count / 90001))) {
        let v = lut ? lut[block[i]] : block[i];
        if (Number.isFinite(v)) sample.push(v);
      }
    }
    const { lo, hi } = levels(sample);
    const labels = new TextDecoder().decode(
      new Uint8Array(header.buffer, 224, 240)
    );
    const starts = labels.match(/^TomoSpace ROI START_XYZ_0 (\d+) (\d+) (\d+)/);
    const ends = labels.slice(80).match(/^END_XYZ_EXCLUSIVE (\d+) (\d+) (\d+)/);
    const parentShape = labels.slice(160).match(/^PARENT_SHAPE_XYZ (\d+) (\d+) (\d+)/);
    const offsetXYZ = starts && ends && parentShape && shape.every(
      (n, i) => +starts[i + 1] + n === +ends[i + 1] && +ends[i + 1] <= +parentShape[i + 1]
    ) ? starts.slice(1).map(Number) : null;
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
      width: hi - lo || sample.at(-1) - sample[0] || 1
    };
  }
  function voxel(v, n) {
    if (v.streaming || !v.blocks || !v.blocks.length) {
      if (v.streaming && v._cache && v.shape) {
        const [nx, ny, nz] = v.shape;
        const x = n % nx, rem = (n - x) / nx, y = rem % ny, z = Math.floor(rem / ny);
        const pXY = v._cache.get('XY/' + z + '/0/Mean') || v._cache.get('XY/' + z + '/0');
        if (pXY) return pXY[(ny - 1 - y) * nx + x];
        const pXZ = v._cache.get('XZ/' + y + '/0/Mean') || v._cache.get('XZ/' + y + '/0');
        if (pXZ) return pXZ[(nz - 1 - z) * nx + x];
        const pYZ = v._cache.get('YZ/' + x + '/0/Mean') || v._cache.get('YZ/' + x + '/0');
        if (pYZ) return pYZ[(nz - 1 - z) * ny + y];
      }
      return v.center ?? NaN;
    }
    const x = v.blocks[n >>> 23][n & chunk - 1];
    return v.lut ? v.lut[x] : x;
  }
  function cropInfo(v, box, name, binSpacing = null) {
    const [start, endExclusive] = box, shape = endExclusive.map((x, i) => x - start[i]), spacing = binSpacing || (v.sessionCalibration ? v.spacing : v.disk).slice();
    if (!binSpacing && !spacing.every(validSpacing))
      throw Error(
        "Source voxel size missing. Correct the MRC header before export."
      );
    const read = (i) => v.header.getFloat32(i * 4, v.le);
    const parentOrigin = [49, 50, 51].map(read);
    const parentStart = [0, 1, 2].map(
      (i) => v.header.getInt32((4 + v.order.indexOf(i + 1)) * 4, v.le)
    );
    const useStart = parentOrigin.every((x) => x === 0) && parentStart.some((x) => x !== 0);
    const origin2 = toWorld(
      start,
      useStart ? parentStart.map((x, i) => x * spacing[i]) : parentOrigin,
      spacing
    );
    if (!origin2.every((x) => Number.isFinite(Math.fround(x))))
      throw Error("Invalid source origin.");
    const angles = [13, 14, 15].map(read);
    if (angles.some((x) => x !== 0 && Math.abs(x - 90) > 1e-3))
      throw Error("Only orthogonal MRC volumes are supported.");
    const file = v.name.replace(/\.[^.]+$/, "") + "_" + name.replace(" ", "_") + ".mrc";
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
      originAngstrom: origin2
    };
  }
  function binRow(v, buf, dest, nx, base, row, plane, factor) {
    const { blocks, lut } = v;
    for (let x = 0; x < nx; x++) {
      let sum = 0, count = 0;
      for (let z = 0; z < factor; z++)
        for (let y = 0; y < factor; y++) {
          const offset = base + z * plane + y * row + x * factor;
          for (let i = offset; i < offset + factor; i++) {
            const raw = blocks[i >>> 23][i & chunk - 1], value = lut ? lut[raw] : raw;
            if (Number.isFinite(value)) {
              sum += value;
              count++;
            }
          }
        }
      buf[dest + x] = count ? sum / count : NaN;
    }
  }
  async function binMRC(v, factor, progress, total = factor) {
    if (!Number.isInteger(factor) || factor < 2 || factor > Math.min(...v.shape))
      throw Error("Invalid binning factor");
    const spacing = v.spacing.map((a) => validSpacing(a) ? a : 0);
    const shape = v.shape.map((d) => Math.floor(d / factor));
    const meta = cropInfo(v, [[0, 0, 0], v.shape], "bin" + factor, spacing);
    meta.totalBin = total;
    meta.cropShapeXYZ = shape;
    meta.voxelSizeAngstrom = spacing.map((a) => a * factor);
    const binOrigin = toWorld(
      toOriginal([0, 0, 0], [0, 0, 0], factor),
      meta.originAngstrom,
      spacing
    );
    meta.originAngstrom = spacing.map(
      (a, i) => a ? binOrigin[i] : meta.parentOriginAngstrom[i]
    );
    return cropMRC(v, meta, progress, factor);
  }
  async function cropMRC(v, m, progress, factor = 1) {
    const bin = factor > 1, mode = bin ? 2 : v.mode;
    const {
      start,
      cropShapeXYZ: shape,
      voxelSizeAngstrom: spacing,
      originAngstrom: origin2
    } = m;
    const h = new DataView(new ArrayBuffer(1024)), raw = new Uint8Array(h.buffer);
    const int = (i, n) => h.setInt32(i * 4, n, true), flt = (i, n) => h.setFloat32(i * 4, n, true);
    const dims = v.order.map((d) => shape[d - 1]);
    for (let i = 0; i < 3; i++) {
      int(i, dims[i]);
      int(7 + i, shape[i]);
      flt(10 + i, shape[i] * spacing[i]);
      flt(13 + i, 90);
      int(16 + i, v.order[i]);
      flt(49 + i, origin2[i]);
    }
    int(3, mode);
    int(22, 1);
    int(27, 20140);
    if (mode === 0) {
      int(38, 1146047817);
      int(39, v.unsigned ? 0 : 1);
    }
    raw.set([77, 65, 80, 32, 68, 68], 208);
    const labels = bin ? [
      "TomoSpace mean bin " + (m.totalBin || factor),
      "PARENT_SHAPE_XYZ " + v.shape.join(" ")
    ] : [
      "TomoSpace ROI START_XYZ_0 " + m.rootStartXYZ.join(" "),
      "END_XYZ_EXCLUSIVE " + m.rootEndExclusiveXYZ.join(" "),
      "PARENT_SHAPE_XYZ " + m.rootShapeXYZ.join(" "),
      "PARENT " + v.name.replace(/[^ -~]/g, "?")
    ];
    int(55, labels.length);
    raw.fill(32, 224);
    labels.forEach(
      (s, i) => raw.set(new TextEncoder().encode(s.slice(0, 80)), 224 + i * 80)
    );
    const [nx, ny, nz] = dims, [, row, plane] = v.order.map((a) => v.stride[a - 1]);
    const initial = start.reduce((n, x, i) => n + x * v.stride[i], 0);
    const Type = bin ? Float32Array : v.blocks[0].constructor, capacity = Math.max(1, Math.floor(4194304 / (Type.BYTES_PER_ELEMENT * nx)));
    const parts = [];
    let min = Infinity, max = -Infinity, mean = 0, m2 = 0, count = 0, last = performance.now();
    for (let first = 0; first < ny * nz; first += capacity) {
      const rows = Math.min(capacity, ny * nz - first), buf = new Type(nx * rows);
      for (let j = 0; j < rows; j++) {
        const n = first + j;
        const base = Math.floor(n / ny) * plane + n % ny * row;
        if (bin) {
          binRow(v, buf, j * nx, nx, base * factor, row, plane, factor);
          if ((j & 15) === 0 && performance.now() - last > 60) {
            progress(Math.floor(100 * n / (ny * nz)));
            await new Promise((done) => setTimeout(done, 0));
            last = performance.now();
          }
          continue;
        }
        let p = initial + base, remain = nx, dest = j * nx;
        while (remain) {
          const block = v.blocks[Math.floor(p / chunk)], offset = p % chunk, len = Math.min(remain, block.length - offset);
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
        progress(Math.round(100 * (first + rows) / (ny * nz)));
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
  exports.LocalVolumeSource = LocalVolumeSource;
  exports.VolumeSource = VolumeSource;
  exports.angstromToNm = angstromToNm;
  exports.binMRC = binMRC;
  exports.binRow = binRow;
  exports.chunk = chunk;
  exports.cropInfo = cropInfo;
  exports.cropMRC = cropMRC;
  exports.distanceNm = distanceNm;
  exports.fromWorld = fromWorld;
  exports.histogram = histogram;
  exports.levels = levels;
  exports.origin = origin;
  exports.parseHeader = parseHeader;
  exports.readMRC = readMRC;
  exports.toOriginal = toOriginal;
  exports.toParent = toParent;
  exports.toWorking = toWorking;
  exports.toWorld = toWorld;
  exports.validSpacing = validSpacing;
  exports.voxel = voxel;
  Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
  return exports;
}
var Science = createScience({});
