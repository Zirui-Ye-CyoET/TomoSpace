// Live dependencies: $, P, R, analysisBounds, anchor, axes, clamp, copy, crop, current, depthPoint, drag, draw, enabled, exitPicking, folder, full, geometry, historyROI, items, listItems, listSignature, measureUndo, measures, measuring, metric, oblique, pending, picked, promote, render, resetZoom, revealInstance, roiFolder, ruler, sequence, showTool, sliceExtents, slicerMode, toParent, validBounds, viewBox, views
export function createMeasurement(ctx) {
  function measureText(m) {
    if (m.space) {
      const delta = m.start.map((x, i) => m.end[i] - x),
        s = ctx.metric();
      if (delta.some((d, i) => d && !(Number.isFinite(s[i]) && s[i] > 0)))
        return Math.hypot(...delta).toFixed(2) + " vox";
      return (
        (Math.hypot(...delta.map((d, i) => (d ? d * s[i] : 0))) / 10).toFixed(
          2,
        ) + " nm"
      );
    }
    const [i, j] = m.v.a,
      dx = Math.abs(m.end[0] - m.start[0]),
      dy = Math.abs(m.end[1] - m.start[1]),
      spacing = ctx.metric();
    function length(w, h) {
      if (
        (w && !(Number.isFinite(spacing[i]) && spacing[i] > 0)) ||
        (h && !(Number.isFinite(spacing[j]) && spacing[j] > 0))
      )
        return Math.hypot(w, h).toFixed(2) + " vox";
      return (
        (
          Math.hypot(w ? w * spacing[i] : 0, h ? h * spacing[j] : 0) / 10
        ).toFixed(2) + " nm"
      );
    }
    const diagonal = length(dx, dy);
    return m.box
      ? ctx.axes[i] +
          " " +
          length(dx, 0) +
          "  " +
          ctx.axes[j] +
          " " +
          length(0, dy) +
          "  ↗ " +
          diagonal
      : diagonal;
  }
  function measureFrame(m) {
    const point = (p) => {
      if (m.space) return p;
      const [i, j, k] = m.v.a,
        q = [];
      q[i] = p[0];
      q[j] = p[1];
      q[k] = m.depth + 0.5;
      return q;
    };
    const bounds =
      m.bounds || (ctx.validBounds(m.region) ? m.region : ctx.full);
    const coords = [point(m.start), point(m.end)];
    return {
      bounds,
      analysis: ctx.analysisBounds(bounds),
      parentEndpointsXYZ: coords.map((q) => ctx.toParent(q)),
      localEndpointsXYZ: coords.map((q) => q.map((x, i) => x - bounds[0][i])),
    };
  }
  function measurePoint(e, v, limit) {
    const { x, y, s, l, u } = v.transform,
      [i, j] = v.a;
    const a = (e.offsetX - x(0)) / s,
      b = (y(0) - e.offsetY) / s;
    if (!limit && (a < l[i] || a > u[i] || b < l[j] || b > u[j])) return null;
    return [ctx.clamp(a, l[i], u[i]), ctx.clamp(b, l[j], u[j])];
  }
  function samePlane(v) {
    return (
      ctx.ruler &&
      !ctx.ruler.space &&
      ctx.ruler.v === v &&
      ctx.ruler.depth === ctx.P[v.a[2]]
    );
  }
  function measureHit(v, px, py) {
    if (!samePlane(v) || ctx.ruler.waiting) return null;
    const { x, y, l, u } = v.transform,
      [i, j] = v.a;
    if (
      [ctx.ruler.start, ctx.ruler.end].some(
        ([a, b]) => a < l[i] || a > u[i] || b < l[j] || b > u[j],
      )
    )
      return null;
    const points = [ctx.ruler.start, ctx.ruler.end].map(([a, b]) => [
      x(a),
      y(b),
    ]);
    const [[a, b], [c, d]] = points;
    if (!ctx.ruler.box) {
      const radius = Math.min(8, Math.hypot(c - a, d - b) * 0.28);
      const end = points.findIndex(
        ([x, y]) => Math.hypot(px - x, py - y) <= radius,
      );
      if (end >= 0) return { end, cursor: "grab" };
      const t = ctx.clamp(
        ((px - a) * (c - a) + (py - b) * (d - b)) /
          ((c - a) ** 2 + (d - b) ** 2),
        0,
        1,
      );
      if (Math.hypot(px - a - t * (c - a), py - b - t * (d - b)) < 6)
        return { move: true, cursor: "move" };
      return null;
    }
    if (
      px < Math.min(a, c) - 7 ||
      px > Math.max(a, c) + 7 ||
      py < Math.min(b, d) - 7 ||
      py > Math.max(b, d) + 7
    )
      return null;
    const edges = [px, py].map((p, k) => {
      const first = points[0][k],
        last = points[1][k],
        d0 = Math.abs(p - first),
        d1 = Math.abs(p - last);
      if (
        Math.min(d0, d1) <= Math.min(7, Math.abs(last - first) * 0.26) ||
        (p - first) * (p - last) > 0
      )
        return d0 <= d1 ? 0 : 1;
      return -1;
    });
    const [ex, ey] = edges;
    if (ex < 0 && ey < 0) return { move: true, cursor: "move" };
    return {
      edges,
      cursor:
        ex < 0
          ? "ns-resize"
          : ey < 0
            ? "ew-resize"
            : (points[ex][0] - points[1 - ex][0]) *
                  (points[ey][1] - points[1 - ey][1]) >
                0
              ? "nwse-resize"
              : "nesw-resize",
    };
  }
  function changeMeasure(e, v) {
    const p = measurePoint(e, v, true);
    if (!ctx.drag?.edit) {
      ctx.ruler.end = p;
      return;
    }
    const { edit, before, anchor } = ctx.drag;
    const pts = [before.start.slice(), before.end.slice()],
      { l, u } = v.transform;
    for (let k = 0; k < 2; k++) {
      const d = v.a[k],
        a = pts[0][k],
        b = pts[1][k];
      const delta = p[k] - anchor[k];
      if (edit.move) {
        const offset = ctx.clamp(
          delta,
          l[d] - Math.min(a, b),
          u[d] - Math.max(a, b),
        );
        pts[0][k] += offset;
        pts[1][k] += offset;
      } else {
        const index = edit.end ?? edit.edges[k];
        if (index >= 0)
          pts[index][k] = ctx.clamp(pts[index][k] + delta, l[d], u[d]);
      }
    }
    [ctx.ruler.start, ctx.ruler.end] = pts;
  }
  function commitMeasure(before) {
    const dx = Math.abs(ctx.ruler.end[0] - ctx.ruler.start[0]),
      dy = Math.abs(ctx.ruler.end[1] - ctx.ruler.start[1]);
    const valid =
      (ctx.ruler.sliceFrame && ctx.ruler.box
        ? Math.min(...ctx.sliceExtents(ctx.ruler).map(Math.abs))
        : ctx.ruler.box
          ? Math.min(dx, dy)
          : Math.hypot(
              dx,
              dy,
              ctx.ruler.space ? ctx.ruler.end[2] - ctx.ruler.start[2] : 0,
            )) > 1e-6;
    if (!valid) {
      if (before) Object.assign(ctx.ruler, before);
      else ctx.ruler = null;
    } else if (before) {
      if (JSON.stringify(before) !== JSON.stringify(ctx.geometry(ctx.ruler)))
        ctx.measureUndo.push({ m: ctx.ruler, before, stamp: ++ctx.sequence });
    } else {
      ctx.measures.push(ctx.ruler);
      ctx.measureUndo.push({ m: ctx.ruler, stamp: ++ctx.sequence });
    }
    ctx.listSignature = "";
    ctx.render();
    if (!before && valid) ctx.revealInstance("measure", ctx.ruler);
  }
  function beginMeasure(e, v) {
    if (e.button !== 0 && e.button !== 1) return;
    e.preventDefault();
    const edit = e.button === 0 ? measureHit(v, e.offsetX, e.offsetY) : null;
    const p = measurePoint(e, v, !!edit);
    if (!p) return;
    if (e.button === 1 && samePlane(v) && ctx.ruler.waiting) {
      ctx.ruler.end = p;
      ctx.ruler.waiting = false;
      commitMeasure();
      return;
    }
    if (!edit)
      ctx.ruler = {
        folder: ctx.folder,
        checked: false,
        v,
        start: p,
        end: p.slice(),
        depth: ctx.P[v.a[2]],
        box: e.button === 0,
        waiting: e.button === 1,
        location: ctx.P.slice(),
        region: ctx.crop ? ctx.copy(ctx.R) : null,
        bounds: ctx.copy(ctx.viewBox()),
        mode: ctx.$("#mode").value,
        thickness: +ctx.$("#depth").value,
      };
    if (e.button === 0) {
      ctx.drag = {
        id: e.pointerId,
        ruler: true,
        edit,
        anchor: p,
        before: edit ? ctx.geometry(ctx.ruler) : null,
      };
      v.c.setPointerCapture(e.pointerId);
    }
    ctx.render();
  }
  function measure3D(v, e) {
    e.preventDefault();
    const p = ctx.depthPoint(v, e);
    if (!p) {
      v.s.textContent = "No visible sample";
      return;
    }
    ctx.P = p.map(Math.floor);
    if (ctx.ruler?.space && ctx.ruler.waiting) {
      ctx.ruler.end = p;
      ctx.ruler.location = ctx.P.slice();
      ctx.ruler.waiting = false;
      commitMeasure();
    } else {
      ctx.ruler = {
        v,
        folder: ctx.folder,
        checked: false,
        space: true,
        start: p,
        end: p.slice(),
        location: ctx.P.slice(),
        box: false,
        waiting: true,
        region: ctx.crop ? ctx.copy(ctx.R) : null,
        bounds: ctx.copy(ctx.viewBox()),
        thickness: +ctx.$("#depth").value,
        mode: ctx.$("#mode").value,
      };
      ctx.render();
    }
  }
  function deleteMeasure() {
    const i = ctx.measures.indexOf(ctx.ruler);
    if (i !== -1) {
      ctx.measureUndo.push({
        deleted: true,
        m: ctx.ruler,
        i,
        stamp: ++ctx.sequence,
      });
      ctx.measures.splice(i, 1);
    }
    ctx.ruler = null;
    ctx.listSignature = "";
    ctx.render();
  }
  function undoMeasure() {
    const action = ctx.measureUndo.pop();
    if (!action) return;
    const { m, i, before, deleted } = action;
    if (deleted) {
      ctx.measures.splice(i, 0, m);
      while (action.stamp && ctx.measureUndo.at(-1)?.stamp === action.stamp) {
        const t = ctx.measureUndo.pop();
        ctx.measures.splice(t.i, 0, t.m);
      }
    } else if (before) Object.assign(m, before);
    else {
      ctx.measures.splice(ctx.measures.indexOf(m), 1);
      ctx.ruler = null;
      ctx.listSignature = "";
      ctx.render();
      return;
    }
    ctx.listSignature = "";
    recallMeasure(m);
  }
  function recallMeasure(m) {
    if (!m) return;
    if (ctx.draw || ctx.pending) ctx.exitPicking();
    if (ctx.oblique.on && !m.sliceFrame) ctx.slicerMode(false);
    ctx.showTool("measurePanel");
    if (ctx.folder !== m.folder) {
      ctx.folder = m.folder;
      ctx.anchor = null;
    }
    const region = ctx.items.findIndex(
      (item) => JSON.stringify(item.bounds) === JSON.stringify(m.region),
    );
    if (!ctx.draw && !ctx.pending) {
      if (region >= 0) {
        ctx.roiFolder = ctx.items[region].folder;
        ctx.listItems();
        ctx.current = region;
        ctx.R = ctx.items[region].bounds;
        ctx.historyROI = ctx.items[region].history;
        ctx.crop = true;
      } else ctx.crop = false;
      if (ctx.crop) {
        ctx.enabled = true;
        ctx.picked = true;
        ctx.resetZoom();
      }
    }
    ctx.measuring = true;
    ctx.ruler = m;
    ctx.P = m.location.slice();
    if (m.sliceFrame) {
      if (!ctx.oblique.on) ctx.slicerMode(true);
      if (!ctx.oblique.on) return;
      ctx.measuring = true;
      ctx.ruler = m;
      const f = m.sliceFrame;
      Object.assign(ctx.oblique, {
        pivot: f.center.slice(),
        angles: f.angles.slice(),
        offset: 0,
        cursor: [0, 0],
        pan: [0, 0],
        zoom: null,
      });
      ctx.$("#slImg").value = m.thickness;
      ctx.$("#slMode").value = m.mode;
      ctx.showTool("measurePanel");
      ctx.render();
      return;
    }
    ctx.$("#depth").value = m.thickness;
    ctx.$("#mode").value = m.mode;
    ctx.promote(ctx.views.indexOf(m.v));
  }
  return {
    measureText,
    measureFrame,
    measurePoint,
    samePlane,
    measureHit,
    changeMeasure,
    commitMeasure,
    beginMeasure,
    measure3D,
    deleteMeasure,
    undoMeasure,
    recallMeasure,
  };
}
