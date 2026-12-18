export function sliceBasis(angles) {
  const [x, y, z] = angles.map((a) => (a * Math.PI) / 180);
  const cx = Math.cos(x),
    sx = Math.sin(x),
    cy = Math.cos(y),
    sy = Math.sin(y),
    cz = Math.cos(z),
    sz = Math.sin(z);
  return [
    [cy * cz, -cy * sz, sy],
    [cx * sz + sx * sy * cz, cx * cz - sx * sy * sz, -sx * cy],
    [sx * sz - cx * sy * cz, sx * cz + cx * sy * sz, cx * cy],
  ].map((row) => row.map((n) => (Math.abs(n) < 1e-14 ? 0 : n)));
}
export function camera(v, w, h, lo, hi, units, angle, elevation) {
  const span = Math.hypot(...hi.map((n, i) => (n - lo[i]) * units[i]));
  const m = v.zoom ?? Math.max(1, Math.min(w, h) - 20) / span;
  v.fit = Math.max(1, Math.min(w, h) - 20) / span;
  const c = Math.cos(angle),
    s = Math.sin(angle),
    ce = Math.cos(elevation),
    se = Math.sin(elevation);
  const right = [c, -s, 0],
    down = [-s * se, -c * se, -ce],
    toward = [-s * ce, -c * ce, se];
  const basis = (v.basis = units.map((u, i) => [
    m * u * right[i],
    m * u * down[i],
  ]));
  const proj = (p) => {
    let x = w / 2 + v.pan[0],
      y = h / 2 + v.pan[1],
      z = 0;
    for (let i = 0; i < 3; i++) {
      const t = p[i] - (lo[i] + hi[i]) / 2;
      x += t * basis[i][0];
      y += t * basis[i][1];
      z += (t * units[i] * toward[i]) / span;
    }
    return [x, y, z];
  };
  return { right, down, toward, m, basis, proj };
}
