// One explicit volume slot. Never add volumes to the proxy LRU.
let qualitySlot = null,
  qualityAheadJob,
  qualitySource;
const quality = () => $("#qualityMode").value;
function localDensity(t) {
  return (
    t?.stack?.full ||
    (qualitySlot?.t === t && qualitySlot?.stamp === t?.stamp
      ? qualitySlot?.volume
      : null)
  );
}
function qualityControls() {
  const t = tomos[browsing],
    b = $("#qualityLoad");
  if (!t) return;
  b.disabled = !!t.stack.full;
  b.textContent = t.stack.full
    ? "Local volume"
    : qualitySlot?.t === t
      ? qualitySlot.volume
        ? "Release Full Volume"
        : "Cancel · " + qualitySlot.percent + "%"
      : "Load Full Volume" +
        (t.streamHeader
          ? " · " + (t.streamHeader.size / 1024 ** 3).toFixed(2) + " GiB"
          : "");
}
$("#qualityLoad").onclick = async () => {
  const t = tomos[browsing];
  if (!t || t.stack.full) return;
  const prior = qualitySlot;
  prior?.controller.abort();
  qualitySlot = null;
  if (prior?.t === t) {
    qualityControls();
    queueView();
    return;
  }
  const job = (qualitySlot = {
    t,
    stamp: t.stamp,
    controller: new AbortController(),
    percent: 0,
  });
  function progress(x) {
    if (job !== qualitySlot) throw new DOMException("Cancelled", "AbortError");
    const n = Math.floor(x * 100);
    if (n !== job.percent) {
      job.percent = n;
      qualityControls();
    }
  }
  qualityControls();
  try {
    const f = await entryFile(t, job.controller.signal, (x) =>
      progress(0.8 * x),
    );
    progress(0.8);
    const v = await readMRC(f, (x) => progress(0.8 + 0.2 * x));
    if (job !== qualitySlot) return;
    if (t.stamp !== job.stamp || v.shape.some((x, i) => x !== t.stack.shape[i]))
      throw Error("Source changed · reload the volume");
    job.volume = v;
    if (t === tomos[browsing]) {
      $("#qualityMode").value = "Original";
      releaseStream();
      queueView();
    }
  } catch (e) {
    if (job === qualitySlot) {
      qualitySlot = null;
      $("#galleryMessage").textContent = e.message;
    }
  } finally {
    qualityControls();
  }
};
$("#qualityMode").onchange = () => {
  releaseStream();
  queueView();
};
function trimPlanes() {
  while (streamBytes > +$("#qualityLimit").value * 1024 ** 2) {
    const key = streamPlanes.keys().next().value;
    streamBytes -= streamPlanes.get(key).data.byteLength;
    streamPlanes.delete(key);
  }
}
$("#qualityLimit").onchange = trimPlanes;
$("#qualityAhead").onchange = () => {
  qualityAheadJob?.abort();
  qualityAheadJob = null;
  queueView();
};
function prefetchOriginal(t, mode, pos) {
  const delta = +$("#qualityAhead").value,
    k = viewPlanes[mode][2];
  if (!delta || pos + delta < 0 || pos + delta >= t.stack.shape[k]) return;
  const key = [t.index, t.stamp, mode, pos, delta].join("/");
  if (qualityAheadJob?.key === key) return;
  qualityAheadJob?.abort();
  const job = (qualityAheadJob = new AbortController());
  job.key = key;
  setTimeout(() => {
    if (!job.signal.aborted)
      getPlane(t, mode, pos + delta, job.signal, "float").catch(() => {});
  }, 180);
}
function qualityLabel(s, native) {
  const full = localDensity(tomos[browsing]);
  qualitySource =
    viewMode === 3
      ? "3D · preview"
      : native
        ? quality() === "Original"
          ? "Stream · Float32"
          : "Stream · display"
        : full && quality() !== "Preview"
          ? "Local · MRC " + full.mode
          : quality() === "Original"
            ? s.remote
              ? "Waiting for source"
              : "Load Full Volume for Original"
            : "Preview";
  $("#qualityInfo").textContent =
    qualitySource + " · " + viewXY.width + " × " + viewXY.height;
}
function localOriginal(s, mode, v) {
  const [i, j, k] = viewPlanes[mode],
    w = (viewXY.width = s.shape[i]),
    h = (viewXY.height = s.shape[j]);
  const raw = new Float32Array(w * h),
    stride = v.stride;
  for (let y = h - 1, p = 0; y >= 0; y--) {
    const base = s.position[k] * stride[k] + y * stride[j];
    for (let x = 0; x < w; x++)
      raw[p++] = (voxel(v, base + x * stride[i]) - s.lo) * s.gain;
  }
  reviewPixels(raw, new ImageData(w, h));
  return true;
}
function triDensity(v, x, y, z) {
  const [w, h, d] = v.shape;
  if (
    x < -1e-7 ||
    y < -1e-7 ||
    z < -1e-7 ||
    x > w - 1 + 1e-7 ||
    y > h - 1 + 1e-7 ||
    z > d - 1 + 1e-7
  )
    return NaN;
  x = clamp(x, 0, w - 1);
  y = clamp(y, 0, h - 1);
  z = clamp(z, 0, d - 1);
  const i = x | 0,
    j = y | 0,
    k = z | 0,
    [sx, sy, sz] = v.stride,
    base = i * sx + j * sy + k * sz;
  const a = i < w - 1 ? sx : 0,
    b = j < h - 1 ? sy : 0,
    c = k < d - 1 ? sz : 0;
  x -= i;
  y -= j;
  z -= k;
  const row = (n) => voxel(v, n) * (1 - x) + voxel(v, n + a) * x;
  return (
    (row(base) * (1 - y) + row(base + b) * y) * (1 - z) +
    (row(base + c) * (1 - y) + row(base + b + c) * y) * z
  );
}
function densityHistogram(raw) {
  const root = $("#densityRange"),
    s = tomos[browsing]?.stack;
  root.hidden = !s || quality() !== "Original" || viewMode === 3;
  if (root.hidden) return;
  let min = Infinity,
    max = -Infinity;
  for (let i = 0; i < raw.length; i++) {
    const x = raw[i];
    if (!Number.isFinite(x)) continue;
    min = Math.min(min, x);
    max = Math.max(max, x);
  }
  if (!Number.isFinite(min)) {
    root.hidden = true;
    return;
  }
  const bins = new Uint32Array(256),
    scale = 255 / (max - min || 1);
  for (let i = 0; i < raw.length; i++)
    if (Number.isFinite(raw[i])) bins[Math.round((raw[i] - min) * scale)]++;
  const g = $("#densityPlot").getContext("2d"),
    peak = Math.sqrt(Math.max(...bins));
  g.clearRect(0, 0, 256, 44);
  g.fillStyle = "#6edac9";
  bins.forEach((n, i) => g.fillRect(i, 44, 1, (-42 * Math.sqrt(n)) / peak));
  root.querySelector("small").textContent =
    "Density · " +
    [min, max].map((x) => +(x / s.gain + s.lo).toPrecision(6)).join(" … ");
}
