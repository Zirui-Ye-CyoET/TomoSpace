import { relFrame } from "./relion.mjs";
// Source XYZ voxel centers. Labels, display names and array positions are mutable.
export const annotationId = () => crypto.randomUUID();
export function identify(o) {
  o.uid ??= annotationId();
  o.records ??= [];
  while (o.records.length < o.items.length)
    o.records.push({ uid: annotationId() });
  return o;
}
export const midpoint = (a, b) => a.map((x, k) => (x + b[k]) / 2);
const delta = (a, b) => a.map((x, k) => x - b[k]);
export function direction(tail, head, spacing = [1, 1, 1]) {
  const d = delta(head, tail).map((x, k) => x * spacing[k]),
    length = Math.hypot(...d);
  if (!Number.isFinite(length) || length < 1e-8)
    throw Error("Choose distinct endpoints.");
  return { length, unit: d.map((x) => x / length) };
}
export function validateRecords(o, ids) {
  if (
    o.records !== undefined &&
    (!Array.isArray(o.records) || o.records.length !== o.items.length)
  )
    throw Error("Invalid annotation count");
  identify(o);
  for (const r of [o, ...o.records]) {
    if (
      typeof r?.uid !== "string" ||
      !/^[-a-zA-Z0-9_]{1,90}$/.test(r.uid) ||
      ids.has(r.uid)
    )
      throw Error("Invalid or duplicate ID");
    ids.add(r.uid);
  }
  o.records.forEach((r, i) => {
    if (r.qc && !["Accepted", "Uncertain", "Rejected"].includes(r.qc))
      throw Error("Invalid review");
    if (r.side) {
      if (
        !r.tail ||
        !Array.isArray(r.side) ||
        r.side.length !== 3 ||
        !r.side.every(Number.isFinite)
      )
        throw Error("Invalid side point");
      relFrame(r, [1, 1, 1]);
    }
    if (!r.tail && !r.head) return;
    if (
      o.type ||
      ![r.tail, r.head].every(
        (p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite),
      )
    )
      throw Error("Invalid endpoints");
    direction(r.tail, r.head);
    if (
      midpoint(r.tail, r.head).some(
        (x, k) => Math.abs(x - o.items[i][0][k]) > 1e-6,
      )
    )
      throw Error("Center mismatch");
  });
}
export function moveParticle(record, center, part, p, dims) {
  if (!record.tail) {
    center.splice(0, 3, ...p);
    return;
  }
  const shift = delta(p, center);
  const moved = (k) =>
    part === "center"
      ? record[k].map((x, i) => x + shift[i])
      : part === k
        ? p
        : record[k];
  const tail = moved("tail"),
    head = moved("head");
  if ([tail, head].some((q) => q.some((x, k) => x < 0 || x > dims[k] - 1)))
    throw Error("Endpoint outside volume.");
  direction(tail, head);
  if (record.side) {
    const side = moved("side");
    relFrame({ tail, head, side }, [1, 1, 1]);
    record.side = side;
  }
  Object.assign(record, { tail, head });
  center.splice(0, 3, ...midpoint(tail, head));
}
// PEET Y reference. Rotate around Y first, tilt about X, then set azimuth about Z.
// Return degrees in motive-list column order Z1, Z3, X2.
export function motiveAngles(axis, roll = 0) {
  const [x, y, z] = axis,
    h = Math.hypot(x, y),
    n = Math.hypot(h, z);
  if (!n) throw Error("Missing axis");
  const a = h ? Math.atan2(-x, y) : -Math.PI / 2,
    b = Math.atan2(z, h);
  const c = Math.cos(roll),
    s = Math.sin(roll),
    v = Math.cos(b),
    w = Math.sin(b);
  const u = Math.cos(a),
    t = Math.sin(a),
    d = v * c;
  const theta = Math.acos(Math.max(-1, Math.min(1, d)));
  const singular = Math.abs(Math.sin(theta)) < 3e-8;
  const phi = singular
    ? Math.atan2(Math.sign(d) * (t * c + u * w * s), u * c - t * w * s)
    : Math.atan2(-v * s, w);
  const psi = singular ? 0 : Math.atan2(u * s + t * w * c, u * w * c - t * s);
  return [phi, psi, theta].map((r) => (r * 180) / Math.PI);
}
export function particleTables(o, spacing, accepted = false, random = false) {
  const rows = [],
    axes = [],
    motl = [
      "CCC,reserved,reserved,pIndex,wedgeWT,adjCCC,NA,NA,NA,NA,xOffset,yOffset,zOffset,NA,NA,oldClass,EulerZ(1),EulerZ(3),EulerX(2),class,CREATED WITH TomoSpace",
    ];
  const coords = [
    "id,mode,qc,centerX,centerY,centerZ,tailX,tailY,tailZ,headX,headY,headZ,unitX,unitY,unitZ,lengthAngstrom,peetRow",
  ];
  validateRecords(o, new Set());
  o.records.forEach((r, i) => {
    if (accepted && r.qc !== "Accepted") return;
    const center = o.items[i][0],
      row = { ...r, center };
    rows.push(row);
    let physical;
    if (r.tail) {
      const axis = delta(r.head, r.tail);
      if (spacing.every((x) => x > 0 && Number.isFinite(x)))
        physical = direction(r.tail, r.head, spacing);
      axes.push(axis.join(","));
      row.index = axes.length;
      row.roll = random ? Math.random() * Math.PI * 2 : 0;
      motl.push(
        [
          1,
          0,
          0,
          row.index,
          1,
          ...Array(11).fill(0),
          ...motiveAngles(axis, row.roll),
          0,
        ].join(","),
      );
    }
    const blank = ["", "", ""];
    coords.push(
      [
        r.uid,
        r.tail ? "directed" : "center",
        r.qc || "",
        ...center,
        ...(r.tail || blank),
        ...(r.head || blank),
        ...(physical?.unit || blank),
        physical?.length ?? "",
        row.index ?? "",
      ].join(","),
    );
  });
  if (!rows.length) throw Error("No matching particles.");
  return {
    rows,
    directed: rows.filter((r) => r.tail),
    motl: motl.join("\n"),
    axes: axes.join("\n"),
    coords: coords.join("\n"),
  };
}
// Rasterize bounded YX sections only, including anisotropic sources.
export function spherePlanes(point, radius, spacing, box, emit) {
  const r = spacing.map((s) => radius / s);
  const lo = point.map((p, k) => Math.max(box[0][k], Math.ceil(p - r[k])));
  const hi = point.map((p, k) => Math.min(box[1][k], Math.floor(p + r[k]) + 1));
  const [w, h, d] = delta(hi, lo);
  if (Math.min(w, h, d) <= 0) return;
  if (w * h * d > 32000000) throw Error("Reduce radius or crop first.");
  for (let z = lo[2]; z < hi[2]; z++) {
    const mask = new Uint8Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (
          ((lo[0] + x - point[0]) / r[0]) ** 2 +
            ((lo[1] + y - point[1]) / r[1]) ** 2 +
            ((z - point[2]) / r[2]) ** 2 <=
          1
        )
          mask[y * w + x] = 1;
    emit(mask, z, [lo, hi]);
  }
}
export function components(mask, size, origin, minSize = 1) {
  const [w, h] = size,
    plane = w * h,
    stack = [],
    out = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start]) continue;
    const push = (i) => {
      if (mask[i]) {
        mask[i] = 0;
        stack.push(i);
      }
    };
    push(start);
    let count = 0,
      X = 0,
      Y = 0,
      Z = 0;
    while (stack.length) {
      const p = stack.pop(),
        x = p % w,
        y = Math.floor(p / w) % h,
        z = Math.floor(p / plane);
      count++;
      X += x;
      Y += y;
      Z += z;
      if (x) push(p - 1);
      if (x < w - 1) push(p + 1);
      if (y) push(p - w);
      if (y < h - 1) push(p + w);
      push(p - plane);
      push(p + plane);
    }
    if (count >= minSize)
      out.push({
        point: [X, Y, Z].map((v, k) => v / count + origin[k]),
        count,
      });
    if (out.length > 10000)
      throw Error("Too many components. Increase minimum size.");
  }
  return out;
}

