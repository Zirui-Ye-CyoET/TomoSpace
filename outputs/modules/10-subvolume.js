// Shared subvolume fetcher (96 MiB, up to 48 entries, duplicate requests coalesced)
const _subvolCache = new Map();
let subvolumeBytes = 0;
const _subvolInflight = new Map();
window.fetchSubvolume = async function(entry, x0, x1, y0, y1, z0, z1) {
  if (!entry || entry.index == null) return null;
  const ix0 = Math.max(0, Math.floor(x0)), ix1 = Math.max(ix0 + 1, Math.ceil(x1));
  const iy0 = Math.max(0, Math.floor(y0)), iy1 = Math.max(iy0 + 1, Math.ceil(y1));
  const iz0 = Math.max(0, Math.floor(z0)), iz1 = Math.max(iz0 + 1, Math.ceil(z1));
  const key = [entry.index, entry.stamp || '', ix0, ix1, iy0, iy1, iz0, iz1].join(':');
  if (_subvolCache.has(key)) {
    const hit = _subvolCache.get(key);
    _subvolCache.delete(key);
    _subvolCache.set(key, hit);
    return hit;
  }
  if (_subvolInflight.has(key)) return _subvolInflight.get(key);
  const p = (async () => {
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (typeof local !== 'undefined' && local && local.key) headers['X-TomoSpace'] = local.key;
      if (typeof directoryKey === 'string' && directoryKey) headers['X-Directory'] = directoryKey;
      const res = await fetch('/stream/subvolume', {
        method: 'POST',
        headers,
        body: JSON.stringify({ index: entry.index, stamp:entry.stamp, x0: ix0, x1: ix1, y0: iy0, y1: iy1, z0: iz0, z1: iz1 }),
      });
      if (!res.ok) return null;
      const meta = JSON.parse(res.headers.get('X-Box') || '{}');
      const buf = await res.arrayBuffer();
      const data = new Float32Array(buf);
      const box = {
        data,
        x0: meta.x0 ?? ix0, x1: meta.x1 ?? ix1,
        y0: meta.y0 ?? iy0, y1: meta.y1 ?? iy1,
        z0: meta.z0 ?? iz0, z1: meta.z1 ?? iz1,
        nx: (meta.shape && meta.shape[0]) || (ix1 - ix0),
        ny: (meta.shape && meta.shape[1]) || (iy1 - iy0),
        nz: (meta.shape && meta.shape[2]) || (iz1 - iz0),
      };
      if (box.nx*box.ny*box.nz !== data.length) throw Error("Incomplete subvolume");
      _subvolCache.set(key, box);
      subvolumeBytes += data.byteLength;
      while (_subvolCache.size > 48 || subvolumeBytes > 96*1024**2) {
        const oldest = _subvolCache.keys().next().value;
        subvolumeBytes -= _subvolCache.get(oldest).data.byteLength;
        _subvolCache.delete(oldest);
      }
      return box;
    } catch {
      return null;
    } finally {
      _subvolInflight.delete(key);
    }
  })();
  _subvolInflight.set(key, p);
  return p;
};

