// Live dependencies: $, D, P, activeLayer, axes, ball, band, clamp, copy, displaySelection, drag, imageView, marginPercent, metric, paintChange, paintRevision, polygonDraft, pretty, render, ringPath, segActive, segAnchor, segBusy, segMsg, segPreview, source, toParent, validBounds, viewBox, views, volume, voxel
export function createSegmentation(ctx) {
  function ballSections(b) {
    const guides = b.rings,
      sections = [],
      extra = ctx.marginPercent() / 100;
    let j = 0;
    for (let z = guides[0].z; z <= guides.at(-1).z; z++) {
      while (j + 1 < guides.length - 1 && z > guides[j + 1].z) j++;
      const s = guides[j],
        t = guides[j + 1] || s,
        u = (z - s.z) / (t.z - s.z || 1);
      let rad = s.r + (t.r - s.r) * u;
      if (guides.length === 3 && !guides.some((g) => g.points)) {
        const [p, q, r] = guides,
          f = (a, c, d) =>
            (a.r * a.r * (z - c.z) * (z - d.z)) / ((a.z - c.z) * (a.z - d.z));
        const fit = Math.sqrt(f(p, q, r) + f(q, p, r) + f(r, p, q));
        if (fit >= 0.8 * rad && fit <= 1.5 * Math.max(p.r, q.r, r.r)) rad = fit;
      }
      sections.push({
        x: s.x + u * (t.x - s.x),
        y: s.y + u * (t.y - s.y),
        r: rad * (1 + extra) + 0.5,
        z,
        s,
        t,
        u,
      });
    }
    return sections;
  }
  function contourField(r, x0, y0, w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");
    ctx.ringPath(
      g,
      r,
      (x) => x - x0,
      (y) => y - y0,
      1,
    );
    g.fill("evenodd");
    const data = g.getImageData(0, 0, w, h).data,
      mask = new Uint8Array(w * h);
    for (let i = 0; i < mask.length; i++) mask[i] = +(data[i * 4 + 3] >= 128);
    return signedField(mask, w, h, 1, 1);
  }
  function ballLimits(b) {
    const [i, j, k] = b.a,
      [l, h] = b.box,
      stride = ctx.volume.stride,
      inside = [],
      outside = [];
    for (const r of b.rings) {
      const path = r.points
        ? document.createElement("canvas").getContext("2d")
        : null;
      if (path)
        ctx.ringPath(
          path,
          r,
          (x) => x,
          (y) => y,
          1,
        );
      const step = Math.max(1, Math.floor(r.r / 45)),
        edge = 1.55 * r.r + 2;
      for (
        let y = Math.max(l[j], Math.floor(r.y - edge));
        y < Math.min(h[j], r.y + edge);
        y += step
      )
        for (
          let x = Math.max(l[i], Math.floor(r.x - edge));
          x < Math.min(h[i], r.x + edge);
          x += step
        ) {
          const d = Math.hypot(x + 0.5 - r.x, y + 0.5 - r.y);
          const target = (
            path
              ? path.isPointInPath(x + 0.5, y + 0.5, "evenodd")
              : d < 0.72 * r.r
          )
            ? inside
            : d > 1.15 * r.r + 1 && d <= edge
              ? outside
              : null;
          if (!target) continue;
          const val = ctx.voxel(
            ctx.volume,
            x * stride[i] + y * stride[j] + r.z * stride[k],
          );
          if (Number.isFinite(val)) target.push(val);
        }
    }
    const median = (a) => a.sort((x, y) => x - y)[a.length >> 1];
    const core = median(inside),
      bg = median(outside),
      mode = ctx.$("#ballMode").value;
    if (mode === "band") return ctx.band.slice();
    let cut = ctx.$("#ballCut").valueAsNumber;
    if (mode === "auto" || !Number.isFinite(cut)) {
      if (!Number.isFinite(core) || !Number.isFinite(bg) || core === bg)
        throw Error(
          "No reliable inside/outside contrast. Set a raw threshold or use Density band.",
        );
      cut = (core + bg) / 2;
      ctx.$("#ballCut").value = +cut.toPrecision(8);
    }
    return (mode === "auto" ? core < bg : mode === "low")
      ? [-Infinity, cut]
      : [cut, Infinity];
  }
  async function runBall() {
    const b = ctx.ball;
    clearTimeout(b?.timer);
    if (!b || !b.rings.length || ctx.drag) return;
    const ticket = ++b.ticket;
    const live = () =>
      ctx.ball === b &&
      ticket === b.ticket &&
      ctx.activeLayer === b.m &&
      String(ctx.viewBox()) === String(b.box);
    ctx.segBusy = true;
    ctx.segPreview = null;
    ctx.paintRevision++;
    ctx.$("#ballInfo").textContent = "";
    ctx.render();
    try {
      const [i, j, k] = b.a,
        [l, h] = b.box,
        mid = b.rings[Math.floor(b.rings.length / 2)];
      const sections = ballSections(b),
        [low, high] = ballLimits(b);
      const limits =
        low === -Infinity
          ? "≤ " + ctx.pretty(high)
          : high === Infinity
            ? "≥ " + ctx.pretty(low)
            : ctx.pretty(low) + " … " + ctx.pretty(high);
      ctx.$("#ballInfo").textContent = "Raw density " + limits;
      const start = (axis, d) =>
        Math.max(
          l[d],
          Math.floor(Math.min(...sections.map((s) => s[axis] - s.r))),
        );
      const end = (axis, d) =>
        Math.min(
          h[d],
          Math.ceil(Math.max(...sections.map((s) => s[axis] + s.r))),
        );
      const x0 = start("x", i),
        x1 = end("x", i),
        y0 = start("y", j),
        y1 = end("y", j);
      const w = x1 - x0,
        height = y1 - y0,
        n = w * height,
        d = sections.length;
      if (n * d > 2147483647) throw Error("Use a smaller ROI for this volume.");
      const bits = new Uint8Array(Math.ceil((n * d) / 8)),
        stride = ctx.volume.stride,
        src = ctx.volume;
      const smooth = ctx.$("#ballSmooth").checked;
      const fields = new Map(),
        pad = ctx.marginPercent() / 100;
      let best = Infinity,
        seed = -1,
        time = performance.now();
      const pause = async (text) => {
        ctx.segMsg(text);
        await new Promise((r) => setTimeout(r, 0));
        time = performance.now();
      };
      for (let z = 0; z < d; z++) {
        const s = sections[z];
        if (s.s.points || s.t.points) {
          for (const key of fields.keys())
            if (key !== s.s && key !== s.t) fields.delete(key);
          for (const r of [s.s, s.t])
            if (!fields.has(r))
              fields.set(r, contourField(r, x0, y0, w, height));
        }
        const A = fields.get(s.s),
          B = fields.get(s.t);
        for (
          let y = Math.max(y0, Math.floor(s.y - s.r));
          y < Math.min(y1, s.y + s.r);
          y++
        ) {
          const span = Math.sqrt(s.r * s.r - (y + 0.5 - s.y) ** 2);
          const right = Math.min(x1, Math.floor(s.x + span - 0.5) + 1);
          let offset = y * stride[j] + s.z * stride[k];
          for (
            let x = Math.max(x0, Math.ceil(s.x - span - 0.5));
            x < right;
            x++
          ) {
            if (A && B && (s.s.points || s.t.points)) {
              const u = (y - y0) * w + x - x0;
              if ((1 - s.u) * A[u] + s.u * B[u] + (s.r * pad) / (1 + pad) <= 0)
                continue;
            }
            const index = offset + x * stride[i];
            let value = ctx.voxel(src, index);
            if (!Number.isFinite(value)) continue;
            if (
              smooth &&
              x > l[i] &&
              x + 1 < h[i] &&
              y > l[j] &&
              y + 1 < h[j] &&
              z > 0 &&
              z + 1 < d
            ) {
              value =
                (2 * value +
                  ctx.voxel(src, index - stride[i]) +
                  ctx.voxel(src, index + stride[i]) +
                  ctx.voxel(src, index - stride[j]) +
                  ctx.voxel(src, index + stride[j]) +
                  ctx.voxel(src, index - stride[k]) +
                  ctx.voxel(src, index + stride[k])) /
                8;
            }
            if (!(value >= low && value <= high)) continue;
            const idx = z * n + (y - y0) * w + x - x0;
            bits[idx >> 3] |= 1 << (idx & 7);
            if (s.z === mid.z) {
              const dist = (x + 0.5 - mid.x) ** 2 + (y + 0.5 - mid.y) ** 2;
              if (dist < best) {
                best = dist;
                seed = idx;
              }
            }
          }
          if ((y & 31) === 0 && performance.now() - time > 14) {
            await pause("Density · " + Math.round((100 * z) / d) + "%");
            if (!live()) return;
          }
        }
      }
      if (seed < 0 || (!mid.points && best > Math.max(1, mid.r * 0.65) ** 2))
        throw Error(
          "No matching density near the middle center. Adjust threshold or redraw.",
        );
      // Flood six-connected runs. Remove a run from the candidate bitset when queued.
      const out = sections.map((s) => {
        const [lo, hi] = ctx.copy(b.box);
        lo[i] = x0;
        hi[i] = x1;
        lo[j] = y0;
        hi[j] = y1;
        lo[k] = s.z;
        hi[k] = s.z + 1;
        return {
          kind: "Density",
          lo,
          hi,
          a: b.a,
          center: s.z,
          depth: 1,
          w,
          clip: b.box,
          bits: new Uint8Array(Math.ceil(n / 8)),
        };
      });
      let count = 0,
        top = 0,
        stack = new Int32Array(8192),
        exterior = false;
      const has = (t) => bits[t >> 3] & (1 << (t & 7));
      function push(t) {
        let left = t,
          right = t,
          base = t - (t % w);
        while (left > base && has(left - 1)) left--;
        while (right + 1 < base + w && has(right + 1)) right++;
        const z = Math.floor(t / n),
          dst = out[z].bits;
        for (let q = left; q <= right; q++) {
          bits[q >> 3] &= ~(1 << (q & 7));
          if (!exterior) {
            const p = q - z * n;
            dst[p >> 3] |= 1 << (p & 7);
          }
        }
        if (!exterior) count += right - left + 1;
        if (top === stack.length) {
          const next = new Int32Array(top * 2);
          next.set(stack);
          stack = next;
        }
        stack[top++] = left;
        stack[top++] = right;
        return right;
      }
      function scan(a, c) {
        for (let t = a; t <= c; t++) if (has(t)) t = push(t);
      }
      async function flood() {
        let runs = 0;
        while (top) {
          const right = stack[--top],
            left = stack[--top],
            pos = left % n;
          if (pos >= w) scan(left - w, right - w);
          if (pos < n - w) scan(left + w, right + w);
          if (left >= n) scan(left - n, right - n);
          if (left < n * (d - 1)) scan(left + n, right + n);
          if ((++runs & 2047) === 0 && performance.now() - time > 14) {
            await pause(
              exterior
                ? "Checking enclosed gaps…"
                : "Connected · " + count.toLocaleString('en-GB') + " vox",
            );
            if (!live()) return;
          }
        }
      }
      push(seed);
      await flood();
      if (!live()) return;
      const fill = ctx.$("#ballFill").checked,
        rawCount = count;
      if (fill) {
        // Reuse candidate storage for the complement. All six faces lead outside.
        exterior = true;
        bits.fill(255);
        for (let z = 0; z < d; z++) {
          const dst = out[z].bits;
          for (let p = 0, t = z * n; p < n; p++, t++)
            if (dst[p >> 3] & (1 << (p & 7))) bits[t >> 3] &= ~(1 << (t & 7));
          if (performance.now() - time > 14) {
            await pause("Checking enclosed gaps…");
            if (!live()) return;
          }
        }
        for (let z = 0; z < d; z++) {
          const base = z * n;
          if (z === 0 || z === d - 1) scan(base, base + n - 1);
          else {
            scan(base, base + w - 1);
            scan(base + n - w, base + n - 1);
            for (let y = 1; y < height - 1; y++) {
              const t = base + y * w;
              if (has(t)) push(t);
              if (has(t + w - 1)) push(t + w - 1);
            }
          }
          await flood();
          if (!live()) return;
        }
        for (let z = 0; z < d; z++) {
          const dst = out[z].bits;
          for (let p = 0, t = z * n; p < n; p++, t++)
            if (has(t)) {
              dst[p >> 3] |= 1 << (p & 7);
              count++;
            }
          if (performance.now() - time > 14) {
            await pause("Filling enclosed gaps…");
            if (!live()) return;
          }
        }
        ctx.$("#ballInfo").textContent +=
          " · filled " + (count - rawCount).toLocaleString('en-GB') + " vox";
      }
      if (!live()) return;
      const planes = out.filter((s) => s.bits.some(Boolean));
      const note =
        "Contours · " +
        ctx.axes[k] +
        " " +
        b.rings.map((r) => r.z).join("/") +
        " · density " +
        limits +
        " · margin " +
        ctx.marginPercent() +
        "%" +
        (smooth ? " · smoothed" : "");
      for (const p of planes)
        p.note = note + (fill ? " · fill enclosed gaps" : "");
      ctx.segPreview = { m: b.m, out: planes };
      ctx.paintRevision++;
      if (!b.active && b.rings.length === 3) {
        ctx.P[k] = mid.z;
        ctx.P[i] = ctx.clamp(Math.floor(mid.x), l[i], h[i] - 1);
        ctx.P[j] = ctx.clamp(Math.floor(mid.y), l[j], h[j] - 1);
      }
      ctx.segMsg(
        (planes.length < d ? "Partial · check end slices. " : "Preview · ") +
          planes.length +
          "/" +
          d +
          " slices · " +
          count.toLocaleString('en-GB') +
          " vox",
      );
    } catch (err) {
      if (live()) ctx.segMsg(err.message);
    } finally {
      if (ctx.ball === b && ticket === b.ticket) {
        ctx.segBusy = false;
        ctx.render();
        ctx.$("#segMsg").scrollIntoView({ block: "nearest" });
      }
    }
  }
  function signedField(mask, w, h, sx, sy) {
    const W = w + 2,
      H = h + 2,
      N = W * H,
      L = Math.max(W, H);
    const v = new Int32Array(L),
      q = new Float64Array(L + 1),
      line = new Float64Array(L);
    function pass(data, start, n, stride, d) {
      let top = -1;
      for (let i = 0; i < n; i++) {
        const f = (line[i] = data[start + i * stride]);
        if (!Number.isFinite(f)) continue;
        let x = -Infinity;
        while (top >= 0) {
          const j = v[top];
          x = (i + j) / 2 + (f - line[j]) / (2 * d * (i - j));
          if (x > q[top]) break;
          top--;
        }
        v[++top] = i;
        q[top] = top ? x : -Infinity;
      }
      if (top < 0) return;
      for (let i = 0, j = 0; i < n; i++) {
        while (j < top && q[j + 1] < i) j++;
        data[start + i * stride] = line[v[j]] + d * (i - v[j]) ** 2;
      }
    }
    const dist = new Float64Array(N),
      out = new Float32Array(w * h);
    for (const inside of [false, true]) {
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const on =
            x > 0 && x <= w && y > 0 && y <= h && !!mask[(y - 1) * w + x - 1];
          dist[y * W + x] = on === inside ? 0 : Infinity;
        }
      for (let y = 0; y < H; y++) pass(dist, y * W, W, 1, sx * sx);
      for (let x = 0; x < W; x++) pass(dist, x, H, W, sy * sy);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++)
          out[y * w + x] +=
            (inside ? -1 : 1) * Math.sqrt(dist[(y + 1) * W + x + 1]);
    }
    return out;
  }
  function segPlaneAt(a, z, box) {
    const [l, u] = ctx.copy(box),
      k = a[2];
    l[k] = z;
    u[k] = z + 1;
    return selectionGrid(
      l,
      u,
      u.map((n, i) => n - l[i]),
      ctx.activeLayer,
    );
  }
  function planeStroke(mask, a, z, box, note) {
    const [lo, hi] = ctx.copy(box),
      [i, j, k] = a,
      w = hi[i] - lo[i],
      bits = new Uint8Array(Math.ceil(mask.length / 8));
    let n = 0;
    for (let q = 0; q < mask.length; q++)
      if (mask[q]) {
        bits[q >> 3] |= 1 << (q & 7);
        n++;
      }
    if (!n) return null;
    lo[k] = z;
    hi[k] = z + 1;
    return {
      kind: "Plane",
      note,
      a,
      lo,
      hi,
      w,
      bits,
      clip: ctx.copy(box),
      depth: 1,
      center: z,
    };
  }
  function copyAdjacent(dir) {
    if (!ctx.segActive || ctx.segAnchor || ctx.polygonDraft || ctx.drag) return;
    const a = ctx.imageView.a,
      k = a[2],
      z = ctx.P[k] + dir,
      box = ctx.viewBox();
    if (z < box[0][k] || z >= box[1][k])
      return ctx.segMsg("Outside this region.");
    if (segPlaneAt(a, z, box).some(Boolean))
      return ctx.segMsg("Destination already marked. No change.");
    const s = planeStroke(
      segPlaneAt(a, ctx.P[k], box),
      a,
      z,
      box,
      "Copy " + ctx.axes[k] + " " + ctx.P[k] + " → " + z,
    );
    if (!s) return ctx.segMsg("Current slice is empty.");
    const m = ctx.activeLayer;
    m.strokes.push(s);
    ctx.P[k] = z;
    ctx.paintChange(() => m.strokes.pop());
    ctx.segMsg("Copied to " + ctx.axes[k] + " " + z + ". Check the boundary.");
  }
  function segIdentity() {
    return {
      source: ctx.source(),
      shape: ctx.D.slice(),
      spacing: ctx.metric().slice(),
      start: ctx.toParent([0, 0, 0]),
      origin: [49, 50, 51].map((i) =>
        ctx.volume.header.getFloat32(i * 4, ctx.volume.le),
      ),
    };
  }
  function unpackLabels(doc) {
    const expected = segIdentity();
    if (
      doc?.format !== "TomoSpace-labels-1" ||
      !doc.image ||
      Object.keys(expected).some(
        (k) => JSON.stringify(doc.image[k]) !== JSON.stringify(expected[k]),
      )
    )
      throw Error("Check source, shape, spacing and origin.");
    if (
      !Array.isArray(doc.labels) ||
      !doc.labels.length ||
      doc.labels.length > 512
    )
      throw Error("Invalid label count.");
    return doc.labels.map((m, index) => {
      if (
        typeof m.name !== "string" ||
        typeof m.group !== "string" ||
        !/^#[0-9a-f]{6}$/i.test(m.color) ||
        !Array.isArray(m.strokes)
      )
        throw Error("Invalid label.");
      const strokes = m.strokes.map((s) => {
        const { a, lo, hi, w, clip } = s;
        if (
          !Array.isArray(a) ||
          !ctx.views.some(
            (v) => v.a && JSON.stringify(v.a) === JSON.stringify(a),
          ) ||
          !ctx.validBounds([lo, hi]) ||
          !ctx.validBounds(clip) ||
          w !== hi[a[0]] - lo[a[0]] ||
          lo.some((x, i) => x < clip[0][i] || hi[i] > clip[1][i]) ||
          (s.sphere &&
            (!Array.isArray(s.sphere) ||
              s.sphere.length !== 2 ||
              !s.sphere.every(Number.isFinite) ||
              !Number.isFinite(s.radius) ||
              s.radius <= 0 ||
              !Number.isFinite(s.depth) ||
              s.depth <= 0 ||
              !Number.isFinite(s.center)))
        )
          throw Error("Invalid stroke geometry.");
        const bytes = Math.ceil((w * (hi[a[1]] - lo[a[1]])) / 8);
        if (
          typeof s.bits !== "string" ||
          s.bits.length !== 4 * Math.ceil(bytes / 3)
        )
          throw Error("Invalid raster size.");
        const bits = Uint8Array.from(atob(s.bits), (c) => c.charCodeAt(0));
        if (bits.length !== bytes) throw Error("Invalid raster data.");
        return {
          a,
          lo,
          hi,
          w,
          clip,
          bits,
          kind: "Imported",
          sphere: s.sphere,
          center: s.center,
          radius: s.radius,
          depth: s.depth,
          erase: !!s.erase,
          intersect: !!s.intersect,
        };
      });
      return {
        uid: typeof m.uid==="string"?m.uid:crypto.randomUUID(),
        origin:m.origin,
        name: m.name.slice(0, 48),
        group: m.group.slice(0, 48),
        serial: index + 1,
        color: m.color,
        strokes,
      };
    });
  }
  function selectionGrid(lo, hi, size, layer = ctx.displaySelection()) {
    const [w, h, d] = size,
      N = w * h * d,
      stride = [1, w, w * h],
      out = new Uint8Array(N);
    const coord = size.map((n, i) =>
      Int32Array.from(
        { length: n },
        (_, j) => lo[i] + Math.floor(((j + 0.5) * (hi[i] - lo[i])) / n),
      ),
    );
    const edge = (axis, x) =>
      ctx.clamp(
        Math.ceil(((x - lo[axis]) * size[axis]) / (hi[axis] - lo[axis]) - 0.5),
        0,
        size[axis],
      );
    const tmp = out;
    if (
      layer?.strokes.length ||
      (ctx.segPreview && ctx.segPreview.m === layer)
    ) {
      const strokes =
        ctx.segPreview?.m === layer
          ? [...layer.strokes, ...ctx.segPreview.out]
          : layer.strokes;
      for (const s of strokes) {
        const [i, j, k] = s.a,
          a = s.lo.map((x, t) => edge(t, x)),
          b = s.hi.map((x, t) => edge(t, x));
        // Intersection only trims inside the current crop and leaves other regions intact.
        if (s.intersect && !s.erase) {
          const start = s.clip[0].map((x, t) => edge(t, x)),
            end = s.clip[1].map((x, t) => edge(t, x));
          for (let y = start[j]; y < end[j]; y++)
            for (let x = start[i]; x < end[i]; x++) {
              const n = (coord[j][y] - s.lo[j]) * s.w + coord[i][x] - s.lo[i];
              if (
                x >= a[i] &&
                x < b[i] &&
                y >= a[j] &&
                y < b[j] &&
                s.bits[n >> 3] & (1 << (n & 7))
              )
                continue;
              const offset = x * stride[i] + y * stride[j];
              for (let z = start[k]; z < end[k]; z++)
                tmp[offset + z * stride[k]] = 0;
            }
          continue;
        }
        if (a.some((x, t) => x >= b[t])) continue;
        for (let y = a[j]; y < b[j]; y++)
          for (let x = a[i]; x < b[i]; x++) {
            const X = coord[i][x],
              Y = coord[j][y],
              n = (Y - s.lo[j]) * s.w + X - s.lo[i];
            if (!(s.bits[n >> 3] & (1 << (n & 7)))) continue;
            const offset = x * stride[i] + y * stride[j];
            const r2 = s.sphere
              ? ((X + 0.5 - s.sphere[0]) ** 2 + (Y + 0.5 - s.sphere[1]) ** 2) /
                s.radius ** 2
              : 0;
            for (let z = a[k]; z < b[k]; z++) {
              if (
                s.sphere &&
                r2 + ((coord[k][z] - s.center) / (s.depth / 2)) ** 2 > 1
              )
                continue;
              tmp[offset + z * stride[k]] = s.erase ? 0 : 1;
            }
          }
      }
    }
    return out;
  }
  function selectionSlice(v) {
    const [i, j, k] = v.a,
      [l, u] = ctx.viewBox(),
      lo = l.slice(),
      hi = u.slice();
    lo[k] = ctx.P[k];
    hi[k] = ctx.P[k] + 1;
    const key = [
      ctx.paintRevision,
      ctx.segActive,
      ctx.$("#segOutline").checked,
      ctx.$("#segOpacity").value,
      ctx.$("#dimOutside").value,
      ...lo,
      ...hi,
    ].join();
    if (v.paintCache?.key === key) return v.paintCache;
    const size = hi.map((n, t) => n - lo[t]),
      labels = selectionGrid(lo, hi, size);
    const canvas = document.createElement("canvas"),
      w = (canvas.width = size[i]),
      h = (canvas.height = size[j]);
    const g = canvas.getContext("2d"),
      im = g.createImageData(w, h),
      colors = [parseInt(ctx.displaySelection().color.slice(1), 16)];
    const darkness = Math.round(255 * (1 - ctx.$("#dimOutside").value / 100));
    const outline = ctx.segActive && ctx.$("#segOutline").checked,
      opacity = ctx.segActive
        ? Math.round((255 * ctx.$("#segOpacity").value) / 100)
        : 60;
    for (let n = 0; n < labels.length; n++) {
      const p = 4 * ((h - 1 - Math.floor(n / w)) * w + (n % w));
      if (!labels[n]) {
        im.data[p + 3] = darkness;
        continue;
      }
      if (
        outline &&
        n % w &&
        n % w !== w - 1 &&
        labels[n - 1] &&
        labels[n + 1] &&
        labels[n - w] &&
        labels[n + w]
      )
        continue;
      const c = colors[labels[n] - 1];
      im.data[p] = c >> 16;
      im.data[p + 1] = (c >> 8) & 255;
      im.data[p + 2] = c & 255;
      im.data[p + 3] = opacity;
    }
    g.putImageData(im, 0, 0);
    return (v.paintCache = { key, canvas, labels });
  }
  function strokePath(g, s) {
    g.beginPath();
    if (s.kind === "Sphere" || s.points.length === 1) {
      g.arc(...s.points[0], s.radius, 0, 2 * Math.PI);
      g.fill();
    } else {
      for (const p of s.points) g.lineTo(...p);
      if (s.kind === "Lasso" || s.kind === "Polygon") {
        g.closePath();
        g.fill("evenodd");
      } else {
        g.lineCap = g.lineJoin = "round";
        g.lineWidth = 2 * s.radius;
        g.stroke();
      }
    }
  }
  return {
    ballSections,
    contourField,
    ballLimits,
    runBall,
    signedField,
    segPlaneAt,
    planeStroke,
    copyAdjacent,
    segIdentity,
    unpackLabels,
    selectionGrid,
    selectionSlice,
    strokePath,
  };
}