// Bounded 3D editing. Operations use six-neighbor topology in voxel coordinates.
export function refineMask(mask, size, op, other) {
  const [w, h, d] = size,
    plane = w * h;
  if (other)
    return mask.map((v, i) =>
      Number(
        op === "Union"
          ? v || other[i]
          : op === "Intersection"
            ? v && other[i]
            : v && !other[i],
      ),
    );
  if (op === "Invert") return mask.map((v) => 1 - v);
  if (op === "Open" || op === "Close") {
    const open = op === "Open";
    return refineMask(
      refineMask(mask, size, open ? "Erode" : "Dilate"),
      size,
      open ? "Dilate" : "Erode",
    );
  }
  const out = new Uint8Array(mask.length);
  const dilate = op === "Dilate";
  for (let i = 0; i < mask.length; i++) {
    const x = i % w,
      y = Math.floor(i / w) % h;
    if (dilate)
      out[i] =
        mask[i] ||
        (x && mask[i - 1]) ||
        (x < w - 1 && mask[i + 1]) ||
        (y && mask[i - w]) ||
        (y < h - 1 && mask[i + w]) ||
        mask[i - plane] ||
        mask[i + plane] ||
        0;
    else
      out[i] = Number(
        !!(
          mask[i] &&
          x &&
          x < w - 1 &&
          y &&
          y < h - 1 &&
          mask[i + 1] &&
          mask[i - 1] &&
          mask[i + w] &&
          mask[i - w] &&
          mask[i - plane] &&
          mask[i + plane]
        ),
      );
  }
  return out;
}
export function* maskTiles([lo, hi], edge = 64) {
  for (let z = lo[2]; z < hi[2]; z += edge)
    for (let y = lo[1]; y < hi[1]; y += edge)
      for (let x = lo[0]; x < hi[0]; x += edge) {
        const a = [x, y, z];
        yield [a, a.map((n, k) => Math.min(n + edge, hi[k]))];
      }
}
export const physicalDistance = (a, b, spacing) =>
  Math.hypot(...a.map((x, k) => (x - b[k]) * spacing[k]));
