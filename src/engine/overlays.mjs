import {tracePath} from "../features/annotations.mjs";
// Live dependencies: $, P, axes, ball, band, bandDomain, bandGrip, bandHist, browsing, clamp, clipCrop, crop, cutDrag, displaySelection, drag, drawingModel, editCut, guideColors, guideEdges, handleOf, highlightFor, inCrop, instance, measureText, measuring, metric, modId, modOn, modProject, modSelection, modSource, modVertex, obj, objects, oblique, planeName, polygonDraft, profile, qdot, rawSection, reviewNow, ringPath, ruler, samePlane, segPeek, selectSlab, selectionHistogram, slabCamera, slabIndex, sliceCorners, sliceStats, tomos, viewBox, viewMode, views, visibleGeometry, volume, zRange
export function createOverlays(ctx) {
  function drawMeasure(v) {
    if (ctx.measuring && ctx.ruler && (!v.a || ctx.ruler.space)) {
      projectMeasure(v);
      return;
    }
    if (!ctx.measuring || !v.a || !ctx.samePlane(v)) return;
    const {
      g,
      c,
      transform: { x, y, l, u },
      a: [i, j],
    } = v;
    const {
      start: [a, b],
      end: [d, e],
      box,
      waiting,
    } = ctx.ruler;
    if (
      [a, d].some((n) => n < l[i] || n > u[i]) ||
      [b, e].some((n) => n < l[j] || n > u[j])
    )
      return;
    const x1 = x(a),
      x2 = x(d),
      y1 = y(b),
      y2 = y(e),
      left = Math.min(x1, x2),
      top = Math.min(y1, y2);
    const caption = ctx.measureText(ctx.ruler);
    v.readout = caption;
    g.save();
    g.lineWidth = 2;
    g.strokeStyle = "#fa83ed";
    g.fillStyle = "#fa83ed";
    g.shadowColor = "#181022";
    g.shadowBlur = 3;
    if (box) {
      g.fillStyle = "#f77ee31c";
      g.fillRect(x1, y1, x2 - x1, y2 - y1);
      g.strokeRect(x1, y1, x2 - x1, y2 - y1);
    }
    if (box || waiting) g.setLineDash([5, 4]);
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = "#ffabf3";
    for (const [px, py] of box
      ? [
          [x1, y1],
          [x1, y2],
          [x2, y1],
          [x2, y2],
        ]
      : [
          [x1, y1],
          [x2, y2],
        ]) {
      g.beginPath();
      g.arc(px, py, 4, 0, Math.PI * 2);
      g.fill();
    }
    g.shadowBlur = 0;
    g.font = "bold 12px Consolas, monospace";
    const width = g.measureText(caption).width + 14;
    const tx = ctx.clamp(
      box ? left : (x1 + x2 - width) / 2,
      3,
      c.width - width - 3,
    );
    const ty = ctx.clamp(
      box ? (top >= 27 ? top - 25 : top + 6) : (y1 + y2) / 2 - 25,
      3,
      c.height - 23,
    );
    g.fillStyle = "#28152cf5";
    g.fillRect(tx, ty, width, 20);
    g.fillStyle = "#ffb0f4";
    g.fillText(caption, tx + 7, ty + 14);
    g.restore();
  }
  function drawPolygon(v) {
    const draft = ctx.polygonDraft;
    if (!draft || draft.view !== v || draft.center !== ctx.P[v.a[2]]) return;
    const {
      g,
      transform: { x, y },
    } = v;
    g.save();
    g.lineWidth = 2;
    g.strokeStyle = draft.erase ? "#fd6584" : draft.layer.color;
    g.fillStyle = g.strokeStyle;
    g.beginPath();
    for (const [a, b] of draft.points) g.lineTo(x(a), y(b));
    g.stroke();
    for (const [a, b] of draft.points) g.fillRect(x(a) - 3, y(b) - 3, 6, 6);
    g.restore();
  }
  function modelOverlay(v) {
    if (!ctx.modOn || ctx.modSource !== ctx.volume) return;
    const g = v.c.getContext("2d"),
      scale = v === ctx.oblique ? v.screen.s : v.transform.s;
    g.save();
    g.lineJoin = "round";
    if (ctx.crop || ctx.zRange) ctx.clipCrop(g, v);
    for (const o of ctx.objects)
      if (o.shown)
        o.items.forEach((a, i) => {
          if (!ctx.visibleGeometry(a)) return;
          const selected = ctx.modSelection.has(a),
            path = o.type===1&&o.smooth?tracePath(a,ctx.metric().map(x=>x>0?x:1),true):a,
            pts = path.map((p) => ctx.modProject(v, p)),
            highlight = ctx.highlightFor(o);
          const [x, y, z] = pts[0];
          g.strokeStyle = o.color;
          g.fillStyle = o.color;
          g.lineWidth = o.width;
          g.beginPath();
          if (!o.type) {
            if (Math.abs(z) > o.size) return;
            const r = !document.querySelector("#pickRadius").checked ? 3 : Math.max(4, Math.sqrt(o.size ** 2 - z * z) * scale);
            g.arc(x, y, r, 0, 7);
            if(!selected&&document.querySelector("#pickIDs").checked)g.fillText(ctx.modId(o,i),x+r+5,y);
            g.stroke();
            if (selected) {
              g.beginPath();
              g.strokeStyle = highlight;
              g.lineWidth = 1.5;
              g.arc(x, y, r + 2.5 + o.width / 2, 0, 7);
              g.stroke();
              if (o !== ctx.obj || i !== ctx.instance) return;
              g.font = "bold 12px Consolas";
              g.fillStyle = "#101b24";
              const w = Math.min(
                g.measureText(ctx.modId(o, i)).width + 9,
                v.c.width,
              );
              const left = ctx.clamp(
                x + r + 6 + w > v.c.width ? x - r - w - 6 : x + r + 6,
                0,
                v.c.width - w,
              );
              g.fillRect(left, y - 10, w, 19);
              g.fillStyle = o.color;
              g.fillText(ctx.modId(o, i), left + 4, y + 4, w - 8);
            }
          } else {
            const visible = (p, j) =>
              ctx.inCrop(path[j]) && Math.abs(p[2]) <= 0.55;
            pts.forEach((p, j) => {
              if (visible(p, j) && j && visible(pts[j - 1], j - 1))
                g.lineTo(p[0], p[1]);
              else g.moveTo(p[0], p[1]);
            });
            if (
              o.type === 2 && !o.open &&
              pts.every(visible) &&
              !(selected && ctx.drawingModel)
            )
              g.closePath();
            g.stroke();
            if (selected) g.fillStyle = highlight;
            if (selected)
              pts.forEach((p, j) => {
                if (!visible(p, j)||path!==a&&j%16) return;
                g.fillRect(p[0] - 3, p[1] - 3, 6, 6);
                if (a[path===a?j:j/16] === ctx.modVertex) {
                  g.strokeStyle = highlight;
                  g.lineWidth = 2;
                  g.beginPath();
                  g.arc(p[0], p[1], 7, 0, 7);
                  g.stroke();
                }
              });
          }
        });
    ctx.drawAnnotation(v,g);
    g.restore();
  }
  function projectMeasure(v) {
    const { g, c } = v,
      m = ctx.ruler,
      [l, u] = ctx.viewBox();
    const point = ([a, b]) => {
      const [i, j, k] = m.v.a,
        p = [];
      p[i] = a;
      p[j] = b;
      p[k] = m.depth + 0.5;
      return p;
    };
    const endpoints = m.space
      ? [m.start, m.end]
      : [point(m.start), point(m.end)];
    if (endpoints.some((p) => p.some((x, i) => x < l[i] || x > u[i]))) return;
    const project = (p) =>
      v.a ? [v.transform.x(p[v.a[0]]), v.transform.y(p[v.a[1]])] : v.project(p);
    const [a, b] = endpoints.map(project),
      k = v.a?.[2];
    const on = (p) => !v.a || Math.floor(p[k]) === ctx.P[k];
    const caption = (m.space ? "3D · " : "") + ctx.measureText(m);
    v.readout = caption;
    g.save();
    g.strokeStyle = "#fa83ed";
    g.lineWidth = 2;
    g.shadowColor = "#2e1631";
    g.shadowBlur = 3;
    if (m.box) {
      const [x, y] = m.start,
        [X, Y] = m.end;
      g.beginPath();
      for (const q of m.sliceFrame
        ? ctx.sliceCorners(m)
        : [
            [x, y],
            [x, Y],
            [X, Y],
            [X, y],
          ].map(point))
        g.lineTo(...project(q));
      g.closePath();
      g.stroke();
    }
    if (m.box || m.waiting || !endpoints.every(on)) g.setLineDash([5, 4]);
    g.beginPath();
    g.moveTo(...a);
    g.lineTo(...b);
    g.stroke();
    g.setLineDash([]);
    function dot(p, fill, r) {
      const [x, y] = project(p);
      g.beginPath();
      g.arc(x, y, r, 0, 2 * Math.PI);
      g.fillStyle = fill ? "#ffaff5" : "#27182b";
      g.fill();
      g.stroke();
    }
    for (const p of endpoints) dot(p, on(p), 4);
    if (v.a && m.start[k] !== m.end[k]) {
      const t = (ctx.P[k] + 0.5 - m.start[k]) / (m.end[k] - m.start[k]);
      if (t > 0 && t < 1)
        dot(
          m.start.map((n, i) => n + t * (m.end[i] - n)),
          true,
          3,
        );
    }
    g.font = "bold 12px Consolas,monospace";
    g.shadowBlur = 0;
    const width = Math.min(c.width - 6, g.measureText(caption).width + 12);
    const x = ctx.clamp((a[0] + b[0] - width) / 2, 3, c.width - width - 3),
      y = ctx.clamp((a[1] + b[1]) / 2 - 27, 3, c.height - 23);
    g.fillStyle = "#28152cf5";
    g.fillRect(x, y, width, 20);
    g.fillStyle = "#ffb0f4";
    g.fillText(caption, x + 6, y + 14, width - 12);
    g.restore();
  }
  function drawGuides() {
    for (const v of ctx.views) {
      const { c } = v,
        w = c.width,
        h = c.height;
      if (!v.guide) {
        const svg = (v.guide = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "svg",
        ));
        svg.classList.add("zGuide");
        c.after(svg);
        let hold;
        svg.onpointerdown = (e) => {
          if (
            !ctx.profile ||
            ctx.cutDrag !== null ||
            ctx.drag ||
            e.button !== 0
          )
            return;
          const { cut, step, vertical } = e.target.dataset;
          if (cut == null) return;
          e.preventDefault();
          e.stopPropagation();
          ctx.cutDrag = +cut;
          hold = {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            z: ctx.profile.cuts[ctx.cutDrag],
            step: +step,
            vertical: vertical === "true",
          };
          svg.setPointerCapture(e.pointerId);
        };
        svg.onpointermove = (e) => {
          if (hold?.id !== e.pointerId) return;
          const delta = hold.vertical ? e.clientY - hold.y : e.clientX - hold.x;
          ctx.editCut(ctx.cutDrag, hold.z + delta / hold.step);
        };
        svg.onlostpointercapture = (e) => {
          if (hold?.id !== e.pointerId) return;
          hold = null;
          ctx.cutDrag = null;
          if (ctx.slabIndex >= 0) ctx.selectSlab(ctx.slabIndex, false);
        };
      }
      const svg = v.guide;
      if (
        !ctx.volume ||
        !ctx.profile ||
        !ctx.$("#slabPanel").open ||
        !c.clientWidth ||
        ctx.oblique.on
      ) {
        if (svg.firstChild) svg.replaceChildren();
        continue;
      }
      const { cuts, lo, hi } = ctx.profile,
        [l, u] = ctx.viewBox(),
        step = (w - 32) / (hi - lo),
        X = (z) => 16 + (z - lo) * step;
      let html = "";
      const handle = (i, d, scale, label, x, y, vertical = false) => {
        const color = ctx.guideColors[i];
        html +=
          '<g stroke="' +
          color +
          '" fill="none"><path d="' +
          d +
          '" stroke-dasharray="6 3" stroke-width="1.6"/><rect x="' +
          x +
          '" y="' +
          y +
          '" width="58" height="17" rx="4" fill="#10151c"/><text stroke="none" fill="' +
          color +
          '" x="' +
          (x + 5) +
          '" y="' +
          (y + 12) +
          '">' +
          label +
          "</text>";
        const attrs =
          ' data-vertical="' +
          vertical +
          '" data-cut="' +
          i +
          '" data-step="' +
          scale +
          '" style="pointer-events:all;cursor:' +
          (vertical ? "ns" : "ew") +
          '-resize"';
        html +=
          '<path d="' +
          d +
          '" fill="none" stroke="transparent" stroke-width="10"' +
          attrs.replace("events:all", "events:stroke") +
          '/><rect x="' +
          x +
          '" y="' +
          y +
          '" width="58" height="17" fill="transparent" stroke="none"' +
          attrs +
          "/></g>";
      };
      if (v === ctx.views[0] || !v.a) {
        html +=
          '<path stroke="#11202c" stroke-width="9" d="M16 13H' +
          (w - 16) +
          '"/><path stroke="#97a8bc" d="M16 13H' +
          (w - 16) +
          '"/><circle cx="' +
          X(ctx.P[2] + 0.5) +
          '" cy="13" r="3" fill="#71ffe7"/>';
      }
      cuts.forEach((z, i) => {
        const text = "Z " + z;
        if (v === ctx.views[0] || !v.a) {
          const x = X(z);
          handle(
            i,
            "M" + x + " 4V24",
            step,
            text,
            ctx.clamp(x - (i ? 0 : 58), 1, w - 59),
            i ? 16 : 1,
          );
        }
        if (!v.a && (z < l[2] || z > u[2])) return;
        if (!v.a && v.project && Math.abs(v.basis[2][1]) > 0.001) {
          const corners = [
            [l, l],
            [l, u],
            [u, u],
            [u, l],
          ].map(([a, b]) => v.project([a[0], b[1], z]).slice(0, 2));
          const [x, y] = corners[0];
          handle(
            i,
            "M" + corners.join("L") + "Z",
            v.basis[2][1],
            text,
            ctx.clamp(x, 2, w - 60),
            ctx.clamp(y, 34, h - 18),
            true,
          );
        } else if (v.a?.[1] === 2 && v.transform) {
          const y = v.transform.y(z),
            outside = z < l[2] || z > u[2];
          handle(
            i,
            outside ? "" : "M0 " + y + "H" + w,
            -v.transform.s,
            (outside ? (z < l[2] ? "↓" : "↑") : "") + text,
            i ? w - 61 : 3,
            ctx.clamp(y - 9, 1, h - 18),
            true,
          );
        }
      });
      svg.innerHTML = html;
    }
  }
  function drawSlabs() {
    drawGuides();
    const c = ctx.$("#zPlot"),
      g = c.getContext("2d");
    g.clearRect(0, 0, c.width, c.height);
    const unavailable = !ctx.profile;
    for (const el of document.querySelectorAll("#zCuts input,#zRows button"))
      el.disabled = unavailable;
    ctx.$("#zNote").textContent = unavailable
      ? "At least three Z slices required."
      : ctx.profile.manual
        ? "Manual boundaries"
        : ctx.profile.weak
          ? "Weak contrast · equal thirds"
          : "Estimated from XY samples";
    if (!ctx.profile) {
      for (const b of document.querySelectorAll("#zRows button"))
        b.textContent = "—";
      return;
    }
    const { lo, hi, cuts, mean, spread } = ctx.profile,
      edges = [lo, ...cuts, hi],
      X = (z) => 10 + (420 * (z - lo)) / (hi - lo);
    for (const [i, btn] of [
      ...document.querySelectorAll("#zRows button"),
    ].entries()) {
      const on = i === ctx.slabIndex;
      btn.classList.toggle("on", on);
      btn.disabled=edges[i]===edges[i+1];
      const nm = ((edges[i + 1] - edges[i]) * ctx.metric()[2]) / 10;
      btn.textContent =
        "Slab " +
        (i + 1) +
        " · Z " +
        edges[i] +
        "–" +
        (edges[i + 1] - 1) +
        " · " +
        (nm > 0 && Number.isFinite(nm)
          ? Number(nm.toPrecision(4)) + " nm"
          : "— nm");
      g.fillStyle = on ? "#205348" : ["#172637", "#111923", "#172637"][i];
      g.fillRect(X(edges[i]), 0, X(edges[i + 1]) - X(edges[i]), 164);
    }
    for (const [i, data] of [mean, spread].entries()) {
      const a = Math.min(...data),
        b = Math.max(...data);
      g.beginPath();
      g.lineWidth = 2;
      g.strokeStyle = i ? "#ffbc76" : "#71e7d5";
      data.forEach((v, j) =>
        g.lineTo(
          X(lo + j + 0.5),
          72 + 77 * i - (b === a ? 30 : (60 * (v - a)) / (b - a)),
        ),
      );
      g.stroke();
    }
    cuts.forEach((z, i) => {
      const el = ctx.$("#cut" + i);
      el.value = z;
      el.min = i ? cuts[0] + 1 : lo;
      el.max = i ? hi : cuts[1] - 1;
      g.fillStyle = ctx.guideColors[i];
      g.fillRect(X(z) - 1, 0, 2, 164);
      g.fillRect(X(z) - 6, 0, 12, 8);
    });
  }
  function drawRings(v) {
    if (!ctx.ball || ctx.segPeek || !v.a || !v.transform) return;
    const {
      g,
      transform: { x, y, s },
    } = v;
    const a = ctx.ball.a || ctx.drag?.circle?.a;
    if (!a) return;
    g.save();
    g.strokeStyle = "#ffbe62";
    g.lineWidth = 1.5;
    g.setLineDash([5, 3]);
    for (const r of ctx.drag?.circle
      ? [
          ...ctx.ball.rings.filter((t) => t.z !== ctx.drag.circle.z),
          ctx.drag.circle,
        ]
      : ctx.ball.rings) {
      if (v.a === a) {
        if (r.z !== ctx.P[a[2]]) continue;
        ctx.ringPath(g, r, x, y, s);
        g.stroke();
        if (!ctx.drag && r === ctx.ball.active) {
          const [hx, hy] = ctx.handleOf(r);
          g.fillStyle = "#ffbe62";
          g.fillRect(x(hx) - 5, y(hy) - 5, 10, 10);
        }
      } else {
        const d = v.a[2],
          c = d === a[0] ? r.x : r.y,
          span = r.r ** 2 - (ctx.P[d] + 0.5 - c) ** 2;
        if (span <= 0) continue;
        const q = [];
        q[a[2]] = r.z + 0.5;
        q[a[0]] = r.x;
        q[a[1]] = r.y;
        const along = v.a[0] === a[2] ? v.a[1] : v.a[0];
        const hits = [];
        if (r.points) {
          const axis = d === a[0] ? 0 : 1,
            z = ctx.P[d] + 0.5;
          let prev = r.points.at(-1);
          for (const cur of r.points) {
            if (prev[axis] < z !== cur[axis] < z) {
              const f = (z - prev[axis]) / (cur[axis] - prev[axis]);
              hits.push(prev[1 - axis] + f * (cur[1 - axis] - prev[1 - axis]));
            }
            prev = cur;
          }
          hits.sort((a, b) => a - b);
        } else
          hits.push(q[along] - Math.sqrt(span), q[along] + Math.sqrt(span));
        g.beginPath();
        hits.forEach((n, i) => {
          q[along] = n;
          g[i % 2 ? "lineTo" : "moveTo"](x(q[v.a[0]]), y(q[v.a[1]]));
        });
        g.stroke();
      }
    }
    g.restore();
  }
  function drawBand(v) {
    const section = ctx.rawSection(v),
      limited = ctx.$("#paintHist").checked && !!ctx.displaySelection();
    const { bins, min, max, count } = limited
      ? ctx.selectionHistogram(v, section)
      : ctx.sliceStats(section);
    if (!ctx.bandGrip) {
      const a = Math.min(min, ctx.band[0]),
        b = Math.max(max, ctx.band[1]);
      ctx.bandDomain = a === b ? [a - 0.5, b + 0.5] : [a, b];
    }
    const [a, b] = ctx.bandDomain,
      x = (n) => 12 + (424 * (n - a)) / (b - a);
    ctx.$("#densitySource").textContent =
      ctx.planeName(v) +
      " · " +
      ctx.axes[v.a[2]] +
      " " +
      section.at +
      (limited ? " · " + count + " selected" : "");
    ctx.$("#densityMin").textContent = +a.toPrecision(5);
    ctx.$("#densityMax").textContent = +b.toPrecision(5);
    ctx.$("#alphaRead").textContent = ctx.$("#rayOpacity").value + "%";
    const g = ctx.bandHist.getContext("2d"),
      peak = Math.sqrt(Math.max(1, ...bins));
    g.clearRect(0, 0, 448, 126);
    for (let n = 0; n < 256; n++) {
      const value = min + (n * (max - min)) / 255,
        h = (98 * Math.sqrt(bins[n])) / peak;
      g.fillStyle =
        value >= ctx.band[0] && value <= ctx.band[1] ? "#7de7dc" : "#52657a";
      g.fillRect(x(value), 108 - h, 2, h);
    }
    g.fillStyle = "#60dec827";
    g.fillRect(x(ctx.band[0]), 0, x(ctx.band[1]) - x(ctx.band[0]), 112);
    for (const value of ctx.band) {
      const p = x(value);
      g.fillStyle = "#8dffec";
      g.fillRect(p - 1, 0, 2, 115);
      g.beginPath();
      g.moveTo(p, 105);
      g.lineTo(p - 10, 124);
      g.lineTo(p + 10, 124);
      g.fill();
    }
  }
  function drawVolumeGuides() {
    const c = ctx.$("#rvGuide"),
      s = ctx.tomos[ctx.browsing]?.stack;
    ctx.guideEdges = [];
    c.hidden = !(
      ctx.viewMode === 3 &&
      s &&
      ctx.$("#rvSlab").open &&
      ctx.reviewNow().slab &&
      ctx.slabCamera?.s === s
    );
    if (c.hidden) return;
    const { u, down, m, dims, W, H } = ctx.slabCamera;
    c.width = W;
    c.height = H;
    const g = c.getContext("2d");
    const project = (p) => [
      W / 2 + m * ctx.qdot(p, u),
      H / 2 + m * ctx.qdot(p, down),
    ];
    const dz = [u[2], down[2]].map((a) => (a * m * dims[2]) / s.shape[2]);
    for (const [i, z] of ctx.reviewNow().slab.cuts.entries()) {
      const pts = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([x, y]) =>
        project([
          (x * dims[0]) / 2,
          (y * dims[1]) / 2,
          (z / s.shape[2] - 0.5) * dims[2],
        ]),
      );
      g.beginPath();
      pts.forEach((p, k) => {
        g.lineTo(...p);
        ctx.guideEdges.push({ a: p, b: pts[(k + 1) % 4], i, dz, z });
      });
      g.closePath();
      g.strokeStyle = "#05090a99";
      g.lineWidth = 4;
      g.stroke();
      g.strokeStyle = g.fillStyle = i ? "#80e1ff" : "#ffbb59";
      g.lineWidth = 1.8;
      g.stroke();
      const [x, y] = pts[i ? 0 : 2];
      g.fillRect(x - 5, y - 5, 10, 10);
    }
  }
  return {
    drawMeasure,
    drawPolygon,
    modelOverlay,
    projectMeasure,
    drawGuides,
    drawSlabs,
    drawRings,
    drawBand,
    drawVolumeGuides,
  };
}
