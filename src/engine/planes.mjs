// Live dependencies: D, P, clamp, drag, inBounds, maskAt, render, usingMask, viewBox, volume, voxel
export function createPlanes(ctx) {
  function planeHit(v, x, y) {
    let nearest = -Infinity,
      hit = null;
    for (const f of v.faces || []) {
      const { i, j, center, lo, hi, project } = f,
        [cx, cy] = project(center);
      const [[a, b], [c, d]] = [v.basis[i], v.basis[j]],
        det = a * d - b * c;
      if (Math.abs(det) < 1e-9) continue;
      const p = center.slice();
      p[i] += ((x - cx) * d - (y - cy) * c) / det;
      p[j] += ((y - cy) * a - (x - cx) * b) / det;
      const z = project(p)[2];
      if (z >= nearest && ctx.inBounds(p, [lo, hi])) {
        nearest = z;
        hit = {
          axis: f.k,
          point: p.map((n, i) => ctx.clamp(Math.floor(n), lo[i], hi[i] - 1)),
        };
      }
    }
    return hit;
  }
  function paintPlaneFallback(g, faces, basis, toward) {
    const parts = [];
    for (const { i, j, center, lo, hi, img, project } of faces) {
      for (const left of [0, 1])
        for (const lower of [0, 1]) {
          const x = left ? lo[i] : center[i],
            y = lower ? center[j] : hi[j];
          const w = (left ? center[i] : hi[i]) - x,
            h = y - (lower ? lo[j] : center[j]);
          const p = center.slice();
          p[i] = x;
          p[j] = y;
          const [tx, ty] = project(p),
            [a, b] = basis[i],
            [c, d] = basis[j];
          const order =
            Number((left ? -1 : 1) * toward[i] > 0) +
            Number((lower ? -1 : 1) * toward[j] > 0);
          parts.push({
            order,
            paint() {
              g.save();
              g.setTransform(a, b, -c, -d, tx, ty);
              g.drawImage(img, x, ctx.D[j] - y, w, h, 0, 0, w, h);
              g.restore();
            },
          });
        }
    }
    parts.sort((a, b) => a.order - b.order).forEach((part) => part.paint());
  }
  function pickPlane(v, x, y) {
    return planeHit(v, x, y)?.point || null;
  }
  function slidePlane(v, e) {
    const d = ctx.drag,
      k = d.axis,
      [a, b] = v.basis[k],
      length = Math.hypot(a, b);
    const x = e.offsetX - d.x,
      y = e.offsetY - d.y;
    if (!d.moved && Math.hypot(x, y) < 3) return;
    d.moved = true;
    const [lo, hi] = ctx.viewBox();
    const delta =
      length < 0.1 * v.fit
        ? -y / Math.max(0.2, v.fit)
        : (a * x + b * y) / (length * length);
    const n = ctx.clamp(Math.round(d.index + delta), lo[k], hi[k] - 1);
    if (ctx.P[k] !== n) {
      ctx.P[k] = n;
      ctx.render();
    }
  }
  function packDensity(lo, hi, size) {
    const data = new Float32Array(size[0] * size[1] * size[2]),
      masked = ctx.usingMask();
    const coord = size.map((n, i) =>
      Int32Array.from(
        { length: n },
        (_, j) => lo[i] + Math.floor(((j + 0.5) * (hi[i] - lo[i])) / n),
      ),
    );
    const [sx, sy, sz] = ctx.volume.stride;
    let n = 0;
    for (const z of coord[2])
      for (const y of coord[1]) {
        const base = z * sz + y * sy;
        for (let i = 0; i < size[0]; i++) {
          const x = coord[0][i];
          data[n++] =
            masked && !ctx.maskAt(x, y, z)
              ? NaN
              : ctx.voxel(ctx.volume, base + x * sx);
        }
      }
    return data;
  }
  return { planeHit, paintPlaneFallback, pickPlane, slidePlane, packDensity };
}
