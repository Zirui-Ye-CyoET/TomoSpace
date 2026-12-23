// The project owns the queue. A view change never cancels a transfer.
let qualityAheadJob, qualitySource, runningOriginal;
const quality = () => $("#qualityMode").value;
let queuePaused=false;
const originals = new Map(),
  pendingOriginals = [],
  heldVolumes = new WeakSet();
const preloadEnabled = () =>
  $("#autoOriginal").checked && quality() !== "Preview";
function originalJob(t) {
  const job = originals.get(t);
  return job && (!job.stamp || job.stamp === t.stamp) ? job : null;
}
function localDensity(t) {
  if (!t) return null;
  if (t === currentTomo && volume) return volume;
  const job = originalJob(t);
  if (job?.volume) job.used = performance.now();
  return t.stack?.full || job?.volume || null;
}
function calibratedFile(file, header) {
  return new File([header.bytes, file.slice(1024)], file.name, {
    lastModified: +header.stamp.split(",")[1],
  });
}
function originalStatus(t) {
  const j = originalJob(t);
  if (!j) return "";
  if (j.volume) return "Ready";
  if (j.error) return "Failed";
  if (j.done) return "Cached";
  return j === runningOriginal ? j.percent + "%" : "Queued";
}
function originalRow(t, i) {
  const row = $("#startRows").children[i];
  if (row) {
    row.dataset.original = originalStatus(t);
    const cell = row.children[1];
    if (cell) cell.dataset.state = row.dataset.original;
  }
}
function qualityControls() {
  const t = tomos[browsing],
    b = $("#qualityLoad");
  $("#startPreload").checked = $("#autoOriginal").checked;
  const jobs = [...originals.values()];
  $("#originalCount").textContent =
    local?.streaming && !jobs.length ? "Server rendering · on demand" : jobs.filter((j) => j.volume || (j.file && j.done)).length +
    " / " +
    jobs.length +
    " cached" +
    (quality() === "Preview" ? " · Preview" : "");
  if (!t?.stack) return;
  const j = originalJob(t);
  b.disabled = !!t.stack.full || t === currentTomo;
  b.textContent = b.disabled
    ? "Local volume"
    : j?.volume
      ? "Release Full Volume"
      : j && !j.done
        ? (j === runningOriginal ? "Loading · " + j.percent + "%" : "Queued") +
          " · Cancel"
        : j?.file
          ? "Decode cached volume"
          : "Load Full Volume" +
            (t.streamHeader
              ? " · " + (t.streamHeader.size / 1024 ** 3).toFixed(2) + " GiB"
              : "");
}
function discardOriginal(t) {
  const j = originals.get(t);
  if (!j) return;
  originals.delete(t);
  j.controller.abort();
  const i = pendingOriginals.indexOf(j);
  if (i >= 0) pendingOriginals.splice(i, 1);
  if (runningOriginal !== j) j.resolve();
  originalRow(t, tomos.indexOf(t));
}
function releaseOriginal() {
  for (const t of originals.keys()) discardOriginal(t);
  qualityControls();
}
// Retain the File separately. Returning to a cold entry only costs local decode.
function trimOriginals(reserve = 0, keep = null) {
  const jobs = [...originals.values()]
    .filter((j) => j.volume)
    .sort((a, b) => a.used - b.used);
  let total = reserve + jobs.reduce((n, j) => n + j.bytes, 0);
  const limit = Number($("#originalBudget").value) * 1024 ** 3;
  for (const j of jobs) {
    if (total <= limit) break;
    if (j.t === currentTomo || j.t === tomos[browsing] || j.t === keep)
      continue;
    total -= j.bytes;
    j.volume = null;
    originalRow(j.t, tomos.indexOf(j.t));
  }
  return total <= limit;
}
function scheduleOriginal() {
  for (const t of originals.keys())
    if (!listedGrid(t) || !originalJob(t)) discardOriginal(t);
  if (preloadEnabled())
    for (const t of tomos) {
      if (
        !local?.streaming ||
        t.index == null ||
        heldVolumes.has(t) ||
        t === currentTomo ||
        t.stack?.full ||
        (t.streamHeader && !t.streamHeader.large)
      )
        continue;
      const j = originalJob(t);
      if (!j || (j.file && j.done && !j.volume && t === tomos[browsing]))
        startOriginal(t, true);
    }
  qualityControls();
}
function startOriginal(t, auto, priority = !auto) {
  const old = originalJob(t);
  if (old?.volume) return old.ready;
  if (old && !old.done) {
    if (priority) {
      old.auto = false;
      const i = pendingOriginals.indexOf(old);
      if (i > 0) pendingOriginals.unshift(...pendingOriginals.splice(i, 1));pumpOriginals();
    }
    return old.ready;
  }
  const j = {
    t,
    auto,
    stamp: t.stamp,
    file: old?.file,
    controller: new AbortController(),
    percent: 0,
  };
  j.ready = new Promise((resolve) => (j.resolve = resolve));
  originals.set(t, j);
  if (priority || (old?.file && t === tomos[browsing]))
    pendingOriginals.unshift(j);
  else pendingOriginals.push(j);
  originalRow(t, tomos.indexOf(t));
  pumpOriginals();
  return j.ready;
}
async function pumpOriginals() {
  if ((queuePaused && pendingOriginals[0]?.auto) || runningOriginal || !pendingOriginals.length) return;
  const j = (runningOriginal = pendingOriginals.shift()); j.started=performance.now();
  const {
    t,
    controller: { signal },
  } = j;
  function progress(x) {
    if (signal.aborted || !listedGrid(t))
      throw new DOMException("Cancelled", "AbortError");
    const n = Math.floor(x * 100);
    if (j.percent !== n) {
      j.percent = n;
      originalRow(t, tomos.indexOf(t));
      qualityControls();
    }
  }
  try {
    const h = await inspectInput(t);
    if (j.auto && h && !h.large) {
      discardOriginal(t);
      return;
    }
    progress(0);
    j.stamp = t.stamp;
    // Feed the decoder during the transfer; the second branch keeps a reusable browser file.
    let streamed
    if (!j.file && h?.large && t.index!=null && trimOriginals(h.size,t) && typeof ReadableStream!=="undefined") {
      const response=await new window.VolumeAPI(local.key).full(t.index, signal)
      const size=Number(response.headers.get("Content-Length")), modified=Number(response.headers.get("X-Modified"))
      const stamp=[size,modified].join()
      if(size!==h.size || (t.stamp!==stamp&&!j.previousStamps?.has(stamp)))throw Error("Volume changed during preload")
      const [cache, input]=response.body.tee()
      let part=new Uint8Array(),offset=0,pos=0
      const reader=input.getReader()
      const source={size,async readRange(a,b){
        if(a<pos||b>size)throw Error("Invalid volume range")
        const out=new Uint8Array(b-a)
        while(pos<b){
          if(offset===part.length){
            const {done,value}=await reader.read()
            if(done)throw Error("Incomplete volume")
            part=value;offset=0
          }
          const n=Math.min(part.length-offset,(pos<a?a:b)-pos)
          if(pos>=a)out.set(part.subarray(offset,offset+n),pos-a)
          offset+=n;pos+=n
        }
        progress(.99*pos/size)
        return out.buffer
      }}
      const [blob,decoded]=await Promise.all([new Response(cache).blob(),Science.readMRC({name:t.name},null,false,null,source)])
      if(blob.size!==size)throw Error("Incomplete volume transfer")
      j.file=new File([blob],t.name,{lastModified:modified})
      if(j.previousStamps?.has(stamp))j.file=calibratedFile(j.file,j.header)
      streamed=decoded;streamed.file=j.file
    }
    if (!j.file)
      j.file = await entryFile(
        t,
        signal,
        (x) => progress(0.8 * x),
        (f, stamp) => {
          if (!j.previousStamps?.has(stamp)) return f;
          return calibratedFile(f, j.header);
        },
      );
    if(!streamed)progress(0.8);
    const shape = h?.shape || t.stack.shape;
    const fits = trimOriginals(j.file.size, t);
    if (!streamed && !fits && j.auto && t !== tomos[browsing]) return;
    const v = streamed || await features.gallery.decodeGalleryStack(
      j.file,
      0,
      signal,
      (x) => progress(0.8 + 0.2 * x),
      true,
    );
    progress(1);
    if (t.stamp !== j.stamp || v.shape.some((x, i) => x !== shape[i]))
      throw Error("Source changed · reload the volume");
    if (j.header) {
      v.file = j.file;
      v.spacing = j.header.spacing.slice();
      v.disk = v.spacing.slice();
      v.header = new DataView(j.header.bytes.buffer);
    }
    j.volume = v;
    j.bytes = v.blocks.reduce((n, b) => n + b.byteLength, 0);
    j.used = performance.now();
    if (t === tomos[browsing] && gallery.open && t.stack) {
      if (j.manual) $("#qualityMode").value = "Original";
      queueView();
    }
  } catch (e) {
    if (!signal.aborted) {
      j.error = e.message; j.controller.abort();
      heldVolumes.add(t);
      if (t === tomos[browsing])
        $("#galleryMessage").textContent =
          "Original unavailable · " + e.message;
    }
  } finally {
    j.done = true; j.elapsed=performance.now()-j.started;
    runningOriginal = null;
    j.resolve();
    originalRow(t, tomos.indexOf(t));
    qualityControls();
    pumpOriginals();
  }
}
$("#qualityLoad").onclick = () => {
  const t = tomos[browsing],
    j = originalJob(t);
  if (!t || t.stack.full || t === currentTomo) return;
  if (j && (!j.done || j.volume)) {
    heldVolumes.add(t);
    discardOriginal(t);
    qualityControls();
    queueView();
    return;
  }
  heldVolumes.delete(t);
  startOriginal(t, false);
  originals.get(t).manual = true;
  qualityControls();
};
function updatePreload() {
  if (!preloadEnabled()) {
    for (const [t, j] of originals)
      if (j.auto && !j.done) {
        if (j.file) {
          j.controller.abort();
          j.done = true;
        } else discardOriginal(t);
      }
  }
  scheduleOriginal();
}
$("#startPreload").onchange = (e) => {
  $("#autoOriginal").checked = e.target.checked;
  if (e.target.checked && quality() === "Preview")
    $("#qualityMode").value = "Adaptive";
  updatePreload();
};
$("#originalBudget").onchange = () => trimOriginals();
$("#autoOriginal").onchange = updatePreload;
$("#qualityMode").onchange = () => {
  releaseStream();
  if(tomos[browsing]?.stack?.remote)prepareSide(tomos[browsing]);
  queueView();
  updatePreload();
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
      ? s.remote ? "3D · "+(serverRay?.renderer||"Rendering")+" · Source grid" : "3D · preview"
      : native
        ? quality() === "Original"
          ? "Stream · Float32"
          : quality()==="Preview" ? "Stream · preview" : "Stream · display"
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
