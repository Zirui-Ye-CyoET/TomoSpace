// Column vectors, following RELION 5 src/jaz/math/Euler_angles_relion.h
// and ParticleSet::getMatrix3x3 (local particle to tomogram).
const rad = Math.PI / 180,
  xyz = ["X", "Y", "Z"],
  abc = ["Rot", "Tilt", "Psi"];
const mul = (v, s) => v.map((x) => x * s),
  dot = (v, w) => v.reduce((s, x, i) => s + x * w[i], 0);
const add = (a, b) => a.map((x, i) => x + b[i]),
  sub = (a, b) => a.map((x, i) => x - b[i]);
const cross = ([a, b, c], [d, e, f]) => [
  b * f - c * e,
  c * d - a * f,
  a * e - b * d,
];
function unit(v) {
  const n = Math.hypot(...v);
  if (!Number.isFinite(n) || n < 1e-7)
    throw Error("Choose distinct, non-collinear points");
  return mul(v, 1 / n);
}
export function relMatrix([r, t, p]) {
  const [a, b, c] = [r, t, p].map((v) => Math.cos(v * rad)),
    [d, e, f] = [r, t, p].map((v) => Math.sin(v * rad));
  return [
    [c * b * a - f * d, -f * b * a - c * d, e * a],
    [c * b * d + f * a, -f * b * d + c * a, e * d],
    [-c * e, f * e, b],
  ];
}
export function relAngles([x, y, z]) {
  const s = Math.hypot(z[0], z[1]);
  return [
    s < 1e-10 ? 0 : Math.atan2(y[2], x[2]),
    Math.atan2(s, z[2]),
    s < 1e-10 ? Math.atan2(y[0], y[1]) : Math.atan2(z[1], -z[0]),
  ].map((v) => {
    const degrees = v / rad;
    // Use one representation at the STAR precision boundary after grid rotations.
    return degrees.toFixed(9) === "-180.000000000" ? 180 : degrees;
  });
}
export function relApply(m, p) {
  return p.map((_, i) =>
    dot(
      m.map((a) => a[i]),
      p,
    ),
  );
}
const product = (a, b) => b.map((v) => relApply(a, v));
export function relFrame(r, spacing, roll = 0, flip = false) {
  if (!r.tail) return null;
  const physical = (v) => v.map((x, i) => x * spacing[i]);
  const z = unit(physical(sub(flip ? r.tail : r.head, flip ? r.head : r.tail)));
  const ref = r.side
    ? physical(sub(r.side, r.tail))
    : Math.abs(z[2]) > 0.999999
      ? [1, 0, 0]
      : [0, 0, 1];
  const y = unit(cross(z, ref)),
    x = cross(y, z);
  const u = add(mul(x, Math.cos(roll * rad)), mul(y, Math.sin(roll * rad)));
  return [u, cross(z, u), z];
}
function num(v) {
  if (v == null || !String(v).trim() || !Number.isFinite(+v))
    throw Error("Invalid or missing STAR number: " + String(v).slice(0, 32));
  return +v;
}
function triple(row, keys) {
  return keys.some((k) => k in row) ? keys.map((k) => num(row[k])) : null;
}
export function relParse(text) {
  // STAR subset for RELION. Keep quoted tokens distinct from loop delimiters.
  const words = [];
  for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    if (line.startsWith(";"))
      throw Error("Multiline STAR values are unsupported");
    const re = /\s*(?:'([^']*)'(?=\s|$)|"([^"]*)"(?=\s|$)|(\S+))/gy;
    let m;
    while ((m = re.exec(line))) {
      if (m[3]?.startsWith("#")) break;
      if (/^['"]/.test(m[3])) throw Error("Bad STAR quotes");
      words.push({ v: m[1] ?? m[2] ?? m[3], key: m[3] || "" });
    }
  }
  const meta = [],
    rows = [],
    refs = [];
  const control = (i) =>
    i >= words.length || /^(?:_|data_|loop_|stop_)/i.test(words[i].key);
  for (let i = 0; i < words.length;) {
    const token = words[i++].key;
    if (/^_rlnTomo(Particles|Tomograms)File$/i.test(token)) {
      refs.push(words[i++]?.v);
      continue;
    }
    if (!/^loop_$/i.test(token)) continue;
    const keys = [];
    while (words[i]?.key.startsWith("_"))
      keys.push(words[i++].key.replace(/^_rln/, ""));
    if (!keys.length || new Set(keys).size !== keys.length)
      throw Error("Bad STAR labels");
    const particle =
      keys.includes("CenteredCoordinateXAngst") || keys.includes("CoordinateX");
    const global = keys.includes("TomoName") && keys.includes("TomoSizeX");
    while (!control(i)) {
      const o = Object.create(null);
      for (const k of keys) {
        if (control(i) && !words[i]?.key.startsWith("_"))
          throw Error("Incomplete STAR row");
        o[k] = words[i++].v;
      }
      if (global) {
        meta.push({
          name: o.TomoName,
          size: triple(
            o,
            xyz.map((x) => "TomoSize" + x),
          ),
          pixel: num(o.TomoTiltSeriesPixelSize),
          bin: o.TomoTomogramBinning ? num(o.TomoTomogramBinning) : null,
          files: Object.keys(o)
            .filter((k) =>
              /^Tomo(ReconstructedTomogram|DenoisedTomogram)/.test(k),
            )
            .map((k) => o[k]),
        });
      }
      if (!particle) continue;
      const centered = "CenteredCoordinateXAngst" in o;
      const name = o.TomoName || o.MicrographName;
      if (!name || ["?", "."].includes(name))
        throw Error("Missing tomogram name");
      const pos = triple(
        o,
        xyz.map((x) =>
          centered ? "CenteredCoordinate" + x + "Angst" : "Coordinate" + x,
        ),
      );
      const a = triple(
          o,
          abc.map((x) => "TomoSubtomogram" + x),
        ),
        b = triple(
          o,
          abc.map((x) => "Angle" + x),
        );
      const origin = xyz.map((x) => num(o["Origin" + x + "Angst"] ?? 0)),
        px = xyz.map((x) => num(o["Origin" + x] ?? 0));
      if (centered && px.some(Boolean))
        throw Error("Use Angstrom origins for RELION 5");
      rows.push({
        name,
        pos,
        centered,
        a,
        b,
        origin,
        px,
        cls: num(o.ClassNumber ?? 1),
        id: o.TomoParticleName || o.ImageName,
      });
    }
  }
  return { meta, rows, refs };
}
export const relStem = (s) =>
  s
    .split(/[\\/]/)
    .pop()
    .replace(/\.(mrcs?|rec|map|st)$/i, "");