// Interpolating curve through measured nodes; chord parameter exponent 1/2.
export function tracePath(input, spacing, smooth) {
  const points = input.filter(
    (p, i) => !i || physicalDistance(p, input[i - 1], spacing) > 1e-7,
  );
  if (!smooth || points.length < 3) return points;
  const path = [points[0]],
    lerp = (a, b, f) => a.map((v, k) => v + (b[k] - v) * f);
  for (let i = 1; i < points.length; i++) {
    const b = points[i - 1],
      c = points[i],
      a = points[i - 2] || lerp(c, b, 2),
      d = points[i + 1] || lerp(b, c, 2);
    const knot = (a, b) => Math.sqrt(physicalDistance(a, b, spacing));
    const l = knot(a, b),
      m = knot(b, c),
      r = knot(c, d);
    for (let k = 1; k <= 16; k++) {
      const t = (m * k) / 16,
        left = lerp(a, b, 1 + t / l),
        mid = lerp(b, c, t / m),
        right = lerp(c, d, (t - m) / r);
      path.push(
        lerp(
          lerp(left, mid, (t + l) / (l + m)),
          lerp(mid, right, t / (m + r)),
          t / m,
        ),
      );
    }
  }
  return path;
}
export function resample(path, spacing, step) {
  if (!(Number.isFinite(step) && step > 0) || path.length < 2)
    throw Error("Choose a curve and positive spacing.");
  const samples = [];
  let length = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i],
      segment = physicalDistance(a, b, spacing);
    if (!segment) continue;
    while (samples.length * step <= length + segment) {
      if (samples.length >= 10000) throw Error("Increase spacing.");
      const f = (samples.length * step - length) / segment;
      samples.push({
        point: a.map((x, k) => x + (b[k] - x) * f),
        tangent: direction(a, b, spacing).unit,
      });
    }
    length += segment;
  }
  if (!samples.length) throw Error("Degenerate curve.");
  return { samples, length };
}