// Coordinates stay in the original XYZ grid. The projection keeps a depth
// buffer so a pick and its XY verification always refer to the same voxel.
(() => {
  const dlg = $("#linkedPick"),
    left = $("#lp3"),
    right = $("#lp2"),
    side = 512;
  for (const c of [left, right]) c.width = c.height = side;
  let origin,
    center,
    end,
    points,
    owner,
    source,
    yaw,
    pitch,
    drag,
    frame,
    depth,
    project,
    span,
    reverse,
    hover;
  let localCube = null, cubeReq = 0;
  const cubeContains = (box, p, r) =>
    box &&
    p[0] - r >= box.x0 && p[0] + r < box.x1 &&
    p[1] - r >= box.y0 && p[1] + r < box.y1 &&
    p[2] - r >= box.z0 && p[2] + r < box.z1;
  const cubeSample = (box, x, y, z) => {
    const ix = x - box.x0, iy = y - box.y0, iz = z - box.z0;
    if (ix < 0 || ix >= box.nx || iy < 0 || iy >= box.ny || iz < 0 || iz >= box.nz) return NaN;
    return box.data[ix + box.nx * (iy + box.ny * iz)];
  };
  async function ensureLocalCube(focusPt, halfNeed) {
    if (!source || !source.streaming || !currentTomo || currentTomo.index == null) return;
    const pad = Math.min(120, Math.max(48, Math.ceil(halfNeed * 1.15)));
    if (cubeContains(localCube, focusPt, Math.ceil(halfNeed * 0.6))) return;
    const id = ++cubeReq;
    const x0 = Math.max(0, Math.floor(focusPt[0] - pad)), x1 = Math.min(D[0], Math.ceil(focusPt[0] + pad));
    const y0 = Math.max(0, Math.floor(focusPt[1] - pad)), y1 = Math.min(D[1], Math.ceil(focusPt[1] + pad));
    const z0 = Math.max(0, Math.floor(focusPt[2] - pad)), z1 = Math.min(D[2], Math.ceil(focusPt[2] + pad));
    const box = await window.fetchSubvolume(currentTomo, x0, x1, y0, y1, z0, z1);
    if (id !== cubeReq || !dlg.open || !box) return;
    localCube = box;
    render3();
    refresh();
  }
  const valid = (p) => p && p.every((x, i) => x >= 0 && x < D[i]) && inCrop(p);
  const density = ([x, y, z]) => {
    if (localCube) {
      const v = cubeSample(localCube, x, y, z);
      if (Number.isFinite(v)) return v;
    }
    return voxel(
      source,
      x * source.stride[0] + y * source.stride[1] + z * source.stride[2],
    );
  };
  const pixel = (c, e, n = side) => {
    const r = c.getBoundingClientRect();
    return [
      ((e.clientX - r.left) * n) / r.width,
      ((e.clientY - r.top) * n) / r.height,
    ];
  };
  function raster(values) {
    const tmp = document.createElement("canvas");
    tmp.width = tmp.height = span;
    const g = tmp.getContext("2d"),
      im = g.createImageData(span, span);
    let sum = 0,
      sq = 0,
      num = 0;
    for (const x of values)
      if (Number.isFinite(x)) {
        sum += x;
        sq += x * x;
        num++;
      }
    const mean = sum / (num || 1),
      gain = 55 / (Math.sqrt(Math.max(0, sq / (num || 1) - mean * mean)) || 1);
    values.forEach((x, i) => {
      const k = i * 4;
      im.data[k] =
        im.data[k + 1] =
        im.data[k + 2] =
          Number.isFinite(x) ? 126 + (x - mean) * gain : 9;
      im.data[k + 3] = 255;
    });
    g.putImageData(im, 0, 0);
    return tmp;
  }
  let mip, section;
  function render3() {
    span = +$("#lpSize").value;
    const [lo, hi] = viewBox();
    const C = Math.cos(yaw),
      S = Math.sin(yaw),
      a = Math.cos(pitch),
      b = Math.sin(pitch),
      h = span / 2,
      sign = +$("#lpSign").value;
    const values = new Float32Array(span ** 2).fill(NaN);
    depth = new Int32Array(values.length).fill(-1);
    project = (p) => {
      const [x, y, z] = p.map((t, i) => t - origin[i]);
      return [h + C * x - S * y, h - a * (S * x + C * y) + b * z].map(
        (t) => ((t + 0.5) * side) / span,
      );
    };
    // Orthographic rays, tie-break towards the plane through the current pivot.
    for (let j = 0, k = 0; j < span; j++)
      for (let i = 0; i < span; i++, k++) {
        const u = i - h,
          v = h - j;
        let best = -Infinity,
          nearest = Infinity;
        for (let d = -h; d < h; d++) {
          const t = a * v + b * d,
            x = Math.round(origin[0] + C * u + S * t),
            y = Math.round(origin[1] - S * u + C * t),
            z = Math.round(origin[2] - b * v + a * d);
          if (
            x < lo[0] ||
            x >= hi[0] ||
            y < lo[1] ||
            y >= hi[1] ||
            z < lo[2] ||
            z >= hi[2]
          )
            continue;
          const f = density([x, y, z]);
          if (
            Number.isFinite(f) &&
            (sign * f > best || (sign * f === best && Math.abs(d) < nearest))
          ) {
            best = sign * f;
            nearest = Math.abs(d);
            values[k] = f;
            depth[k] = x + D[0] * (y + D[1] * z);
          }
        }
      }
    mip = raster(values);
    paint();
  }
  function xy(x, y) {
    return [
      center[0] + Math.floor((x * span) / side) - span / 2,
      center[1] - Math.floor((y * span) / side) + span / 2,
      +$("#lpEnd").value,
    ];
  }
  function refresh(z = end?.[2] ?? center[2]) {
    $("#lpZ").value = center[2];
    $("#lpEnd").value = z;
    const values = new Float32Array(span ** 2).fill(NaN);
    for (let i = 0; i < values.length; i++) {
      const p = xy(
        (((i % span) + 0.5) * side) / span,
        ((Math.floor(i / span) + 0.5) * side) / span,
      );
      if (valid(p)) values[i] = density(p);
    }
    section = raster(values);
    paint();
  }
  function path(q = end) {
    return [...points, center, ...(q ? [q] : [])];
  }
  function paint() {
    if (!section || !mip) return;
    const q = hover || end;
    for (const c of [left, right]) {
      const g = c.getContext("2d"),
        map =
          c === left
            ? project
            : (p) => [
                ((span / 2 + 0.5 + p[0] - center[0]) * side) / span,
                ((span / 2 + 0.5 + center[1] - p[1]) * side) / span,
              ];
      g.drawImage(c === left ? mip : section, 0, 0, side, side);
      const line = (
        !owner.type && q
          ? [center.map((x, i) => 2 * x - q[i]), center, q]
          : path(q)
      ).map(map);
      if (reverse) line.reverse();
      g.lineWidth = 2;
      g.strokeStyle = "#60ffe1";
      g.fillStyle = "#ffbf54";
      g.beginPath();
      for (const p of line) g.lineTo(...p);
      g.stroke();
      if (line.length > 1) {
        const [x, y] = line.at(-1),
          [u, v] = line.at(-2);
        g.save();
        g.translate(x, y);
        g.rotate(Math.atan2(y - v, x - u));
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(-13, 6);
        g.lineTo(-13, -6);
        g.fill();
        g.restore();
      }
      g.beginPath();
      g.arc(...map(center), 6, 0, 7);
      g.stroke();
    }
    $("#lpReverse").classList.toggle("on", reverse);
    $("#lpInfo").textContent =
      (reverse ? "Reversed · " : "") +
      "XYZ " +
      center.join(" / ") +
      (q ? " → " + q.join(" / ") : " · Pick direction in XY") +
      " · XY Z " +
      $("#lpEnd").value;
    $("#lpUndo").disabled = !points.length && !end;
    $("#lpNext").disabled = !end;
    $("#lpFinish").disabled = !end && !points.length;
  }
  function setCenter(p) {
    if (!valid(p)) return;
    center = p;
    end = hover = null;
    refresh();
  }
  function start() {
    if (!volume || !obj || obj.locked || !obj.shown || obj.type > 1) {
      modelStatus.textContent =
        "Select an editable particle or filament and load a volume.";
      return;
    }
    owner = obj;
    source = volume;
    points = [];
    reverse = false;
    end = hover = section = drag = null;
    origin = center = P.map(Math.round);
    yaw = 0.28;
    pitch = 0.52;
    $("#lpTitle").textContent = owner.type
      ? "Filament · local projection"
      : "Particle · local axis";
    $("#lpFinish").textContent = owner.type ? "Finish filament" : "Save axis";
    $("#lpNext").hidden = !owner.type;
    $("#lpZ").max = $("#lpEnd").max = D[2] - 1;
    $("#lpZ").min = $("#lpEnd").min = 0;
    localCube = null;
    dlg.showModal();
    render3();
    refresh();
    ensureLocalCube(center, Math.ceil((+$("#lpSize").value || 96) * 0.85));
  }
  $("#linkFiber").onclick = $("#linkAxis").onclick = start;
  $("#lpClose").onclick = () => dlg.close();
  dlg.onclose = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    owner = source = mip = section = depth = drag = null;
  };
  dlg.onkeydown = (e) => e.stopPropagation();
  $("#lpReset").onclick = () => {
    yaw = pitch = 0;
    origin = center;
    render3();
  };
  $("#lpSign").onchange = render3;
  $("#lpSize").onchange = () => {
    render3();
    refresh();
    ensureLocalCube(center, Math.ceil((+$("#lpSize").value || 96) * 0.85));
  };
  left.onpointerdown = (e) => {
    left.setPointerCapture(e.pointerId);
    drag = [e.clientX, e.clientY, yaw, pitch, false];
  };
  left.onpointermove = (e) => {
    if (!drag) return;
    const dx = e.clientX - drag[0],
      dy = e.clientY - drag[1];
    if (Math.hypot(dx, dy) < 4 && !drag[4]) return;
    drag[4] = true;
    yaw = drag[2] + dx * 0.01;
    pitch = drag[3] + dy * 0.01;
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        render3();
      });
  };
  left.onpointercancel = () => (drag = null);
  left.onpointerup = (e) => {
    if (!drag) return;
    if (!drag[4]) {
      const [x, y] = pixel(left, e, span).map(Math.floor),
        i = depth[x + y * span];
      if (i >= 0)
        setCenter([
          i % D[0],
          Math.floor(i / D[0]) % D[1],
          Math.floor(i / D[0] / D[1]),
        ]);
    }
    drag = null;
  };
  function moveZ(z) {
    const p = [center[0], center[1], z];
    if (valid(p) && Number.isInteger(z)) {
      if (end && end[2] === center[2]) end[2] = z;
      center = p;
    }
    refresh();
    ensureLocalCube(center, Math.ceil((span || 96) * 0.85));
  }
  $("#lpZ").onchange = (e) => moveZ(e.target.valueAsNumber);
  left.onwheel = (e) => {
    e.preventDefault();
    moveZ(center[2] - Math.sign(e.deltaY));
  };
  function moveEnd(z) {
    if (Number.isInteger(z) && z >= 0 && z < D[2]) {
      if (end) end[2] = z;
      hover = null;
      refresh(z);
    } else refresh();
  }
  $("#lpEnd").onchange = (e) => moveEnd(e.target.valueAsNumber);
  right.onwheel = (e) => {
    e.preventDefault();
    moveEnd(+$("#lpEnd").value - Math.sign(e.deltaY));
  };
  right.onpointermove = (e) => {
    if (!end) {
      const q = xy(...pixel(right, e));
      hover = valid(q) ? q : null;
      paint();
    }
  };
  right.onpointerleave = () => {
    hover = null;
    paint();
  };
  right.onclick = (e) => {
    const p = xy(...pixel(right, e));
    if (e.shiftKey) return setCenter(p);
    if (!valid(p) || p.every((x, i) => x === center[i])) return;
    hover = null;
    end = p;
    paint();
  };
  $("#lpReverse").onclick = () => {
    reverse = !reverse;
    paint();
  };
  $("#lpNext").onclick = () => {
    points.push(center);
    origin = center = end;
    end = null;
    render3();
    refresh();
  };
  $("#lpUndo").onclick = () => {
    if (end) end = null;
    else origin = center = points.pop();
    render3();
    refresh();
  };
  $("#lpFinish").onclick = () => {
    if (owner !== obj || source !== volume || obj.locked || !obj.shown) return;
    let line = path();
    if (!obj.type) {
      if (!end) return;
      line = [center.map((x, i) => 2 * x - end[i]), end];
    }
    if (reverse) line.reverse();
    if (
      line.length < 2 ||
      line.some(
        (p, i) => !valid(p) || (i && p.every((x, j) => x === line[i - 1][j])),
      )
    ) {
      $("#lpInfo").textContent =
        "Check bounds and duplicate points. Both axis ends must fit.";
      return;
    }
    annCancel();
    if (obj.type) {
      modRemember();
      instance = appendInstance(obj);
      obj.items[instance] = line;
      Runtime.identify(obj);
      modVertex = line.at(-1);
      P = modVertex.slice();
      adding = drawingModel = objectSelected = false;
      modReveal();
    } else {
      obj.paired = true;
      obj.full = false;
      placeParticle(line[0]);
      placeParticle(line[1]);
    }
    dlg.close();
  };
  for (const [i, b] of [...$("#pickModes").children].entries())
    b.onclick = () => {
      const m = $("#annMode");
      m.selectedIndex = i;
      m.dispatchEvent(new Event("change"));
    };
  $("#pickDiameter").onchange = (e) => {
    if (nmPerVoxel()) setRadius(e.target.valueAsNumber / 2 / nmPerVoxel());
  };
  $("#pickRadius").onchange = $("#pickIDs").onchange = modPaint;
})();