export function relMatch(file, meta) {
  const stem = relStem(file).toLowerCase();
  const exact = meta.filter((m) =>
    [m.name, ...(m.files || [])].some((n) => relStem(n).toLowerCase() === stem),
  );
  const match = exact.length
    ? exact
    : meta.filter((m) => {
        const n = relStem(m.name).toLowerCase();
        return (
          n.length >= 3 &&
          (" " + stem + " ")
            .split(n)
            .some(
              (part, i, all) =>
                i > 0 &&
                /[^a-z0-9]$/.test(all[i - 1]) &&
                /^[^a-z0-9]/.test(part),
            )
        );
      });
  if (match.length > 1) throw Error("Ambiguous match: " + file);
  return match[0];
}
export function relGrid({
  dims,
  spacing,
  name,
  bin,
  pixel,
  size,
  offset = [0, 0, 0],
  sign = [1, 1, 1],
  out = 1,
  confirmed = false,
}) {
  const steps = [bin, pixel, out, ...size, ...dims];
  if (
    !name.trim() ||
    [size, dims, spacing, offset, sign].some((v) => v.length !== 3) ||
    !size.every(Number.isInteger) ||
    steps.some((x) => !Number.isFinite(x) || x <= 0) ||
    !offset.every(Number.isFinite) ||
    !sign.every((x) => Math.abs(x) === 1)
  )
    throw Error("Check name, binning, dimensions and pixel size");
  if (
    !confirmed &&
    (dims.some((x, i) => Math.abs(x * bin - size[i]) > 0.001) ||
      spacing.some((x) => !(x > 0) || Math.abs(x / (pixel * bin) - 1) > 0.005))
  )
    throw Error(
      name +
        ": grid mismatch. Check crop, pixel size and flips, then confirm mapping.",
    );
  const point = (p, inverse) =>
    p.map((x, k) => {
      const origin = offset[k] + (sign[k] < 0 ? (dims[k] - 1) * bin : 0);
      return inverse
        ? ((x - origin) * sign[k]) / bin
        : origin + sign[k] * x * bin;
    });
  const transform = (m) =>
    m.map((u, j) =>
      u.map(
        (x, i) => x * sign[i] * (j === 1 ? sign[0] * sign[1] * sign[2] : 1),
      ),
    );
  return {
    name,
    step: pixel * bin,
    transform,
    encode: (p, v) => {
      const q = point(p, false);
      if (
        q.some(
          (x, i) =>
            !Number.isFinite(x) || x < -0.500001 || x > size[i] - 0.499999,
        )
      )
        throw Error(name + ": outside bin-1 grid. Check crop and offset.");
      return q.map((x, i) => (v === 5 ? (x - size[i] / 2) * pixel : x / out));
    },
    decode: (row) => {
      const A = relMatrix(row.a || [0, 0, 0]);
      const shift = relApply(A, row.origin);
      const q = row.pos.map((x, i) =>
        row.centered
          ? (x - shift[i]) / pixel + size[i] / 2
          : (x - row.px[i]) * out - shift[i] / pixel,
      );
      const center = point(q, true);
      if (center.some((x, i) => x < -0.500001 || x > dims[i] - 0.499999))
        throw Error(
          name + ": particle outside grid. Check origin and binning.",
        );
      const r = {};
      if (row.a || row.b) {
        const M = product(A, relMatrix(row.b || [0, 0, 0])),
          [x, , z] = transform(M);
        Object.assign(r, {
          tail: sub(center, mul(z, 4)),
          head: add(center, mul(z, 4)),
          side: add(center, mul(x, 4)),
          rel: { a: row.a, b: row.b },
        });
      }
      return { center, r };
    },
  };
}
export function relWrite(rows, v, quote) {
  if (!rows.length) throw Error("No particles match the selection");
  const directed = !!rows[0].frame;
  const keys = [
    v === 5 ? "TomoName" : "MicrographName",
    ...xyz.map((x) =>
      v === 5 ? "CenteredCoordinate" + x + "Angst" : "Coordinate" + x,
    ),
    "ClassNumber",
  ];
  if (directed)
    keys.push(
      ...(v === 5 ? abc.map((k) => "TomoSubtomogram" + k) : []),
      ...abc.map((k) => "Angle" + k),
    );
  const lines = [
    v === 5 ? "data_particles" : "data_",
    "",
    "loop_",
    ...keys.map((k, i) => "_rln" + k + " #" + (i + 1)),
  ];
  for (const { name, pos, frame, cls, rel } of rows) {
    if (!!frame !== directed)
      throw Error("Separate undirected particles before writing STAR");
    const values = [...pos, cls];
    if (frame) {
      const zero = [0, 0, 0],
        a = rel?.a || zero,
        b = rel?.b || zero;
      const keep =
        rel &&
        product(relMatrix(a), relMatrix(b))
          .flat()
          .every((x, i) => Math.abs(x - frame.flat()[i]) < 1e-8);
      values.push(
        ...(v === 5
          ? keep
            ? [...a, ...b]
            : [...relAngles(frame), ...zero]
          : relAngles(frame)),
      );
    }
    lines.push(
      [quote(name), ...values.map((n) => Number(num(n).toFixed(9)))].join(" "),
    );
  }
  return lines.join("\n") + "\n";
}