// Inverse of mean-bin voxel-center mapping. Leave fractional edge coordinates intact.
export function rescaleObjects(objects, factor) {
  if (!(factor > 0 && Number.isFinite(factor)))
    throw Error("Invalid coordinate scale");
  const point = (p) => p.map((x) => (x + 0.5) / factor - 0.5);
  return structuredClone(objects).map((o) => {
    identify(o);
    o.items = o.items.map((a) => a.map(point));
    for (const r of o.records)
      if (r.tail) {
        r.tail = point(r.tail);
        r.head = point(r.head);
        if (r.side) r.side = point(r.side);
      }
    if (!o.type) o.size /= factor;
    return o;
  });
}

export function loftTriangles(rows, open) {
  if (rows.length < 2) throw Error("Draw at least two XY contours.");
  const n = rows[0].length,
    faces = [];
  if (
    n < (open ? 2 : 3) ||
    rows.some(
      (a, i) =>
        a.length !== n ||
        a.some((p) => Math.abs(a[0][2] - p[2]) > 0.01) ||
        (i && a[0][2] <= rows[i - 1][0][2]),
    )
  )
    throw Error("Use matching vertex counts and one XY contour per layer.");
  for (let j = 1; j < rows.length; j++)
    for (let i = 0; i < n - Number(!!open); i++) {
      const a = (j - 1) * n + i,
        b = (j - 1) * n + ((i + 1) % n);
      faces.push([a, b, a + n], [b, b + n, a + n]);
    }
  return faces;
}
export function nearestSurface(p, vertices, faces, spacing) {
  const dot = (a, b) => a.reduce((v, x, i) => v + x * b[i], 0);
  const cross = (a, b) =>
    a.map(
      (_, k) =>
        a[(k + 1) % 3] * b[(k + 2) % 3] - a[(k + 2) % 3] * b[(k + 1) % 3],
    );
  const subtract = (a, b) => a.map((x, k) => x - b[k]);
  const rel = vertices.map((a) => a.map((x, k) => (x - p[k]) * spacing[k]));
  let best = null;
  for (const face of faces) {
    const tri = face.map((i) => rel[i]),
      [a, b, c] = tri;
    const normal = cross(subtract(b, a), subtract(c, a)),
      len = Math.hypot(...normal);
    if (len < 1e-9) continue;
    const unit = normal.map((x) => x / len),
      d = dot(a, unit);
    if (best && Math.abs(d) >= best.distance) continue;
    let closest = unit.map((x) => x * d);
    const edges = tri.map((x, i) => subtract(tri[(i + 1) % 3], x));
    if (
      edges.some(
        (edge, i) => dot(normal, cross(edge, subtract(closest, tri[i]))) < 0,
      )
    ) {
      let min = Infinity;
      edges.forEach((edge, i) => {
        const a = tri[i],
          u = Math.min(1, Math.max(0, -dot(a, edge) / dot(edge, edge)));
        const q = a.map((v, j) => v + u * edge[j]),
          dist = dot(q, q);
        if (dist < min) {
          min = dist;
          closest = q;
        }
      });
    }
    const distance = Math.hypot(...closest);
    if (!best || distance < best.distance) best = { distance, unit, face };
  }
  if (!best) throw Error("Degenerate surface.");
  return best;
}
