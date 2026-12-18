export function toParent(point, v) {
  return point.map((x, i) => x + (v?.offsetXYZ?.[i] || 0));
}
export function origin(h, l, axes, step) {
  const o = [49, 50, 51].map((i) => h.getFloat32(4 * i, l));
  return o.some((x) => x !== 0)
    ? o
    : step.map(
        (s, i) =>
          h.getInt32(4 * (4 + axes.indexOf(i + 1)), l) * (s > 0 ? s : 1),
      );
}

export function toWorking(p, start, factor = 1) {
  return p.map((x, i) => (x - start[i] + 0.5) / factor - 0.5);
}
export function toOriginal(p, start, factor = 1) {
  return p.map((x, i) => start[i] + (x + 0.5) * factor - 0.5);
}
export function toWorld(p, origin, spacing) {
  return p.map((x, i) => origin[i] + x * spacing[i]);
}
export function fromWorld(p, origin, spacing) {
  return p.map((x, i) => (x - origin[i]) / spacing[i]);
}
export function angstromToNm(x) {
  return Number.isFinite(x) && x > 0 ? x / 10 : 0;
}
export const validSpacing = (x) => Number.isFinite(x) && x > 0;
export function distanceNm(n, step) {
  return validSpacing(step) ? Number(((n * step) / 10).toFixed(3)) : "?";
}
