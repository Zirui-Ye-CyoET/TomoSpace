// Live dependencies: $, D, P, R, clamp, copy, crop, current, draftBounds, drag, draw, enabled, face, full, historyROI, items, lastPanel, listItems, listSelectionActive, measuring, overlapsSlab, pending, picked, planeHit, removed, render, resetZoom, revealInstance, roiFolder, ruler, sequence, showTool, toParent, toggle, viewBox, views, visible
export function createRoi(ctx) {
  function analysisBounds(box = ctx.viewBox()) {
    return {
      start: box[0].slice(),
      endExclusive: box[1].slice(),
      parentStartXYZ: ctx.toParent(box[0]),
      parentEndExclusiveXYZ: ctx.toParent(box[1]),
    };
  }
  function validBounds(box) {
    return (
      Array.isArray(box) &&
      box.length === 2 &&
      box.every(
        (p) => Array.isArray(p) && p.length === 3 && p.every(Number.isInteger),
      ) &&
      ctx.D.every(
        (n, i) => box[0][i] >= 0 && box[0][i] < box[1][i] && box[1][i] <= n,
      )
    );
  }
  function insideROI(v, x, y) {
    if (!ctx.visible() || ctx.draw || !ctx.overlapsSlab(ctx.R)) return false;
    if (v.a) {
      if (!v.rect) return false;
      const [l, t, w, h] = v.rect;
      return x >= l && x <= l + w && y >= t && y <= t + h;
    }
    // A projected box is the intersection of strips parallel to its three edge directions.
    return v.basis.every(([a, b]) => {
      const offsets = v.edges
        .flatMap(({ p, q }) => [p, q])
        .map(([u, w]) => a * (w - y) - b * (u - x));
      return Math.min(...offsets) <= 0 && Math.max(...offsets) >= 0;
    });
  }
  function centerROI() {
    ctx.P = ctx.D.map((_, i) => Math.floor((ctx.R[0][i] + ctx.R[1][i]) / 2));
  }
  function beginROI() {
    if (ctx.crop) ctx.draftBounds = ctx.copy(ctx.viewBox());
    else if (!ctx.draw && !ctx.pending) ctx.draftBounds = null;
    ctx.showTool("roiPanel");
    ctx.listSelectionActive = false;
    ctx.lastPanel = "roi";
    ctx.measuring = false;
    ctx.ruler = null;
    if (ctx.crop) ctx.resetZoom();
    ctx.pending = false;
    ctx.picked = false;
    ctx.enabled = true;
    ctx.draw = true;
    ctx.crop = false;
    ctx.R = ctx.copy(ctx.viewBox());
    ctx.historyROI = [];
    if (ctx.$("section.max article.big") === ctx.views[2].c.parentElement)
      ctx.toggle(null);
    ctx.render();
  }
  function cancelROI() {
    ctx.draftBounds = null;
    ctx.pending = false;
    ctx.draw = false;
    ctx.R = ctx.items[ctx.current]?.bounds ?? ctx.copy(ctx.full);
    ctx.historyROI = ctx.items[ctx.current]?.history ?? [];
  }
  function removeROI() {
    if (ctx.pending) {
      beginROI();
      return;
    }
    if (!ctx.picked || !ctx.visible() || ctx.draw || ctx.current < 0) return;
    const [item] = ctx.items.splice(ctx.current, 1);
    ctx.removed.push({ item, index: ctx.current, stamp: ++ctx.sequence });
    ctx.current = ctx.items.findIndex((m) => m.folder === ctx.roiFolder);
    ctx.picked = false;
    ctx.crop = false;
    ctx.enabled = ctx.current >= 0;
    cancelROI();
    ctx.listItems();
    ctx.render();
  }
  function storeDraft() {
    if (!ctx.pending) return;
    ctx.items.push({
      folder: ctx.roiFolder,
      checked: false,
      bounds: ctx.R,
      history: ctx.historyROI,
      created: ++ctx.sequence,
    });
    ctx.current = ctx.items.length - 1;
    ctx.listItems();
    ctx.revealInstance("roi", ctx.items[ctx.current]);
  }
  function saveNext() {
    if (!ctx.pending) return;
    storeDraft();
    beginROI();
  }
  function roiName(i) {
    return "ROI " + String(i + 1).padStart(3, "0");
  }
  function remember() {
    ctx.historyROI.push({
      box: ctx.copy(ctx.R),
      stamp: ++ctx.sequence,
      point: ctx.drag?.target?.translate ? ctx.P.slice() : null,
    });
  }
  function moveBox(v, target, dx, dy) {
    const [lo, hi] = ctx.drag.b;
    function shift(d, n) {
      const [a, b] = ctx.viewBox(),
        delta = ctx.clamp(Math.round(n), a[d] - lo[d], b[d] - hi[d]);
      ctx.R[0][d] = lo[d] + delta;
      ctx.R[1][d] = hi[d] + delta;
      ctx.P[d] = ctx.clamp(
        ctx.drag.point[d] + delta,
        ctx.R[0][d],
        ctx.R[1][d] - 1,
      );
    }
    if (v.a) {
      shift(v.a[0], dx / target.scale);
      shift(v.a[1], -dy / target.scale);
    } else if (ctx.drag.vertical) {
      if (Math.abs(target.basis[2][1]) > 1e-8)
        shift(2, dy / target.basis[2][1]);
    } else {
      const [[a, b], [c, d]] = target.basis,
        det = a * d - b * c;
      if (Math.abs(det) < 1e-8) return;
      shift(0, (d * dx - c * dy) / det);
      shift(1, (a * dy - b * dx) / det);
    }
  }
  function hit(v, x, y) {
    if (ctx.crop || !ctx.visible() || ctx.draw || (v.a && !v.rect)) return;
    if (v.a) {
      if (ctx.crop) return;
      const [l, t, w, h] = v.rect;
      if (x < l - 7 || x > l + w + 7 || y < t - 7 || y > t + h + 7) return;
      const faces = [];
      if (
        Math.min(Math.abs(x - l), Math.abs(x - l - w)) <=
          Math.min(7, w * 0.26) ||
        x < l ||
        x > l + w
      )
        faces.push([v.a[0], +(x > l + w / 2)]);
      if (
        Math.min(Math.abs(y - t), Math.abs(y - t - h)) <=
          Math.min(7, h * 0.26) ||
        y < t ||
        y > t + h
      )
        faces.push([v.a[1], +(y < t + h / 2)]);
      if (faces.length)
        return {
          faces,
          scale: v.scale,
          cursor:
            faces.length === 2
              ? faces[0][1] === faces[1][1]
                ? "nesw-resize"
                : "nwse-resize"
              : faces[0][0] === v.a[0]
                ? "ew-resize"
                : "ns-resize",
        };
      if (insideROI(v, x, y))
        return { translate: true, scale: v.scale, cursor: "move" };
    } else {
      if (!v.handles?.length) return;
      const cx = (v.handles[0].x + v.handles[1].x) / 2,
        cy = (v.handles[0].y + v.handles[1].y) / 2;
      if (Math.hypot(x - cx, y - cy) < 5)
        return { translate: true, basis: v.basis, cursor: "move" };
      const dot = v.handles.find((h) => Math.hypot(x - h.x, y - h.y) < 9);
      if (dot) return { dot, cursor: "grab" };
      let best = 7,
        result;
      for (const { p, q, faces } of v.edges) {
        const a = q[0] - p[0],
          b = q[1] - p[1],
          u = ctx.clamp(
            ((x - p[0]) * a + (y - p[1]) * b) / (a * a + b * b),
            0,
            1,
          );
        const dist = Math.hypot(x - p[0] - a * u, y - p[1] - b * u);
        if (dist < best) {
          best = dist;
          result = { faces, basis: v.basis, cursor: "move" };
        }
      }
      return (
        result ||
        (insideROI(v, x, y) && !ctx.planeHit(v, x, y)
          ? { translate: true, basis: v.basis, cursor: "move" }
          : null)
      );
    }
  }
  function resize(v, target, x, y) {
    const { faces, basis, scale, dot } = target;
    const set = ([d, t], delta) =>
      ctx.face(t, d, Math.round(ctx.drag.b[t][d] + delta));
    if (dot) {
      const { a, b, d, t } = dot;
      if (a * a + b * b < 1e-10) return;
      set([d, t], (x * a + y * b) / (a * a + b * b));
      return;
    }
    if (v.a) {
      for (const f of faces) set(f, (f[0] === v.a[0] ? x : -y) / scale);
      return;
    }
    const [[a, b], [c, d]] = faces.map(([i]) => basis[i]);
    const det = a * d - b * c;
    if (Math.abs(det) < 0.12 * Math.hypot(a, b) * Math.hypot(c, d)) {
      const f = Math.hypot(a, b) > Math.hypot(c, d) ? faces[0] : faces[1];
      const [u, w] = basis[f[0]];
      set(f, (x * u + y * w) / (u * u + w * w));
      return;
    }
    set(faces[0], (x * d - y * c) / det);
    set(faces[1], (a * y - b * x) / det);
  }
  return {
    analysisBounds,
    validBounds,
    insideROI,
    centerROI,
    beginROI,
    cancelROI,
    removeROI,
    storeDraft,
    saveNext,
    roiName,
    remember,
    moveBox,
    hit,
    resize,
  };
}
