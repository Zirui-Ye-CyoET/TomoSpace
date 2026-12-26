const streamThreshold = 16 * 1024 ** 2;
async function inspectInput(t) {
  if (!local?.streaming || t.index == null) return;
  if (t.streamHeader) return t.streamHeader;
  if (t.readingHeader) return t.readingHeader;
  t.readingHeader = (async () => {
    const f = await middleFile(t);
    const bytes = await f.slice(0, 1024).arrayBuffer();
    const view=new DataView(bytes)
    const { shape, spacing, le, order } = Science.parseHeader(view, f.size);
    const tag = new TextDecoder()
      .decode(new Uint8Array(bytes, 224, 80))
      .match(/^TomoSpace mean bin (\d+)/);
    return (t.streamHeader = {
      size: f.size, origin:Science.origin(view,le,order,spacing),
      shape,
      spacing,
      le,
      mode: view.getInt32(12, le),
      headerBytes: bytes.slice(0),
      disk: spacing.slice(),
      grid: shape.slice(),
      binTag: tag ? +tag[1] : null,
      large: f.size >= streamThreshold,
    });
  })();
  try {
    return await t.readingHeader;
  } finally {
    delete t.readingHeader;
  }
}
async function streamRead(t, axis, pos, quality, signal, radius = 0, proj = "Mean") {
  if (t.index == null && t.library?.id && typeof catalogCall === "function") {
    try {
      const opened = await catalogCall("open", { items: [{ id: t.library.id }] });
      if (opened?.[0]?.index != null) t.index = opened[0].index;
    } catch {}
  }
  const api = new window.VolumeAPI(local.key, typeof directoryKey !== "undefined" ? directoryKey : "");
  const rad = Math.max(0, Math.min(50, radius | 0));
  for (let i = 0; ; i++) {
    const stamp = t.stamp;
    try {
      const res = await api.slice(
        { index: t.index, axis, pos, quality, stamp, radius: rad, proj },
        signal,
      );
      const meta = JSON.parse(res.headers.get("X-Plane"));
      const bytes = await res.arrayBuffer();
      if (stamp !== t.stamp && i === 0) continue;
      return { ...meta, data: quality==="float"?new Float32Array(bytes):new Uint8ClampedArray(bytes) };
    } catch (err) {
      if (i || signal?.aborted || (!t.writingHeader && stamp === t.stamp))
        throw err;
      await t.writingHeader;
    }
  }
}
async function compactCover(t, signal) {
  const header = await inspectInput(t);
  if (!header?.large) return;
  const { data, w, h, pos, low, high } = await streamRead(t, "XY", null, "quick", signal);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d"),
    im = g.createImageData(w, h);
  for (let y = 0, p = 0; y < h; y++)
    for (let x = 0; x < w; x++, p += 4) {
      im.data[p] = im.data[p + 1] = im.data[p + 2] = data[(h - 1 - y) * w + x];
      im.data[p + 3] = 255;
    }
  g.putImageData(im, 0, 0);
  const blob = await pngBlob(canvas);
  const { shape, spacing, binTag } = header;
  t.cover = { blob, shape, spacing, z: pos, binTag };
  const valid = (values, ang) =>
    Array.isArray(values) &&
    values.length === 3 &&
    values.every(
      (v, i) =>
        Number.isFinite(v) &&
        (ang || (Number.isInteger(v) && v >= 0 && v < shape[i])),
    );
  t.stack = {
    remote: true, w:shape[0], h:shape[1], lo:low, gain:255/(high-low),
    projection:{w:0,h:0,d:0},
    bytes: 0,
    shape,
    position: valid(t.viewPosition)
      ? t.viewPosition.slice()
      : shape.map((n) => n >> 1),
    angles: valid(t.viewAngles, true) ? t.viewAngles.slice() : [-20, 24, 0],
  };
}

// Store only displayed planes in the browser.
const streamPlanes = new Map();
let streamBytes = 0,
  streamTicket = 0,
  streamLoader;
function releaseStream() {
  cineStop()
  qualityAheadJob?.abort();qualityAheadJob=null;
  serverRay?.controller.abort();serverRay=null
  viewXY.frameStack=null
  streamTicket++;
  streamLoader?.abort();
  clearTimeout(detailJob?.timer);
  detailJob?.controller.abort();
  detailJob = null;
}
function cachedPlane(key) {
  const hit = streamPlanes.get(key);
  if (hit) {
    streamPlanes.delete(key);
    streamPlanes.set(key, hit);
  }
  return hit;
}
async function getPlane(t, mode, pos, signal, format="display") {
  const axis = ["XY", "XZ", "YZ"][mode],
    key = [t.index, t.stamp, axis, pos,format].join("/");
  const found = cachedPlane(key);
  if (found) return found;
  const plane = await streamRead(t, axis, pos, format, signal);
  if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
  if (!streamPlanes.has(key)) {
    streamPlanes.set(key, plane);
    streamBytes += plane.data.byteLength;
    trimPlanes();
  }
  return plane;
}
let detailJob = null;
function refineSection(s, frame, count) {
  const t = tomos[browsing],
    { W: w, H: h, point, u, v, n, fx, fy } = frame;
  const basis = point(0, 0).map((p, i) => [u[i] * fx, -v[i] * fy, n[i], p]);
  const spec = {
    index: t.index,
    stamp: t.stamp,
    axis: "oblique",
    pos: null,
    quality: quality()==="Original"?"float":"display8",
    radius: 0,
    basis,
    w,
    h,
    count,
  };
  const id = JSON.stringify(spec);
  if (detailJob?.id === id && detailJob.value) return detailJob.value;
  if (w * h * count > 16000000) {
    $("#galleryMessage").textContent = "Reduce Img to render this section";
    return;
  }
  $("#galleryMessage").textContent = "";
  if (detailJob && detailJob.inFlight) {
    detailJob.pendingSpec = { id, spec, t, s };
    return null;
  }
  const runSection = async (reqId, reqSpec, reqT, reqS) => {
    const ctrl = new AbortController();
    const job = (detailJob = { id: reqId, controller: ctrl, inFlight: true, value: null, pendingSpec: null });
    try {
      const res = await new window.VolumeAPI(local.key).slice(reqSpec, ctrl.signal);
      const hdr = JSON.parse(res.headers.get("X-Plane"));
      const { low, high } = hdr;
      const isFloat = reqSpec.quality === "float";
      const is8 = reqSpec.quality === "display8" || hdr.bits === 8;
      const buf = await res.arrayBuffer();
      const img = isFloat ? new Float32Array(buf) : is8 ? new Uint8Array(buf) : new Uint16Array(buf);
      if (tomos[browsing] !== reqT) { job.inFlight = false; return; }
      if (isFloat) {
        job.value = Float32Array.from(img, x => (x - reqS.lo) * reqS.gain);
      } else if (is8) {
        const scale = (high - low) / 254;
        job.value = Float32Array.from(img, x => x === 255 ? NaN : (low + x * scale - reqS.lo) * reqS.gain);
      } else {
        const scale = (high - low) / 65534;
        job.value = Float32Array.from(img, x => x === 65535 ? NaN : (low + x * scale - reqS.lo) * reqS.gain);
      }
      job.inFlight = false;
      queueView();
      if (job.pendingSpec) {
        const next = job.pendingSpec;
        job.pendingSpec = null;
        if (next.id !== job.id && tomos[browsing] === next.t) runSection(next.id, next.spec, next.t, next.s);
      }
    } catch (err) {
      job.inFlight = false;
      if (err.name === "AbortError" || job !== detailJob) return;
      detailJob = null;
      $("#galleryMessage").textContent = err.message;
    }
  };
  runSection(id, spec, t, s);
}
function exactPlane(s, mode) {
  const t = tomos[browsing],
    pos = s.position[viewPlanes[mode][2]];
  const format=quality()==="Original"?"float":quality()==="Preview"?"quick":"display";
  const id = [t.index, t.stamp, mode, pos,format].join("/");
  if (detailJob?.id === id) return detailJob.value;
  clearTimeout(detailJob?.timer);
  detailJob?.controller.abort();
  const job = (detailJob = { id, controller: new AbortController() });
  $("#galleryMessage").textContent = "";
  const cached = cachedPlane(
    [t.index, t.stamp, ["XY", "XZ", "YZ"][mode], pos,format].join("/"),
  );
  if (cached) return (job.value = cached);
  job.timer = setTimeout(async () => {
    try {
      const result = await getPlane(t, mode, pos, job.controller.signal,format);
      if (job !== detailJob || tomos[browsing] !== t) return;
      job.value = result;
      queueView();
    } catch (e) {
      if (e?.name === "AbortError" || job !== detailJob) return;
      detailJob = null;
      if (!t._streamRetry || Date.now() - t._streamRetry > 1500) {
        t._streamRetry = Date.now();
        $("#galleryMessage").textContent = "Reconnecting stream…";
        setTimeout(() => { if (tomos[browsing] === t) queueView(); }, 450);
      } else {
        $("#galleryMessage").textContent = e.message || "Cannot fetch slice";
      }
    }
  }, 0);
  return null;
}
function paintStreamPlane(s, mode) {
  const frame = exactPlane(s, mode);
  if (!frame) return false;
  const { w, h, data, low, high } = frame;
  if(!s.windowSet && frame.step===1){
    s.lo=low;s.gain=255/(high-low);s.windowSet=true;
  }
  viewXY.frameStack=s;viewXY.frameMode=mode;
  if(cinePaint(frame,s))return true
  if (viewXY.width !== w) viewXY.width = w;
  if (viewXY.height !== h) viewXY.height = h;
  const raw = new Float32Array(w * h);
  if(data instanceof Float32Array)prefetchOriginal(tomos[browsing],mode,s.position[viewPlanes[mode][2]])
  const m = data instanceof Float32Array?s.gain:((high - low) * s.gain) / 255,
    b = ((data instanceof Float32Array?0:low) - s.lo) * s.gain;
  for (let y = 0, p = 0; y < h; y++)
    for (let x = 0; x < w; x++) raw[p++] = data[(h - y - 1) * w + x] * m + b;
  reviewPixels(raw, new ImageData(w, h));
  return true;
}

// Navigate · Stream retired in v0.8.8: Navigate always opens full-featured analysis.

// Side panels must never gate first paint or ship a preview volume.
async function serverProfile(t, signal) {
  const shape=t.stack.shape, n=shape[2];
  if(n<3)return null;
  const {data}=await streamRead(t,"profile",null,"float",signal);
  if(data.length!==2*n)throw Error("Invalid section profile");
  return fitDensityProfile([0,0,0],shape,Array.from(data.subarray(0,n)),Array.from(data.subarray(n)));
}
function prepareSide(t){
  const ticket=streamTicket,s=t.stack;
  if(t.qProfile&&s.side)return;
  const active=()=>ticket===streamTicket&&tomos[browsing]===t&&t.stack===s;
  streamLoader=new AbortController();
  const signal=streamLoader.signal;
  setTimeout(async()=>{
    if(!active())return;
    try{
      if(!s.side){
        const frame=await streamRead(t,"XZ",null,"quick",signal);
        if(!active())return;
        const {w,h,data}=frame, im=new ImageData(w,h);
        for(let y=0,p=0;y<h;y++)for(let x=0;x<w;x++,p+=4){
          im.data[p]=im.data[p+1]=im.data[p+2]=data[(h-1-y)*w+x];
          im.data[p+3]=255;
        }
        s.side=im;
        slabMini();
      }
      if(!t.qProfile){
        const profile=await serverProfile(t,signal);
        if(!active()||!profile)return;
        t.qProfile=profile;
        if(!reviewOf(t).slab)autoSlab(t);
        drawReviewSlab();
      }
    }catch(e){if(active()&&!signal.aborted)$("#rvStatus").textContent=e.message}
  },350);
}
let serverRay=null;
function paintServerRay(s,c,u,down,n,W,H,m,scale,dims,settings){
  const t=tomos[browsing], k=Math.min(1,2048/Math.max(W,H)), extent=Math.hypot(...dims);
  const spec={index:t.index,stamp:t.stamp,axis:"projection",quality:"display",pos:null,radius:0,
    dims,method:$("#rayMethod").value,w:Math.max(1,Math.round(W*k)),h:Math.max(1,Math.round(H*k)),
    camera:u.map((a,i)=>[a*W/m,down[i]*H/m,n[i]*extent].map(x=>x/(scale[i]*s.shape[i]))),
    window:[settings.low,settings.high,settings.opacity,+settings.invert]};
  const id=JSON.stringify(spec);
  if(serverRay?.id===id){
    if(!serverRay.value)return false;
    c.getContext("2d").drawImage(serverRay.value,0,0,W,H);
    return true;
  }
  serverRay?.controller.abort();
  const job=serverRay={id,spec,controller:new AbortController()};
  setTimeout(async()=>{
    if(job!==serverRay||viewMode!==3)return;
    try{
      const res=await new window.VolumeAPI(local.key).slice(spec,job.controller.signal);
      const {w,h,grid,renderer}=JSON.parse(res.headers.get("X-Plane"));
      const pixels=new Uint8Array(await res.arrayBuffer());
      if(job!==serverRay||t!==tomos[browsing])return;
      const canvas=document.createElement("canvas");
      canvas.width=w;canvas.height=h;
      const im=new ImageData(w,h);
      for(let p=0;p<pixels.length;p++){
        im.data[4*p]=im.data[4*p+1]=im.data[4*p+2]=pixels[p];
        im.data[4*p+3]=255;
      }
      canvas.getContext("2d").putImageData(im,0,0);
      s.projection={w:grid[0],h:grid[1],d:grid[2]};
      job.renderer=renderer;job.value=canvas;
      queueView();
    }catch(e){if(e?.name==="AbortError"||job!==serverRay)return;serverRay=null;$("#galleryMessage").textContent=e.message}
  },25);
  return false;
}

// The project owns the queue. A view change never cancels a transfer.
let qualityAheadJob, qualitySource, runningOriginal;
const quality = () => "Adaptive";
let queuePaused=false;
const originals = new Map(),
  pendingOriginals = [],
  heldVolumes = new WeakSet();
const preloadEnabled = () => false;
function originalJob(t) {
  const job = originals.get(t);
  return job && (!job.stamp || job.stamp === t.stamp) ? job : null;
}
function localDensity(t) {
  if (!t) return null;
  if (t === currentTomo && volume && !volume.streaming) return volume;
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
  if (!b || !t?.stack) return;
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
function scheduleOriginal() { return;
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
if ($("#qualityLoad")) $("#qualityLoad").onclick = () => {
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
              : "Original via server stream"
            : "Preview";
  $("#qualityInfo").textContent =
    qualitySource + " · " + viewXY.width + " × " + viewXY.height;
}
function localOriginal(s, mode, v) {
  const [i, j, k] = viewPlanes[mode],
    w = s.shape[i],
    h = s.shape[j];
  if (viewXY.width !== w) viewXY.width = w;
  if (viewXY.height !== h) viewXY.height = h;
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

// v0.9.5 Shared streaming 3D subvolume fetcher (8-entry LRU + inflight deduplication)
const _subvolCache = new Map();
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
        body: JSON.stringify({ index: entry.index, x0: ix0, x1: ix1, y0: iy0, y1: iy1, z0: iz0, z1: iz1 }),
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
      _subvolCache.set(key, box);
      while (_subvolCache.size > 8) _subvolCache.delete(_subvolCache.keys().next().value);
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

// One logical Gallery row, independent image histories for each sampling grid.
const sourceGrid = (t) => t?.originalGrid || t;
const versionPaths = (t) => [
  ...(sourceGrid(t)?.leveling?.files || []),
  ...(sourceGrid(t)?.derivatives || []),
];
const gridTitle = (t) => t?.variant?.title || "Original";
function scaleGrid(factor) {
  return [0, 1, 2].map((i) =>
    [0, 1, 2].map((j) => (i === j ? factor : 0)).concat((factor - 1) / 2),
  );
}
async function registerBin(t, name, factor, input) {
  if (!serverActive() || t.index == null || t.variant) return;
  const ref = await postLocal("/project/ref", "saved:" + name);
  const saved = JSON.parse(await postLocal("/project/resolve", ref));
  if (!saved) throw Error("Cannot register the saved volume");
  const hash = await fingerprint(saved);
  const path = saved.label;
  const item = {
    path,
    ref,
    hash,
    factor,
    input,
    title: "Bin " + input * factor + "×",
  };
  (t.derivatives ??= []).push(item);
  touchProject();
  return item;
}
async function resolveBin(root, item) {
  const saved = JSON.parse(await postLocal("/project/resolve", item.ref));
  if (!saved || (await fingerprint(saved)) !== item.hash)
    throw Error("Binned volume missing or changed");
  const h = await inspectInput(root),
    b = await inspectInput(saved);
  const f = item.factor;
  if (
    !Number.isSafeInteger(f) ||
    f < 2 ||
    !b ||
    !h ||
    h.shape.some((x, i) => Math.floor(x / f) !== b.shape[i])
  )
    throw Error("Binned grid mismatch");
  return {
    ...saved,
    originalShape: h.shape,
    shape: b.shape,
    forward: scaleGrid(1 / f),
    inverse: scaleGrid(f),
    scale: f,
  };
}
const versionId = (t) => t?.variant?.name || "";
const gridName = (f) => f.path.split(/[\\/]/).pop();
const versionCache = new WeakMap();
function family(t) {
  const root = sourceGrid(t);
  if (!versionCache.has(root)) versionCache.set(root, new Map([["", root]]));
  return versionCache.get(root);
}
function listedGrid(t) {
  return tomos.some((x) => sourceGrid(x) === sourceGrid(t));
}
function gridPoint(matrix, p, vector = false) {
  if (!matrix || !p) return p;
  return matrix
    .slice(0, 3)
    .map(
      (row) =>
        row[0] * p[0] + row[1] * p[1] + row[2] * p[2] + (vector ? 0 : row[3]),
    );
}
function gridRecord(r, m) {
  const result = { ...r };
  for (const k of ["tail", "head", "side"])
    if (r[k]) result[k] = gridPoint(m, r[k]);
  for (const k of ["tangent", "normal"])
    if (r[k]) result[k] = gridPoint(m, r[k], true);
  return result;
}
function gridModels(models, m) {
  if (!models) return;
  const copy = structuredClone(models);
  for (const o of copy) {
    o.items = o.items.map((path) => path.map((p) => gridPoint(m, p)));
    if (o.records) o.records = o.records.map((r) => gridRecord(r, m));
  }
  return copy;
}
function onSource(t, r, p) {
  const m = t.variant?.inverse;
  return m ? [gridRecord(r, m), gridPoint(m, p)] : [r, p];
}
function gridCursor(t, p) {
  const dims =
    t.variant?.shape ||
    t.stack?.shape ||
    t.streamHeader?.shape ||
    t.cover?.shape ||
    t.nativeDims;
  return p.map((x, i) => clamp(Math.round(x), 0, dims[i] - 1));
}
function variantReview(from, to) {
  const r = from.review;
  if (!r) return;
  const { pose, slab, marks, shots, ...shared } = r;
  const dest = to.review || {};
  const convert = (item) => {
    const m = item.meta;
    const original = m.originalXYZ || gridPoint(from.variant?.inverse, m.xyz);
    const xyz = gridPoint(to.variant?.forward, original);
    const saved = {
      ...m.gridViews,
      [versionId(from)]: {
        cursor: m.cursor,
        pose: m.pose,
        position: m.position,
      },
    };
    const cursor = gridCursor(to, xyz);
    const position =
      m.mode < 3 ? cursor[viewPlanes[m.mode][2]] : m.mode === 4 ? 0 : null;
    return {
      ...item,
      meta: {
        ...m,
        gridViews: saved,
        originalXYZ: original,
        xyz,
        parentXYZ: original,
        cursor,
        position,
        shape: to.variant?.shape || to.nativeDims || to.cover?.shape,
        pose: { ...m.pose, pivot: xyz, offset: 0, pan: [0, 0] },
        ...saved[versionId(to)],
      },
    };
  };
  to.review = {
    ...dest,
    ...shared,
    marks: (marks || []).map(convert),
    shots: (shots || []).map(convert),
  };
}
function shareGrid(from, to) {
  if (from === to) return;
  const root = sourceGrid(from);
  for (const key of [
    "selected",
    "include",
    "tags",
    "name",
    "library",
    "relGrid",
    "mdoc",
    "leveling",
  ])
    to[key] = from[key];
  if (!to.variant?.scale) to.factor = root.factor;
  if (catalogRoots.has(from)) catalogRoots.set(to, catalogRoots.get(from));
  variantReview(from, to);
  const raw = from.state?.model?.objects || from.annotationObjects;
  if (raw) {
    const models = gridModels(
      gridModels(raw, from.variant?.inverse),
      to.variant?.forward,
    );
    const ratio = (from.variant?.scale || 1) / (to.variant?.scale || 1);
    for (const o of models) if (!o.type) o.size *= ratio;
    const model = to.state?.model;
    if (model) {
      const i = model.objects.indexOf(model.obj);
      model.objects = models;
      model.obj = models[i] || models[0] || null;
      if (!model.obj?.items[model.instance]) model.instance = -1;
      model.modSelection = new Set();
      model.modAnchor = null;
    } else to.annotationObjects = models;
  }
  const p = from.stack?.position || from.viewPosition || from.state?.P;
  if (p) {
    const cursor = gridCursor(
      to,
      gridPoint(to.variant?.forward, gridPoint(from.variant?.inverse, p)),
    );
    if (to.stack) to.stack.position = cursor;
    else to.viewPosition = cursor;
  }
}
function gridSnapshot(t) {
  return {
    state: t.state,
    review: t.review,
    annotationObjects: t.annotationObjects,
    annotationLabels: t.annotationLabels,
    viewPosition: t.stack?.position || t.viewPosition,
    viewAngles: t.stack?.angles || t.viewAngles,
  };
}
function gridSave(t) {
  const root = sourceGrid(t);
  if (!versionPaths(t).length) return {};
  if (root !== t) shareGrid(t, root);
  const versions = new Map(root.savedGrids || []);
  for (const [name, x] of family(root))
    if (name) versions.set(name, gridSnapshot(x));
  return {
    ...gridSnapshot(root),
    gridCopies: root.gridCopies,
    derivatives: root.derivatives,
    relGrid: root.relGrid,
    binRecipe: root.binRecipe,
    factor: root.factor,
    displayFactor: t.factor,
    versionKey: versionId(t),
    savedGrids: [...versions],
  };
}
async function resolveGrid(from, name) {
  const root = sourceGrid(from);
  if (!name) return root;
  if (!versionPaths(root).some((f) => gridName(f) === name))
    throw Error("Unregistered version");
  const item = versionPaths(root).find((f) => gridName(f) === name);
  const data = item.ref
    ? await resolveBin(root, item)
    : JSON.parse(
        await postLocal(
          "/level",
          JSON.stringify({ action: "resolve", index: root.index, name }),
        ),
      );
  root.nativeDims = data.originalShape;
  const cache = family(root);
  if (!cache.has(name)) {
    const saved = new Map(root.savedGrids || []).get(name);
    const t = {
      originalGrid: root,
      variant: {
        ...data,
        name,
        title:
          item.title || "Leveled " + (versionPaths(root).indexOf(item) + 1),
      },
      index: data.index,
      label: data.label,
      originalName: name,
      name: root.name,
      leveling: root.leveling,
      ...(saved ? gridSnapshot(saved) : {}),
    };
    if (item.ref) {
      t.previous = root;
      t.factor = item.input * item.factor;
      t.binRecipe = { input: item.input, target: t.factor };
    }
    cache.set(name, t);
  }
  return cache.get(name);
}
async function restoreGrid(t, src) {
  t.gridCopies = src.gridCopies || [];
  t.savedGrids = src.savedGrids || [];
  t.derivatives = src.derivatives || [];
  if (!src.versionKey) return t;
  try {
    const selected = await resolveGrid(t, src.versionKey);
    for (const k of [
      "selected",
      "include",
      "lane",
      "tags",
      "library",
      "relGrid",
      "mdoc",
    ])
      selected[k] = t[k];
    if (!selected.variant?.scale) selected.factor = t.factor;
    if (catalogRoots.has(t)) catalogRoots.set(selected, catalogRoots.get(t));
    return selected;
  } catch (err) {
    t.versionWarning = err.message;
    return t;
  }
}
async function resolveAuxGrid(from, aux) {
  const root = sourceGrid(from);
  const key = "aux:" + aux.name;
  const cache = family(root);
  if (!cache.has(key)) {
    const src = await openAuxiliary(aux);
    const isFile = src instanceof File || typeof src?.arrayBuffer === "function";
    const t = {
      originalGrid: root,
      auxVariant: aux,
      name: root.name,
      originalName: aux.name,
      label: isFile ? aux.name : (src.label || aux.name),
      ...(isFile
        ? { file: src, size: src.size }
        : { index: src.index, stamp: src.stamp, size: src.size, remote: true }),
      calibration: root.calibration ? root.calibration.slice() : null,
      factor: root.factor,
      leveling: root.leveling,
      selected: from.selected,
      include: from.include,
      tags: from.tags,
      library: from.library,
    };
    cache.set(key, t);
  }
  return cache.get(key);
}
function versionPicker(tile, t) {
  const root = sourceGrid(t);
  const files = versionPaths(t);
  const auxs = root.auxiliary || [];
  tile.querySelector(".versionPicker")?.remove();
  if (!files.length && !auxs.length) return;
  const menu = document.createElement("select");
  menu.className = "versionPicker";
  menu.setAttribute("aria-label", "Volume version · " + t.name);
  menu.add(new Option("Original", ""));
  files.forEach((f, i) => {
    const opt = new Option("Leveled " + (i + 1), gridName(f));
    opt.title = f.path || gridName(f);
    menu.add(opt);
  });
  const kindCounts = {};
  auxs.forEach((a, i) => {
    const k = a.kind || "Mask";
    kindCounts[k] = (kindCounts[k] || 0) + 1;
    const label = kindCounts[k] > 1 ? k + " " + kindCounts[k] : k;
    const opt = new Option(label, "aux:" + i);
    opt.title = a.name;
    menu.add(opt);
  });
  const activeAuxIdx = t.auxVariant
    ? auxs.findIndex(
        (a) =>
          a === t.auxVariant ||
          (a.kind === t.auxVariant.kind &&
            ((a.ref && a.ref === t.auxVariant.ref) || a.name === t.auxVariant.name)),
      )
    : -1;
  menu.value = activeAuxIdx >= 0 ? "aux:" + activeAuxIdx : versionId(t);
  menu.title =
    t.versionWarning ||
    menu.selectedOptions[0]?.title ||
    "Switch volume version";
  for (const event of ["click", "dblclick", "pointerdown", "keydown"])
    menu.addEventListener(event, (e) => e.stopPropagation());
  menu.onchange = async () => {
    const i = tomos.indexOf(t);
    if (i < 0) return;
    menu.disabled = true;
    const prevVal = activeAuxIdx >= 0 ? "aux:" + activeAuxIdx : versionId(t);
    const task = (async () => {
      try {
        if (
          !projectAllowed() ||
          projectBusy ||
          applyingStart ||
          opening ||
          annDraft
        )
          throw Error("Finish the current edit first");
        if (warming) await warmTask;
        if (tomos[i] !== t || !gallery.open || browsing >= 0) return;
        gridXY.inert = true;
        $("#galleryTop").inert = true;
        $("#galleryTotal").textContent = "Opening version…";
        let next;
        if (menu.value.startsWith("aux:")) {
          const auxIdx = Number(menu.value.slice(4));
          const aux = auxs[auxIdx];
          if (!aux) throw Error("Linked volume not found");
          next = await resolveAuxGrid(t, aux);
        } else {
          next = await resolveGrid(t, menu.value);
        }
        if (!next.cover || !next.stack)
          await prepareMiddle(
            next,
            document.createElement("div"),
            new AbortController().signal,
          );
        if (t === currentTomo) rememberTomo();
        if (t.variant) await makeGridCopies(t);
        shareGrid(t, next);
        next.selected = t.selected;
        next.include = t.include;
        next.lane = t.lane;
        if (tomos[i] !== t || !gallery.open) return;
        tomos[i] = next;
        if (t === currentTomo && !(await switchTomo(next, true))) {
          tomos[i] = t;
          listTomos();
          throw Error(tomoNote.textContent);
        }
        if (startSelection.delete(t)) startSelection.add(next);
        if (galleryAnchor === t) galleryAnchor = next;
        if (changes.has(t)) {
          changes.set(next, changes.get(t));
          changes.delete(t);
        }
        listTomos();
        scheduleOriginal();
        showGallery();
        touchProject();
      } catch (err) {
        menu.value = prevVal;
        $("#galleryTotal").textContent = err.message;
        menu.title = err.message;
      } finally {
        menu.disabled = false;
        gridXY.inert = false;
        $("#galleryTop").inert = false;
        tile.pendingVersion = null;
      }
    })();
    tile.pendingVersion = task;
    await task;
  };
  tile.append(menu);
}

async function removeStartRows() {
  if (
    !startSelection.size ||
    !projectAllowed() ||
    projectBusy ||
    applyingStart ||
    importPending ||
    mdocBusy ||
    opening
  )
    return;
  const gone = tomos.filter((t) => startSelection.has(t));
  if (!gone.length) return;
  const snapshot = tomos.slice(),
    drafts = new Map(changes);
  applyingStart = true;
  try {
    if (warming) {
      warmAbort.abort();
      await warmTask;
    }
    if (gone.includes(currentTomo)) {
      if (dirtyModel) {
        await flushModel();
        if (dirtyModel) throw Error("Save the current model first");
      }
      rememberTomo();
      if (modOn) modelMode(false);
      if (oblique.on) slicerMode(false);
      if (measuring) measureMode(false);
      resetAutosave();
      releaseRenderers();
      currentTomo = null;
      volume = null;
      modSource = undefined;
      document.documentElement.classList.remove("hasTomo");
      $("#controls").hidden = true;
    }
    for (const t of gone) {
      tomos.splice(tomos.indexOf(t), 1);
      changes.delete(t);
      startSelection.delete(t);
      for (const x of family(t).values()) discardOriginal(x);
    }
    applyingStart = false;
    binEdited = false;
    startAnchor = null;
    galleryAnchor = null;
    gridXY.replaceChildren();
    listTomos();
    if (tomos.length) showGallery();
    openStart();
    touchProject();
    qualityControls();
    const undoFn = async () => {
      if (warming) {
        warmAbort.abort();
        await warmTask;
      }
      for (const t of gone) {
        if (!tomos.includes(t)) {
          tomos.splice(Math.min(snapshot.indexOf(t), tomos.length), 0, t);
        }
        startSelection.add(t);
        if (drafts.has(t)) changes.set(t, drafts.get(t));
      }
      listTomos();
      showGallery();
      openStart();
      scheduleOriginal();
      touchProject();
      startMessage.textContent = "Restored " + gone.length + " tomogram" + (gone.length > 1 ? "s" : "");
    };
    startMessage.textContent = gone.length + " removed from list · Ctrl+Z to undo · Files kept";
    window._startDelUndo = window._startDelUndo || [];
    window._startDelUndo.push(undoFn);
    if (window._startDelUndo.length > 20) window._startDelUndo.shift();
  } catch (err) {
    startMessage.textContent = err.message;
  } finally {
    applyingStart = false;
  }
}

// Derived annotations retain the exact generating grid. Only the display copies
// below use bounded boxes or nearest-neighbour labels on the source lattice.
function mappedBounds(box, m, dims) {
  const corners = Array.from({ length: 8 }, (_, bits) =>
    gridPoint(
      m,
      dims.map((n, i) => box[(bits >> i) & 1][i] - 0.5),
    ).map((x) => x + 0.5),
  );
  const result = [0, 1].map((end) =>
    dims.map((n, i) => {
      const values = corners.map((p) => p[i]);
      return clamp(
        end
          ? Math.ceil(Math.max(...values) - 1e-8)
          : Math.floor(Math.min(...values) + 1e-8),
        0,
        n,
      );
    }),
  );
  return result[0].some((x, i) => x >= result[1][i]) ? null : result;
}
async function projectLabel(layer, g) {
  const strokes = layer.strokes;
  if (!strokes?.length) return [];
  const lo = g.shape.slice(),
    hi = [0, 0, 0];
  for (const s of strokes)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], s.lo[k]);
      hi[k] = Math.max(hi[k], s.hi[k]);
    }
  const target = mappedBounds([lo, hi], g.inverse, g.originalShape);
  if (!target) return [];
  const [l, h] = target,
    w = h[0] - l[0],
    rows = h[1] - l[1],
    planes = [];
  const [a, b, c] = g.forward;
  let tick = performance.now();
  // Tile the source read to avoid a second full-volume byte mask.
  for (let z = l[2]; z < h[2]; z++) {
    const mask = new Uint8Array(w * rows);
    for (let top = l[1]; top < h[1]; top += 64)
      for (let left = l[0]; left < h[0]; left += 128) {
        const right = Math.min(left + 128, h[0]),
          bottom = Math.min(top + 64, h[1]);
        const region = mappedBounds(
          [
            [left, top, z],
            [right, bottom, z + 1],
          ],
          g.forward,
          g.shape,
        );
        if (!region) continue;
        const [start, end] = region;
        if (start.some((x, i) => x >= hi[i] || end[i] <= lo[i])) continue;
        const size = end.map((n, i) => n - start[i]);
        const data = selectionGrid(start, end, size, layer);
        for (let y = top; y < bottom; y++)
          for (let x = left; x < right; x++) {
            const i =
              Math.round(a[0] * x + a[1] * y + a[2] * z + a[3]) - start[0];
            const j =
              Math.round(b[0] * x + b[1] * y + b[2] * z + b[3]) - start[1];
            const k =
              Math.round(c[0] * x + c[1] * y + c[2] * z + c[3]) - start[2];
            if (
              i >= 0 &&
              i < size[0] &&
              j >= 0 &&
              j < size[1] &&
              k >= 0 &&
              k < size[2]
            )
              mask[(y - l[1]) * w + x - l[0]] =
                data[(k * size[1] + j) * size[0] + i];
          }
        if (performance.now() - tick > 40) {
          await new Promise((resolve) => setTimeout(resolve, 0));
          tick = performance.now();
        }
      }
    const stroke = planeStroke(
      mask,
      [0, 1, 2],
      z,
      target,
      "Mapped from " + g.title,
    );
    if (stroke) planes.push(stroke);
  }
  return planes;
}
async function makeGridCopies(t) {
  const s = t.state,
    g = t.variant;
  if (!s || !g) return;
  const key = versionId(t),
    mapped = { items: [], measures: [], layers: [] };
  for (const item of s.items || []) {
    const bounds = mappedBounds(item.bounds, g.inverse, g.originalShape);
    if (bounds)
      mapped.items.push({
        ...item,
        bounds,
        gridOrigin: key,
        folder: "Common",
        label: g.title + " · " + (item.label || "ROI"),
        history: [],
        checked: false,
      });
  }
  for (const m of s.measures || []) {
    const convert = (p) => {
      const q = m.space ? p.slice() : [0, 0, 0];
      if (!m.space) {
        const [i, j, k] = m.v.a;
        q[i] = p[0];
        q[j] = p[1];
        q[k] = m.depth + 0.5;
      }
      return gridPoint(
        g.inverse,
        q.map((x) => x - 0.5),
      ).map((x) => x + 0.5);
    };
    const start = convert(m.start),
      end = convert(m.end);
    if (
      [start, end].some((p) =>
        p.some((x, i) => x < 0 || x > g.originalShape[i]),
      )
    )
      continue;
    mapped.measures.push({
      ...m,
      gridOrigin: key,
      start,
      end,
      v: views[2],
      space: true,
      sliceFrame: null,
      location: gridCursor(t.originalGrid, gridPoint(g.inverse, m.location)),
      folder: "Common",
      box: false,
      region: null,
      bounds: null,
      checked: false,
      label: g.title + " · " + (m.box ? "Box diagonal" : m.label || "Distance"),
    });
  }
  for (const layer of s.layers || []) {
    const strokes = await projectLabel(layer, g);
    if (strokes.length)
      mapped.layers.push({
        ...layer,
        uid: Runtime.annotationId(),
        group: "Common",
        gridOrigin: key,
        name: (g.title + " · " + layer.name).slice(0, 48),
        strokes,
      });
  }
  const root = sourceGrid(t);
  root.gridCopies = (root.gridCopies || [])
    .filter((x) => x.key !== key)
    .concat({ key, mapped });
}
function applyGridCopies(t) {
  if (!t.gridCopies?.length) return;
  for (const { key, mapped } of t.gridCopies) {
    for (const [list, added] of [
      [items, mapped.items],
      [measures, mapped.measures],
      [layers, mapped.layers],
    ]) {
      for (let i = list.length - 1; i >= 0; i--)
        if (list[i].gridOrigin === key) list.splice(i, 1);
      for (const row of added) list.push(row);
    }
  }
  if (!layers.includes(activeLayer)) activeLayer = layers[0] || null;
  if (currentImage && !currentImage.locked) {
    currentImage.state.marks = layers;
    currentImage.state.selection = activeLayer;
  }
  t.gridCopies = [];
  listSignature = "";
  paintRevision++;
  paintList();
  listItems();
}

const deskTasks = [],
  desk = document.createElement("section");
let lastStream = null;
function deskButton(label, fn, id) {
  const b = document.createElement("button");
  b.textContent = label;
  b.onclick = fn;
  if (id) b.id = id;
  return b;
}
function deskTask(name) {
  const j = {
    name,
    state: "Queued",
    finish(state = "Complete", error = false) {
      Object.assign(j, { state, error, done: true });
      const completed = deskTasks.filter((x) => x.done);
      if (completed.length > 24)
        deskTasks.splice(deskTasks.indexOf(completed[0]), 1);
    },
  };
  deskTasks.unshift(j);
  return j;
}
async function monitorRun(name, fn) {
  const task = deskTask(name);
  task.state = "Running";
  try {
    const result = await fn();
    task.finish();
    return result;
  } catch (e) {
    task.finish(e.message, true);
    throw e;
  }
}
desk.id = "taskDesk";
desk.innerHTML =
  '<span></span><div><button id="taskToggle" aria-expanded="false"></button><section id="jobPopover"><div class="line"><strong>Background tasks</strong><button id="pauseJobs">Pause queue</button><button id="clearJobs">Clear finished</button></div><small></small><div id="taskRows"></div></section></div>';
document.body.append(desk);
$("#pauseJobs").onclick = (e) => {
  queuePaused = !queuePaused;
  e.target.textContent = queuePaused ? "Resume queue" : "Pause queue";
  if (!queuePaused) pumpOriginals();
  paintDesk();
};
$("#taskToggle").onclick = () => {
  $("#taskToggle").setAttribute(
    "aria-expanded",
    desk.classList.toggle("pinned"),
  );
  paintDesk();
};
$("#clearJobs").onclick = () => {
  for (let i = deskTasks.length - 1; i >= 0; i--)
    if (deskTasks[i].done) deskTasks.splice(i, 1);
  paintDesk();
};
let deskOnline = true;
async function deskHeartbeat() {
  if (!local || !tomos.length || document.hidden) return;
  try {
    const r = await fetch("/status/ping", {
      method: "POST",
      headers: { "X-TomoSpace": local.key, "X-Directory": directoryKey },
      signal: AbortSignal.timeout(5000),
    });
    deskOnline = r.ok;
    if (r.ok && offline) {
      offline = false;
      setDestination();
    }
  } catch {
    deskOnline = false;
  }
}
setInterval(deskHeartbeat, 15000);
const gigabytes = (n) => (n / 2 ** 30).toFixed(2) + " GiB";
const deskSourceRows = new WeakMap();
function deskSourceRow(t) {
  if (!deskSourceRows.has(t)) deskSourceRows.set(t, {});
  return deskSourceRows.get(t);
}
function paintDesk() {
  const parent =
    document.querySelector(
      "dialog:modal:is(#lamella,#fastNav,#compare81,#particles81)",
    ) ||
    (libraryDialog.open
      ? libraryDialog
      : gallery.open
        ? gallery
        : document.body);
  if (desk.parentNode !== parent) parent.append(desk);
  desk.hidden = !tomos.length && !importPending && !deskTasks.length;
  const tasks = [...originals.values()];
  const visibleJobs = tomos.filter((t) => !originalJob(t));
  const loaded =
    tasks.filter((j) => j.volume).length +
    visibleJobs.filter((t) => t.stack?.full || (t === currentTomo && volume))
      .length;
  const stream = $("#fastNav[open]")?.session?.();
  const t = stream
    ? tomos[stream.index]
    : gallery.open
      ? tomos[browsing]
      : currentTomo;
  const active =
    tasks.filter((j) => !j.done).length +
    deskTasks.filter((j) => !j.done).length +
    importPending;
  desk.firstChild.textContent = [
    local ? (deskOnline ? "● Connected" : "● Disconnected") : "Local",
    appState.project.name || "Session",
    t && t.name + " · " + gridTitle(t),
    t &&
      (browsing >= 0 && t.stack
        ? "Z " + t.stack.position[2]
        : t === currentTomo
          ? "XYZ " + P.map(Math.round).join(", ")
          : ""),
    t && binInfo(t) ? "Bin " + binInfo(t) + "×" : "",
    projectBusy
      ? "Project busy…"
      : appState.project.dirty
        ? "Unsaved"
        : appState.project.name
          ? "Saved"
          : "",
  ]
    .filter(Boolean)
    .join("   /   ");
  const n =
    tasks.filter((j) => j.error).length +
    deskTasks.filter((j) => j.error).length;
  {
    const _tb = $("#taskToggle");
    const _txt =
      (queuePaused ? "Paused · " : "") +
      loaded +
      "/" +
      (tasks.length + visibleJobs.length) +
      " ready · " +
      active +
      " tasks" +
      (runningOriginal ? " · " + runningOriginal.percent + "%" : "") +
      (n ? " · " + n + " failed" : "");
    const _arrow = desk.classList.contains("pinned") ? "◆" : "▴";
    let _s = _tb.querySelector("#taskSummary"), _a = _tb.querySelector("#taskArrow");
    if (!_s || !_a) {
      _tb.replaceChildren();
      _s = document.createElement("span"); _s.id = "taskSummary";
      _a = document.createElement("span"); _a.id = "taskArrow"; _a.title = "Hover to view background tasks";
      _tb.append(_s, _a);
    }
    _s.textContent = _txt;
    _a.textContent = _arrow;
  }
  if (gallery.open && !gridXY.hidden)
    for (const tile of gridXY.children) {
      const x = tile.entry;
      if (!x?.stack) continue;
      const tag = tile.querySelector(".progress");
      const state =
        x.stack.full || (x === currentTomo && volume) || originalJob(x)?.volume
          ? "✓ Ready"
          : originalStatus(x) || "Preview";
      if (tag && tag.textContent !== state) tag.textContent = state;
    }
  if (!desk.matches(".pinned,:hover")) return;
  const total = (k) =>
    tasks.reduce(
      (s, j) => s + (k === "file" ? j.file?.size || 0 : j.volume ? j.bytes : 0),
      0,
    );
  $("#jobPopover small").textContent =
    "Decoded " +
    gigabytes(total("volume")) +
    " / " +
    $("#originalBudget").value +
    " GiB · Files " +
    gigabytes(total("file")) +
    " · Pause affects pending preloads";
  const rows = $("#taskRows"),
    live = new Set();
  function line(key, name, state, action, label) {
    let el = key.deskRow;
    if (!el) {
      el = key.deskRow = document.createElement("div");
      el.innerHTML = "<span></span><b></b><button></button>";
    }
    live.add(el);
    if (!el.isConnected) rows.append(el);
    const [a, b, c] = el.children;
    a.textContent = a.title = name;
    b.textContent = b.title = state;
    b.classList.toggle("bad", !!key.error);
    c.hidden = !action;
    c.onclick = action;
    c.textContent = label || "";
  }
  for (const t of visibleJobs) {
    const state =
      t.stack?.full || (t === currentTomo && volume)
        ? "Ready"
        : t.stack
          ? "Preview"
          : t.cover
            ? "Decoding"
            : warming
              ? "Checking header"
              : "Unavailable";
    line(deskSourceRow(t), "Input · " + t.name, state);
  }
  if (importPending) line(desk, "Import batches", String(importPending));
  for (const j of deskTasks) line(j, j.name, j.state);
  for (const j of [
    runningOriginal,
    ...pendingOriginals,
    ...tasks.filter((j) => j.done),
  ].filter(Boolean)) {
    const x = j.t,
      rate =
        j === runningOriginal && x.streamHeader
          ? Math.round(
              (x.streamHeader.size * j.percent) /
                100 /
                1048576 /
                Math.max(0.1, (performance.now() - j.started) / 1000),
            )
          : 0;
    line(
      j,
      "Preload · " + x.name + " · " + gridTitle(x),
      j.error || originalStatus(x) + (rate ? " · " + rate + " MiB/s" : ""),
      j.error || pendingOriginals.includes(j)
        ? () => {
            heldVolumes.delete(x);
            startOriginal(x, false, true);
            paintDesk();
          }
        : null,
      j.error ? "Retry" : "Next",
    );
  }
  for (const row of [...rows.children]) if (!live.has(row)) row.remove();
  $("#taskRows").toggleAttribute("data-empty", !live.size);
}
setInterval(paintDesk, 400);
desk.onmouseenter = paintDesk;
const returnNav = deskButton(
  "↩ Navigate",
  () => {
    if (browsing >= 0) {
      if (tomos[browsing] === currentTomo) {
        rvFlush();
        closeGallery();
      } else navigateXY(browsing);
    } else if (currentTomo) {
      closeGallery();
    } else {
      navigateXY(
        tomos.findIndex((t) => t.stack && t.selected) >= 0
          ? tomos.findIndex((t) => t.stack && t.selected)
          : tomos.findIndex((t) => t.stack),
      );
    }
  },
  "returnNavigate",
);
returnNav.title = "Open full Navigate workspace";
$("#galleryAdd").before(returnNav);
let rapidIndex = -1;
const rapidMode = deskButton(
  "Rapid QC",
  () => {
    rapidMode.classList.toggle("on");
    rapidIndex = -1;
    rapidHighlight();
    syncReviewLock();
    $("#rvStatus").textContent = rapidMode.classList.contains("on")
      ? "1 / 2 prev / next · Tab 5 fields → Done · Z X C rate · Space snapshot · B mark · Ctrl+Z undo"
      : "";
  },
  "rapidQC",
);
$("#qcBody").before(rapidMode);
const rapidPrefs = document.createElement("details");
rapidPrefs.id = "rapidPrefs";
rapidPrefs.innerHTML =
  '<summary>Rapid options</summary><label><input type="checkbox" id="skipRated"> Skip completed</label><label><input type="checkbox" id="requireRatings"> Require all five fields</label><label><input type="checkbox" id="autoNext" checked> Advance on Done</label>';
rapidMode.after(rapidPrefs);
rapidPrefs.onchange = () => syncReviewLock();
function rapidNext(delta) {
  const sequence = chosenViews();
  for (
    let i = sequence.indexOf(browsing) + delta;
    i >= 0 && i < sequence.length;
    i += delta
  ) {
    const idx = sequence[i];
    if (!$("#skipRated").checked || !tomos[idx].review?.done) {
      showXY(idx);
      return;
    }
  }
  $("#rvStatus").textContent = "No more matching volumes";
}
function rapidRows() {
  const rows = Array.from($("#qcFields").children);
  const gradeRow = $("#qcGradeRow");
  if (gradeRow) rows.push(gradeRow);
  return rows;
}
function rapidHighlight() {
  rapidRows().forEach((el, i) =>
    el.classList.toggle(
      "rapidActive",
      rapidMode.classList.contains("on") && i === rapidIndex,
    ),
  );
}
function rapidKey(e) {
  if (
    !rapidMode.classList.contains("on") ||
    browsing < 0 ||
    !$("#summaryWorkspace").hidden ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    e.target.closest(
      "textarea,input:not([type=range]),select,[contenteditable]",
    )
  )
    return false;
  if (
    ![
      "Tab",
      "KeyZ",
      "KeyX",
      "KeyC",
      "Space",
      "KeyB",
      "Digit1",
      "Digit2",
    ].includes(e.code)
  )
    return false;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (e.repeat || rvBusy) return true;
  const rows = rapidRows(),
    total = rows.length;
  if (e.code === "Tab") {
    $("#qcBox").open = true;
    setReviewDock(true);
    if (!e.shiftKey && rapidIndex === total - 1 && reviewNow().grade) {
      if (!$("#rvDone").disabled) {
        $("#rvDone").click();
        return true;
      }
      $("#rvStatus").textContent = "Complete all required fields before Done";
    }
    rapidIndex =
      rapidIndex < 0
        ? e.shiftKey
          ? total - 1
          : 0
        : (rapidIndex + (e.shiftKey ? total - 1 : 1)) % total;
    rapidHighlight();
    rows[rapidIndex]?.scrollIntoView({ block: "nearest" });
  } else if (e.code === "Space") $("#rvShot").click();
  else if (e.code === "KeyB") $("#rvBookmark").click();
  else if (e.code.startsWith("Digit")) rapidNext(e.code === "Digit1" ? -1 : 1);
  else if (lockedReview())
    $("#rvStatus").textContent = "Review locked · Double-click Quality to edit";
  else {
    if (rapidIndex < 0) rapidIndex = 0;
    rapidHighlight();
    const idx = ["KeyZ", "KeyX", "KeyC"].indexOf(e.code);
    if (rapidIndex < qcChoices.length) {
      const [key, , options] = qcChoices[rapidIndex];
      if (reviewNow()[key] !== options[idx])
        rows[rapidIndex].querySelectorAll("button")[idx].click();
    } else {
      const grades = ["Bad", "Medium", "Good"];
      if (reviewNow().grade !== grades[idx])
        $("#gradeBar").querySelectorAll("[data-grade]")[idx].click();
    }
  }
  return true;
}
const marksBox = document.createElement("details");
marksBox.id = "navBookmarks";
marksBox.open = true;
marksBox.innerHTML = '<summary>BOOKMARKS <small id="bookmarkTotal">0</small></summary><button type="button" id="navBookmarkAdd" title="Add bookmark (B)">+ Bookmark</button><div id="navMarksList"></div>';
$("#layerGroup").after(marksBox);
function navMark(t, p) {
  const r = reviewOf(t),
    xyz = p.slice(),
    shape = (t.stack?.shape || D).slice(),
    pose = {
      angles: [0, 0, 0],
      pivot: xyz.slice(),
      offset: 0,
      pan: [0, 0],
      zoom: 1,
    };
  r.marks.push({
    name: "Mark " + (r.marks.length + 1),
    meta: {
      xyz,
      cursor: xyz.slice(),
      parentXYZ: xyz.slice(),
      position: xyz[2],
      mode: 0,
      plane: "XY",
      shape,
      zoom: 1,
      pose,
      projection: t.stack?.angles?.slice() || [-20, 24, 0],
      angles: [0, 0, 0],
      tomo: t.name,
      spacing: startSpacing(t)?.slice(),
      created: new Date().toISOString(),
    },
  });
  touchProject();
  if (t === tomos[browsing]) rvList();
}
function showNavMarks() {
  const t = currentTomo,
    r = t ? reviewOf(t) : null,
    marks = r?.marks || [],
    shots = r?.shots || [],
    root = marksBox.querySelector("#navMarksList");
  const totalEl = marksBox.querySelector("#bookmarkTotal");
  if (totalEl) totalEl.textContent = String(marks.length + shots.length);
  const addBtn = marksBox.querySelector("#navBookmarkAdd");
  if (addBtn) {
    addBtn.disabled = !t;
    addBtn.onclick = () => {
      if (!t) return;
      navMark(t, P);
      showNavMarks();
    };
  }
  if (!root) return;
  root.replaceChildren();
  for (const item of [...marks, ...shots]) {
    const row = document.createElement("div");
    row.className = "line";
    const jump = document.createElement("button");
    jump.type = "button";
    const zVal = item.meta?.xyz ? Math.round(item.meta.xyz[2]) : 0;
    jump.textContent = (item.png ? "▣ " : "◆ ") + zVal;
    jump.title = item.meta?.xyz
      ? "Jump to XYZ " + item.meta.xyz.map(Math.round).join(", ")
      : "Jump to bookmark";
    jump.onclick = () => {
      if (!t || !item.meta?.xyz) return;
      P = gridCursor(t, item.meta.xyz);
      promote(0);
      render();
    };
    const name = document.createElement("input");
    name.value = item.name || "";
    name.maxLength = 80;
    name.setAttribute("aria-label", "Bookmark label");
    name.oninput = () => {
      item.name = name.value;
      touchProject();
      if (t === tomos[browsing] && typeof rvList === "function") rvList();
    };
    name.onkeydown = (e) => {
      e.stopPropagation();
      if (e.key === "Enter") name.blur();
    };
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "×";
    remove.title = "Remove bookmark";
    remove.onclick = () => {
      const list = item.png ? r.shots : r.marks;
      const idx = list.indexOf(item);
      if (idx >= 0) list.splice(idx, 1);
      touchProject();
      showNavMarks();
      if (t === tomos[browsing] && typeof rvList === "function") rvList();
      const undo = document.createElement("button");
      undo.type = "button";
      undo.className = "navMarkUndo";
      undo.textContent = "Undo removal";
      undo.onclick = () => {
        list.splice(idx, 0, item);
        touchProject();
        showNavMarks();
        if (t === tomos[browsing] && typeof rvList === "function") rvList();
      };
      root.prepend(undo);
    };
    row.append(jump, name, remove);
    root.append(row);
  }
}
showNavMarks();
marksBox.ontoggle = showNavMarks;

// Score and mask files are references, never additional project volumes.
function deskDialog(id, title, body) {
  const dlg = document.createElement("dialog");
  dlg.id = id;
  dlg.className = "deskDialog";
  dlg.innerHTML =
    '<div class="deskTitle"><strong></strong><div></div></div>' + body;
  dlg.querySelector("strong").textContent = title;
  dlg.firstChild.append(deskButton("Close", () => dlg.close()));
  dlg.addEventListener("keydown", (e) => e.stopPropagation());
  document.body.append(dlg);
  return dlg;
}
function deskSelect(labels, value) {
  const s = document.createElement("select");
  labels.forEach((x, i) => s.add(new Option(x, String(i))));
  s.selectedIndex = value;
  return s;
}
function matchAuxiliary(file, rows) {
  const parts = (s) =>
    s
      .toLowerCase()
      .replace(/bin(?:ning)?[_-]?\d+/g, "")
      .replace(/\.(mrc|map|rec|st)$/, "")
      .match(/[a-z]+|\d+/g)
      ?.filter(
        (x) =>
          ![
            "scores",
            "score",
            "mask",
            "masks",
            "template",
            "matching",
            "tm",
            "rec",
            "recon",
            "original",
            "denoised",
            "filtered",
          ].includes(x),
      )
      .map((x) => (/^\d+$/.test(x) ? String(+x) : x)) || [];
  const score = (s, name) => {
    const a = parts(s),
      b = parts(name);
    if (!a.length || !b.length) return 0;
    const common = a.filter((x) => b.includes(x));
    const nums = a.filter((x) => /^\d+$/.test(x));
    if (
      nums.length &&
      b.some((x) => /^\d+$/.test(x)) &&
      !nums.some((x) => b.includes(x))
    )
      return 0;
    if (a.join("/") === b.join("/")) return 100;
    const short = a.length < b.length ? a : b,
      long = a.length < b.length ? b : a;
    if (
      ("/" + long.join("/") + "/").includes("/" + short.join("/") + "/") &&
      (short.join("").length >= 3 || nums.length)
    )
      return 89;
    if (!common.some((x) => /^\d+$/.test(x) || x.length >= 4)) return 0;
    return (80 * common.length) / Math.max(a.length, b.length);
  };
  const path = file.label?.split(/[\\/]/).slice(-2).join("_") || file.name;
  const rank = rows
    .map((t, i) => ({
      i,
      s: Math.max(
        ...[t.originalName, t.name]
          .filter(Boolean)
          .flatMap((n) => [score(file.name, n), score(path, n) - 5]),
      ),
    }))
    .sort((a, b) => b.s - a.s);
  return rank[0]?.s >= 55 && rank[0].s - (rank[1]?.s || 0) >= 8
    ? rank[0].i
    : -1;
}
const auxDialog = deskDialog(
  "aux81",
  "Link Mask / Score",
  '<p>Check each match. Unassigned files are skipped. Only references are saved.</p><div id="auxRows"></div><div class="line"><output></output></div>',
);
const auxSessions = new WeakMap();
function auxLink(files) {
  if (!files.length) return;
  const rows = tomos.map(sourceGrid),
    box = $("#auxRows"),
    note = auxDialog.querySelector("output");
  box.replaceChildren();
  note.textContent = "";
  const draft = files.map((file) => {
    const line = document.createElement("div"),
      title = document.createElement("span");
    title.title = file.label || file.name;
    title.textContent = file.name;
    const kind = deskSelect(["Score", "Mask"], /mask/i.test(file.name) ? 1 : 0),
      parent = deskSelect(
        [
          "Skip / choose original",
          ...rows.map((t, i) => i + 1 + " · " + t.name),
        ],
        matchAuxiliary(file, rows) + 1,
      );
    line.append(title, kind, parent);
    box.append(line);
    return { file, kind, parent };
  });
  const save = deskButton("Link matched files", async () => {
    const task = deskTask("Link Mask / Score");
    const dest = directoryKey;
    task.state = "Verifying";
    save.disabled = true;
    try {
      const pending = [];
      for (const { file, kind, parent } of draft) {
        const t = rows[parent.selectedIndex - 1];
        if (!t) continue;
        if (!listedGrid(t)) throw Error("Project changed");
        note.textContent = task.state = "Checking " + file.name;
        const h = await compareHeader(file),
          root = await compareHeader(t);
        if (
          kind.selectedIndex === 1 &&
          libraryDesktop &&
          file.index != null &&
          root.spacing?.every((v) => Number.isFinite(v) && v > 0) &&
          h.spacing?.some((v, i) => !(v > 0) || Math.abs(v - root.spacing[i]) > 1e-4)
        ) {
          note.textContent = task.state = "Syncing Mask pixel size · " + file.name;
          const synced = await catalogCall("sync_mask_spacing", { index: file.index, spacing: root.spacing });
          if (synced?.spacing) h.spacing = synced.spacing;
          if (synced?.stamp) file.stamp = synced.stamp;
          delete file.digest;
          delete file.digestStamp;
          delete file.contentHash;
        }
        const ref = await projectVolumeRef(file);
        let hash = "";
        try {
          hash = await fingerprint(file);
        } catch {
          hash = (file.stamp || file.label || file.name || "").slice(0, 64);
        }
        const entry = {
          kind: kind.selectedIndex ? "Mask" : "Score",
          name: file.name,
          hash,
          contentHash: file.contentHash || "",
          ref,
          shape: h.shape,
          relative:
            h.origin?.some((x, i) => Math.abs(x - root.origin?.[i]) > 1e-4) ||
            h.shape.some((n, i) => n !== root.shape[i]) ||
            h.spacing.some(
              (v, i) => !(v > 0) || Math.abs(v - root.spacing[i]) > 0.001,
            ),
        };
        pending.push({ entry, file, t });
      }
      if (!pending.length) throw Error("Choose at least one original");
      if (
        !auxDialog.open ||
        directoryKey !== dest ||
        pending.some(({ t }) => !listedGrid(t))
      )
        throw Error("Map linking cancelled");
      task.finish("Linked " + pending.length);
      for (const { entry, file, t } of pending) {
        const root = sourceGrid(t);
        root.auxiliary = (root.auxiliary || []).filter(
          (q) =>
            q.kind !== entry.kind ||
            (q.hash !== entry.hash &&
              (!entry.ref || q.ref !== entry.ref) &&
              q.name !== entry.name),
        );
        root.auxiliary.push(entry);
        if (t.auxVariant && t.auxVariant.kind === entry.kind && t.auxVariant.name === entry.name) {
          t.auxVariant = entry;
        }
        auxSessions.set(entry, file);
      }
      touchProject();
      auxDialog.close();
      $("#batchNote").textContent =
        pending.length +
        " linked · Compare" +
        (pending.some((x) => !x.entry.ref) ? " · session only" : "");
      if (gridXY) for (const tile of gridXY.children) if (tile.entry) versionPicker(tile, tile.entry);
      if (compareDialog.open) openCompare();
    } catch (e) {
      task.finish(e.message, true);
      note.textContent = e.message;
    } finally {
      save.disabled = false;
    }
  });
  auxDialog.lastChild.replaceChildren(note, save);
  auxDialog.showModal();
}
async function pickAux() {
  if (!tomos.length) {
    $("#batchNote").textContent = "Add originals first";
    return;
  }
  if (
    local?.desktop === false &&
    window !== window.top &&
    window.parent.pickForStart
  )
    return window.parent.pickForStart(directoryKey, null, auxLink);
  if (local) {
    try {
      return auxLink(JSON.parse(await postLocal("/pick/volumes", "")));
    } catch (e) {
      $("#batchNote").textContent = e.message;
      return;
    }
  }
  const f = document.createElement("input");
  f.type = "file";
  f.multiple = true;
  f.accept = ".mrc,.map,.rec,.st";
  f.onchange = () =>
    auxLink([...f.files].map((file) => ({ name: file.name, file })));
  f.click();
}
$("#startNone").after(deskButton("+ Score / Mask", pickAux, "auxImport"));
$("#galleryNone").after(deskButton("+ Score / Mask", pickAux, "galleryAux"));
async function compareHeader(t) {
  if (t.streamHeader) return t.streamHeader;
  const h = await inspectInput(t);
  if (h) return h;
  const f = await middleFile(t),
    buf = await f.slice(0, 1024).arrayBuffer();
  const view = new DataView(buf),
    info = Science.parseHeader(view, f.size);
  return {
    ...info,
    origin: Science.origin(view, info.le, info.order, info.spacing),
  };
}
async function openAuxiliary(a) {
  if (auxSessions.has(a)) return auxSessions.get(a);
  if (!a.ref || !/^[0-9a-f]{64}$/.test(a.ref))
    throw Error("Relink this map in Start");
  const t = JSON.parse(await postLocal("/project/resolve", a.ref));
  if (!t) throw Error("Map missing · relink in Start");
  const freshHash = await fingerprint(t);
  const sameContent = a.contentHash && t.contentHash && a.contentHash === t.contentHash;
  const sameFile = t.name === a.name || (t.label && (t.label === a.name || t.label.endsWith("/" + a.name)));
  if (freshHash !== a.hash) {
    if (sameContent || sameFile) {
      a.hash = freshHash;
      if (t.contentHash) a.contentHash = t.contentHash;
      touchProject();
    } else {
      throw Error("Map changed or missing · relink in Start");
    }
  }
  auxSessions.set(a, t);
  return t;
}
function grayCanvas(canvas, w, h, read) {
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext("2d"),
    im = ctx.createImageData(w, h);
  for (let y = 0, p = 0; y < h; y++)
    for (let x = 0; x < w; x++, p += 4) {
      const v = read(x, h - 1 - y);
      im.data[p] = im.data[p + 1] = im.data[p + 2] = v;
      im.data[p + 3] = 255;
    }
  ctx.putImageData(im, 0, 0);
}
async function deskPlane(c, t, mode, pos, signal, limit = 1024) {
  const [i, j, k] = viewPlanes[mode],
    v = localDensity(t);
  if (!v && local?.streaming && t.index != null) {
    const plane = await getPlane(
      t,
      mode,
      pos,
      signal,
      limit <= 512 ? "quick" : "display",
    );
    grayCanvas(c, plane.w, plane.h, (x, y) => plane.data[y * plane.w + x]);
    return;
  }
  const stack = t.stack;
  if (!v && !stack?.data) {
    const tmp = await readMRC(await entryFile(t, signal));
    signal.throwIfAborted();
    return deskPlane(c, { stack: { full: tmp } }, mode, pos, signal, limit);
  }
  const shape = v ? v.shape : [stack.w, stack.h, stack.shape[2]],
    scale = Math.min(1, limit / Math.max(shape[i], shape[j]));
  const w = Math.max(1, Math.round(shape[i] * scale)),
    h = Math.max(1, Math.round(shape[j] * scale)),
    stride = v ? v.stride : [1, stack.w, stack.w * stack.h];
  const off =
    Math.floor((pos * shape[k]) / (v ? v.shape : stack.shape)[k]) * stride[k];
  grayCanvas(c, w, h, (x, y) => {
    const idx =
      off +
      Math.floor(((x + 0.5) * shape[i]) / w) * stride[i] +
      Math.floor(((y + 0.5) * shape[j]) / h) * stride[j];
    return v
      ? 127.5 + (255 * (voxel(v, idx) - v.center)) / v.width
      : stack.data[idx];
  });
}
const compareDialog = deskDialog(
  "compare81",
  "Compare",
  '<div class="deskPanes"></div><p>Wheel to browse · Click to center · Drag to pan · Double-click to fit · \ Slicer · Depth is relative across tomograms. Linked leveled views use the original plane.</p>',
);
const compareTools = compareDialog.firstChild.children[1];
compareTools.innerHTML =
  '<select id="cmpCount"><option>1</option><option selected>2</option><option>3</option><option>4</option></select><select id="cmpAxis"><option>XY</option><option>XZ</option><option>YZ</option></select><label><input id="cmpLink" type="checkbox" checked> Position</label><label><input id="cmpZoom" type="checkbox" checked> Zoom</label><label><input id="cmpTone" type="checkbox"> Contrast</label><label><input id="cmpScale" type="checkbox"> Match Å/px</label>';
compareTools.append(deskButton("+ Score / Mask", pickAux));
let comparePanes = [],
  compareSources = [],
  activeComparePane = null;
function closePanes() {
  for (const p of comparePanes) p.abort?.abort();
  comparePanes = [];
}
compareDialog.onclose = closePanes;
function compareTransform(p) {
  const dim = p.rootHeader;
  const axis = viewPlanes[$("#cmpAxis").selectedIndex][0];
  const physical = (h) => h?.shape[axis] * h?.spacing[axis];
  const ratio = $("#cmpScale").checked
    ? physical(dim) / physical(comparePanes[0]?.rootHeader)
    : 1;
  const z = +p.zoom.value * (Number.isFinite(ratio) && ratio > 0 ? ratio : 1);
  p.canvas.style.transform =
    "translate(" + p.pan[0] + "px," + p.pan[1] + "px) scale(" + z + ")";
  p.canvas.style.filter = "contrast(" + p.tone.value + ")";
}
async function paintCompare(p) {
  p.abort?.abort();
  p.abort = new AbortController();
  const signal = p.abort.signal,
    source = compareSources[p.select.selectedIndex],
    mode = $("#cmpAxis").selectedIndex,
    [i, j, k] = viewPlanes[mode];
  p.note.textContent = "Loading…";
  if (!p.hasFrame) p.canvas.style.visibility = "hidden";
  try {
    const { root, aux } = source;
    const t = aux
      ? await openAuxiliary(aux)
      : await resolveGrid(root, source.key);
    const [h, r] = await Promise.all([compareHeader(t), compareHeader(root)]);
    signal.throwIfAborted();
    p.rootHeader = r;
    const linked = $("#cmpLink").checked && !!t.variant && !t.variant.scale;
    const shape = linked ? r.shape : h.shape;
    const pos = Math.round((+p.depth.value * (shape[k] - 1)) / 10000);
    const c = document.createElement("canvas");
    if (linked) {
      const step = Math.max(1, shape[i] / 1024, shape[j] / 1024),
        w = Math.round(shape[i] / step),
        height = Math.round(shape[j] / step);
      const basis = t.variant.forward
        .slice(0, 3)
        .map((a) => [a[i] * step, a[j] * step, a[k], a[3] + pos * a[k]]);
      const res = await new window.VolumeAPI(local.key).slice(
        {
          index: t.index,
          stamp: t.stamp,
          axis: "oblique",
          pos: null,
          quality: "float",
          radius: 0,
          count: 1,
          w,
          h: height,
          basis,
        },
        signal,
      );
      const data = new Float32Array(await res.arrayBuffer()),
        { low, high } = JSON.parse(res.headers.get("X-Plane"));
      grayCanvas(
        c,
        w,
        height,
        (x, y) => (255 * (data[y * w + x] - low)) / (high - low || 1),
      );
    } else await deskPlane(c, t, mode, pos, signal);
    signal.throwIfAborted();
    if (p.canvas.width !== c.width) p.canvas.width = c.width;
    if (p.canvas.height !== c.height) p.canvas.height = c.height;
    p.canvas.getContext("2d").drawImage(c, 0, 0);
    p.hasFrame = true;
    p.canvas.style.visibility = "visible";
    p.note.textContent = [
      "XYZ"[k] + " " + pos + " / " + (shape[k] - 1),
      shape.join(" × "),
      aux?.relative
        ? "Different grid · relative depth"
        : linked
          ? "Original grid"
          : "",
    ]
      .filter(Boolean)
      .join(" · ");
    comparePanes.forEach(compareTransform);
  } catch (e) {
    if (!signal.aborted) p.note.textContent = e.message;
  }
}
function comparePanel(idx) {
  const el = document.createElement("section");
  el.innerHTML =
    '<div class="line"></div><div class="cmpView"><canvas></canvas></div><output></output><input type="range" min="0" max="10000" value="5000" aria-label="Depth"><div class="line">Zoom<input type="range" min=".25" max="8" value="1" step=".05">Contrast<input type="range" min=".1" max="6" step=".05" value="1"></div>';
  const [depth, zoom, tone] = el.querySelectorAll("input");
  const select = deskSelect(
      compareSources.map((s) => s.label),
      idx,
    ),
    canvas = el.querySelector("canvas"),
    note = el.querySelector("output");
  el.firstChild.append(select);
  const p = { el, canvas, note, select, depth, zoom, tone, pan: [0, 0], hasFrame: false };
  const activate = () => { activeComparePane = p; };
  el.onpointerenter = el.onpointerdown = el.onfocusin = activate;
  select.onchange = () => { activate(); p.hasFrame = false; paintCompare(p); };
  function sync(key, id, draw) {
    for (const q of comparePanes)
      if (q === p || $(id).checked) {
        if (key === "pan") q.pan = p.pan.slice();
        else q[key].value = p[key].value;
        draw(q);
      }
  }
  depth.oninput = () => sync("depth", "#cmpLink", paintCompare);
  zoom.oninput = () => sync("zoom", "#cmpZoom", compareTransform);
  tone.oninput = () => sync("tone", "#cmpTone", compareTransform);
  const holder = canvas.parentNode;
  holder.onwheel = (e) => {
    activate();
    e.preventDefault();
    const n =
      p.rootHeader?.shape[viewPlanes[$("#cmpAxis").selectedIndex][2]] || 128;
    depth.value =
      +depth.value +
      Math.sign(e.deltaY) * Math.max(1, Math.round(10000 / Math.max(1, n - 1)));
    depth.oninput();
  };
  holder.onpointerdown = (e) => {
    holder.setPointerCapture(e.pointerId);
    p.drag = [e.clientX, e.clientY, ...p.pan];
  };
  holder.onpointermove = (e) => {
    if (p.drag) {
      p.pan = [
        p.drag[2] + e.clientX - p.drag[0],
        p.drag[3] + e.clientY - p.drag[1],
      ];
      sync("pan", "#cmpLink", compareTransform);
    }
  };
  holder.onpointerup = (e) => {
    if (
      p.drag &&
      Math.hypot(e.clientX - p.drag[0], e.clientY - p.drag[1]) < 3
    ) {
      const r = holder.getBoundingClientRect();
      p.pan = [
        p.pan[0] + r.left + r.width / 2 - e.clientX,
        p.pan[1] + r.top + r.height / 2 - e.clientY,
      ];
      sync("pan", "#cmpLink", compareTransform);
    }
    p.drag = null;
  };
  holder.ondblclick = () => {
    p.pan = [0, 0];
    sync("pan", "#cmpLink", compareTransform);
    zoom.value = 1;
    zoom.oninput();
  };
  return p;
}
function openCompare() {
  if (!tomos.length) return;
  const previous = comparePanes.map(
    (p) => compareSources[p.select.selectedIndex],
  );
  closePanes();
  const lead =
    tomos[browsing] || tomos.find((t) => t.selected) || currentTomo || tomos[0];
  const order = [
    ...new Set([lead, ...tomos.filter((t) => t.selected), ...tomos]),
  ];
  compareSources = order.flatMap((row) => {
    const root = sourceGrid(row),
      prefix = root.name + " · ";
    return [
      { root, key: "", label: prefix + "Original" },
      ...(root.auxiliary || []).map((aux) => ({
        root,
        aux,
        label: prefix + aux.kind + " · " + aux.name,
      })),
      ...versionPaths(root).map((f, i) => ({
        root,
        key: gridName(f),
        label: prefix + (f.title || "Leveled " + (i + 1)),
      })),
    ];
  });
  if (!previous.length && sourceGrid(lead).auxiliary?.length)
    $("#cmpCount").value = String(
      Math.min(4, 1 + sourceGrid(lead).auxiliary.length),
    );
  const tiles = compareDialog.querySelector(".deskPanes");
  tiles.replaceChildren();
  for (let i = 0; i < +$("#cmpCount").value; i++) {
    const fallback =
      i && order[i]?.selected && !sourceGrid(lead).auxiliary?.length
        ? compareSources.findIndex(
            (q) =>
              q.root === sourceGrid(order[i]) && q.key === versionId(order[i]),
          )
        : i % compareSources.length;
    const prev = previous[i],
      prior = prev
        ? compareSources.findIndex(
            (x) =>
              x.root === prev.root && x.aux === prev.aux && x.key === prev.key,
          )
        : -1;
    const p = comparePanel(prior >= 0 ? prior : fallback);
    comparePanes.push(p);
    tiles.append(p.el);
    paintCompare(p);
  }
  if (!compareDialog.open) compareDialog.show();
}
$("#cmpCount").onchange = openCompare;
$("#cmpAxis").onchange = () => comparePanes.forEach(paintCompare);
$("#cmpLink").onchange = () =>
  comparePanes[0].depth.oninput() ||
  (!$("#cmpLink").checked && comparePanes.slice(1).forEach(paintCompare));
$("#cmpScale").onchange = () => comparePanes.forEach(compareTransform);
compareDialog.addEventListener("keydown", (e) => {
  if (
    e.code !== "Backslash" ||
    e.ctrlKey ||
    e.altKey ||
    e.metaKey ||
    e.target.closest("input,textarea,select,[contenteditable]")
  )
    return;
  e.preventDefault();
  const pane = activeComparePane || comparePanes[0];
  const src = pane && compareSources[pane.select.selectedIndex];
  const root = src?.root;
  compareDialog.close();
  if (!gallery.open && currentTomo && (!root || sourceGrid(currentTomo) === root)) {
    slicerMode(!oblique.on);
    return;
  }
  const idx = root ? tomos.findIndex((t) => sourceGrid(t) === root) : browsing >= 0 ? browsing : 0;
  if (idx >= 0 && tomos[idx]?.stack) {
    tomos[idx].selected = true;
    showGallery();
    showXY(idx);
    chooseView(4);
  } else if (!gallery.open && currentTomo) {
    slicerMode(!oblique.on);
  }
});
const navCompareBtn = deskButton("Compare", openCompare, "navCompare");
const navActiveBtn = deskButton(
  "↩ Navigate",
  () => {
    if (gallery.open) closeGallery();
    $("#nav").click();
  },
  "navActiveBtn",
);
navActiveBtn.title = "Active Navigate workspace";
$("#navTop").append(navCompareBtn, navActiveBtn);
$("#libraryTop").append(
  deskButton(
    "↩ Navigate",
    () => {
      libraryDialog.close();
      returnNav.click();
    },
    "libNavigate",
  ),
);
returnNav.before(deskButton("Compare", openCompare, "compareBtn"));

// Both projections address the same model point arrays, including across classes.
(() => {
  const dlg = deskDialog(
    "particles81",
    "View particles",
    '<div class="deskPanes"><section><div class="line"></div><canvas></canvas></section><section><div class="line">3D overview · <b style="color:#ff696e">X</b><b style="color:#65e7ac">Y</b><b style="color:#65a4ff">Z</b> · Center-only picks have no arrows</div><canvas></canvas></section></div><output></output><p>Click to select · Ctrl / Shift adds · Drag to box-select · Right drag to rotate · Middle drag to pan · Wheel to zoom · Ctrl + ← / → switches view · Delete removes selected picks · Ctrl+Z undoes</p>',
  );
  const tools = dlg.firstChild.children[1],
    note = dlg.querySelector("output");
  const leftMode = deskSelect(["XY", "XZ", "YZ", "3D"], 3);
  leftMode.id = "particlePlane";
  const slider = document.createElement("input");
  slider.type = "range";
  slider.min = 0;
  const caption = document.createElement("b");
  dlg.querySelector(".line").append(leftMode, slider, caption);
  const panels = [...dlg.querySelectorAll("canvas")].map((c, i) => ({
    c,
    i,
    g: c.getContext("2d"),
    points: [],
    pan: [0, 0],
    factor: 1,
    s: document.createElement("span"),
  }));
  let dragInfo = null,
    stamps = [],
    repaint = 0,
    selection = new Set();
  function rows() {
    return objects.flatMap((o) =>
      !o.type && o.shown
        ? o.items.flatMap((a, i) =>
            a[0] && inCrop(a[0])
              ? [{ o, i, a, p: a[0], r: o.records?.[i] }]
              : [],
          )
        : [],
    );
  }
  function update() {
    if (!repaint)
      repaint = requestAnimationFrame(() => {
        repaint = 0;
        if (dlg.open) paint();
      });
  }
  function arrow(g, x, y, dx, dy, color) {
    g.strokeStyle = g.fillStyle = color;
    const theta = Math.atan2(dy, dx),
      u = x + dx,
      v = y + dy;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(u, v);
    g.stroke();
    if (Math.hypot(dx, dy) < 2) return;
    g.beginPath();
    g.moveTo(u, v);
    for (const t of [-0.52, 0.52])
      g.lineTo(u - 4 * Math.cos(theta + t), v - 4 * Math.sin(theta + t));
    g.fill();
  }
  function paint() {
    const data = rows(),
      mode = leftMode.selectedIndex,
      plane = viewPlanes[mode];
    const spacing = metric(),
      units = spacing.every((s) => s > 0)
        ? spacing.map((s) => s / spacing[0])
        : [1, 1, 1];
    const [lo, hi] = viewBox();
    slider.hidden = !plane;
    caption.textContent = plane
      ? "XYZ"[plane[2]] + " " + P[plane[2]]
      : "Density";
    if (plane) {
      slider.min = lo[plane[2]];
      slider.max = hi[plane[2]] - 1;
      slider.value = P[plane[2]];
    }
    for (const panel of panels) {
      const { g, c, pan, factor } = panel,
        w = (c.width = Math.max(10, c.clientWidth)),
        h = (c.height = Math.max(10, c.clientHeight));
      g.fillStyle = "#070e17";
      g.fillRect(0, 0, w, h);
      const flat = !panel.i && plane;
      let project;
      if (flat) {
        const [i, j, k] = plane,
          W = D[i],
          H = D[j],
          m = Math.min(w / (W * units[i]), h / (H * units[j])) * factor;
        const fx = m * units[i],
          fy = m * units[j],
          x = w / 2 + pan[0] - (W * fx) / 2,
          y = h / 2 + pan[1] - (H * fy) / 2;
        project = (p) => [
          x + (p[i] + 0.5) * fx,
          y + (H - p[j] - 0.5) * fy,
          p[k] - P[k],
        ];
        const key = [mode, P[k]].join();
        if (panel.sliceKey !== key) {
          panel.sliceKey = key;
          const img = (panel.slice = document.createElement("canvas")),
            step = Math.max(1, Math.max(W, H) / 1536),
            iw = Math.ceil(W / step),
            ih = Math.ceil(H / step);
          grayCanvas(
            img,
            iw,
            ih,
            (u, v) =>
              127.5 +
              (255 *
                (voxel(
                  volume,
                  Math.floor((u * W) / iw) * volume.stride[i] +
                    Math.floor((v * H) / ih) * volume.stride[j] +
                    P[k] * volume.stride[k],
                ) -
                  volume.center)) /
                volume.width,
          );
        }
        g.drawImage(panel.slice, x, y, W * fx, H * fy);
      } else {
        panel.zoom = null;
        Runtime.camera(panel, w, h, lo, hi, units, angle, elevation);
        panel.zoom = panel.fit * factor;
        const cam = Runtime.camera(
          panel,
          w,
          h,
          lo,
          hi,
          units,
          angle,
          elevation,
        );
        project = (p) => cam.proj(p.map((n) => n + 0.5));
        if (!panel.i) {
          g.save();
          scene(panel, w, h);
          g.restore();
        } else {
          g.strokeStyle = "#30435a";
          for (let n = 0; n < 8; n++)
            for (let i = 0; i < 3; i++)
              if (!(n & (1 << i))) {
                const p = lo.map((x, k) => (n & (1 << k) ? hi[k] : x)),
                  q = p.slice();
                q[i] = hi[i];
                g.beginPath();
                g.moveTo(...cam.proj(p));
                g.lineTo(...cam.proj(q));
                g.stroke();
              }
        }
      }
      panel.points = [];
      for (const row of data) {
        const { a, p, r, o } = row,
          [x, y, z] = project(p),
          active = selection.has(a);
        if (flat && Math.abs(z) > Math.max(1, o.size || 1) && !active) continue;
        if (x < 0 || x > w || y < 0 || y > h) continue;
        panel.points.push({ ...row, x, y, z });
        g.lineWidth = active ? 2 : 1.25;
        if (panel.i && r?.tail) {
          try {
            const frame = Runtime.relFrame(r, [1, 1, 1]);
            frame.forEach((v, i) => {
              const [u, b] = project(p.map((n, k) => n + v[k] / units[k]));
              const m = (active ? 32 : 19) / panel.zoom;
              arrow(
                g,
                x,
                y,
                (u - x) * m,
                (b - y) * m,
                ["#ff606a", "#43dba0", "#639aff"][i],
              );
            });
          } catch {}
        }
        g.beginPath();
        g.arc(x, y, active ? 6 : 3, 0, Math.PI * 2);
        g.fillStyle = active ? "#ffda60" : o.color || "#d4edff";
        g.fill();
        g.strokeStyle = "#071624";
        g.stroke();
      }
      for (const pt of panel.points)
        if (selection.has(pt.a)) {
          g.beginPath();
          g.arc(pt.x, pt.y, 9, 0, Math.PI * 2);
          g.strokeStyle = "#ffe174";
          g.lineWidth = 2;
          g.stroke();
        }
      if (dragInfo?.panel === panel && dragInfo.button === 0) {
        const { x, y, u, v } = dragInfo;
        g.strokeStyle = "#64ffdf";
        g.fillStyle = "#3cdbc52a";
        g.fillRect(x, y, u - x, v - y);
        g.strokeRect(x, y, u - x, v - y);
      }
    }
    note.textContent =
      data.length +
      " visible particles · " +
      selection.size +
      " selected" +
      (data.some((x) => x.o.locked && selection.has(x.a))
        ? " · Locked selection"
        : "");
  }
  function remove() {
    const selected = rows().filter((x) => selection.has(x.a));
    if (!selected.length || selected.some((x) => x.o.locked)) return;
    modSelection = new Set(selected.map((x) => x.a));
    deleteInstance();
    stamps.push(modHistory.at(-1)?.stamp);
    selection.clear();
    touchProject();
    update();
  }
  function undo() {
    if (!stamps.length || modHistory.at(-1)?.stamp !== stamps.at(-1)) return;
    annotationStep(false);
    stamps.pop();
    selection = new Set(
      selectedEntries()
        .filter((x) => !x.o.type)
        .map((x) => x.a),
    );
    update();
  }
  function fit() {
    for (const p of panels) {
      p.pan = [0, 0];
      p.factor = 1;
      p.sliceKey = null;
    }
    update();
  }
  tools.append(
    deskButton("Fit", fit),
    deskButton("Clear", () => {
      selection.clear();
      update();
    }),
    deskButton("Undo delete", undo),
    deskButton("Delete selected", remove),
  );
  for (const panel of panels) {
    const { c } = panel;
    c.oncontextmenu = (e) => e.preventDefault();
    c.onwheel = (e) => {
      e.preventDefault();
      panel.factor = clamp(
        panel.factor * Math.exp(-Math.sign(e.deltaY) * 0.15),
        0.25,
        50,
      );
      update();
    };
    c.onpointerdown = (e) => {
      c.setPointerCapture(e.pointerId);
      dragInfo = {
        panel,
        button: e.button,
        x: e.offsetX,
        y: e.offsetY,
        u: e.offsetX,
        v: e.offsetY,
        add: e.ctrlKey || e.shiftKey || e.metaKey,
      };
    };
    c.onpointermove = (e) => {
      const d = dragInfo;
      if (!d || d.panel !== panel) return;
      const dx = e.offsetX - d.u,
        dy = e.offsetY - d.v;
      d.u = e.offsetX;
      d.v = e.offsetY;
      if (d.button === 2) {
        angle += dx * 0.008;
        elevation = clamp(elevation + dy * 0.008, -1.57, 1.57);
      }
      if (d.button === 1) {
        panel.pan[0] += dx;
        panel.pan[1] += dy;
      }
      update();
    };
    c.onpointercancel = () => {
      dragInfo = null;
      update();
    };
    c.onpointerup = (e) => {
      const d = dragInfo;
      dragInfo = null;
      if (!d || d.button !== 0) return;
      const u = e.offsetX,
        v = e.offsetY,
        single = Math.hypot(d.x - u, d.y - v) < 4;
      const dist = (p) => Math.hypot(p.x - u, p.y - v);
      const hit = single
        ? panel.points
            .filter((p) => dist(p) <= 11)
            .sort((a, b) => dist(a) - dist(b) || b.z - a.z)
            .slice(0, 1)
        : panel.points.filter(
            (p) => (d.x - p.x) * (u - p.x) <= 0 && (d.y - p.y) * (v - p.y) <= 0,
          );
      if (!d.add) selection.clear();
      for (const pt of hit)
        if (single && d.add && selection.has(pt.a)) selection.delete(pt.a);
        else selection.add(pt.a);
      if (single && hit.length)
        P = hit[0].p.map((n, i) => clamp(Math.round(n), 0, D[i] - 1));
      update();
    };
  }
  slider.oninput = () => {
    P[viewPlanes[leftMode.selectedIndex][2]] = +slider.value;
    update();
  };
  leftMode.onchange = fit;
  dlg.onkeydown = (e) => {
    e.stopPropagation();
    if (e.ctrlKey && ["ArrowLeft", "ArrowRight"].includes(e.key)) {
      leftMode.selectedIndex =
        (leftMode.selectedIndex + (e.key === "ArrowLeft" ? 3 : 1)) % 4;
      fit();
    } else if (e.key === "Delete") {
      if (!e.repeat) remove();
    } else if (e.ctrlKey && e.code === "KeyZ") undo();
    else return;
    e.preventDefault();
  };
  new ResizeObserver(update).observe(dlg);
  dlg.onclose = () => {
    dragInfo = null;
    modSelection = selection;
    const first = selectedEntries()[0];
    modAnchor = first?.a || null;
    if (first) modChoose(first.o, first.i, false, null, true);
    else {
      instance = -1;
      modUpdate();
    }
    for (const p of panels) {
      p.points = [];
      p.slice = null;
      p.sliceKey = null;
    }
    render();
  };
  function open() {
    if (!volume || switching || annDraft || !projectAllowed()) return;
    if (!modOn) modelMode(true);
    if (!modOn) return;
    selection = new Set();
    stamps = [];
    leftMode.selectedIndex = 3;
    dlg.showModal();
    fit();
  }
  $("#renderStyle").before(deskButton("◎ Particles", open, "viewParticles"));
  $("#annReview").after(deskButton("View particles", open, "modelParticles"));
})();

// Sort the display without changing persisted indices or ongoing job references.
function orderedRows(container) {
  const nodes = [...container.children].filter((el, i) => el.entry || (container.id === "startRows" && i < tomos.length)),
    byNode = new Map(nodes.map((el, i) => [el, el.entry || tomos[i]]));
  return nodes
    .sort((a, b) => Number(a.style.order) - Number(b.style.order))
    .map((el) => byNode.get(el))
    .filter(Boolean);
}
function visualRange(container, a, b) {
  const order = orderedRows(container),
    x = order.indexOf(a),
    y = order.indexOf(b);
  return order.slice(Math.min(x, y), Math.max(x, y) + 1);
}
let startSort = 0,
  startDirection = 1;
function startDiagnostics() {
  const rows = $("#startRows");
  if (
    !gallery.open ||
    $("#startPage").hidden ||
    rows.children.length !== tomos.length ||
    appState.project.pending
  )
    return;
  const names = new Map(),
    dims = new Set(),
    pixels = new Set();
  for (const t of tomos) {
    names.set(t.name, (names.get(t.name) || 0) + 1);
    if (t.cover) dims.add(t.cover.shape.join());
    if (startSpacing(t))
      pixels.add(
        startSpacing(t)
          .map((x) => +Number(x).toPrecision(4))
          .join(),
      );
  }
  const keys = tomos.map((t, i) => {
    const s = startDraft(t).spacing || startSpacing(t),
      shape = t.cover?.shape || t.streamHeader?.shape,
      el = rows.children[i],
      flags = [];
    if (names.get(t.name) > 1) flags.push("Same name");
    if (!shape && !warming) flags.push("Check file");
    if (s && s.some((x) => !(x > 0))) flags.push("Invalid spacing");
    else if (s?.every((x) => x === 1)) flags.push("Check 1 Å");
    else if (s && Math.max(...s) / Math.min(...s) > 1.001)
      flags.push("Anisotropic");
    if (t.failed || originalJob(t)?.error) flags.push("Load failed");
    if (el.children[1]) {
      el.children[1].dataset.check = flags.join(" · ");
      el.children[1].title = [t.label || t.name, ...flags].join(" · ");
    }
    return {
      i,
      value: [
        i,
        startDraft(t).name || t.name,
        shape?.reduce((a, b) => a * b) || 0,
        s?.[0] || 0,
        binInfo(t),
      ][startSort],
      flags,
    };
  });
  keys.sort(
    (a, b) =>
      startDirection *
      (typeof a.value === "string"
        ? a.value.localeCompare(b.value, undefined, { numeric: true })
        : a.value - b.value),
  );
  keys.forEach(({ i }, n) => (rows.children[i].style.order = n));
  $("#checkSummary").textContent = [
    dims.size > 1 ? "Mixed sizes" : "",
    pixels.size > 1 ? "Mixed voxel sizes" : "",
    keys.filter((x) => x.flags.length).length + " flagged",
  ]
    .filter(Boolean)
    .join(" · ");
}
$("#startCount").after(libNode("small", ""));
$("#startCount").nextSibling.id = "checkSummary";
Array.from($("#startHead").children).forEach((cell, i) => {
  const label = cell.textContent;
  cell.title = "Sort by " + label;
  cell.onclick = () => {
    startDirection = i === startSort ? -startDirection : 1;
    startSort = i;
    for (const el of $("#startHead").children)
      el.textContent = el.textContent.replace(/ [↑↓]$/, "");
    cell.textContent = label + (startDirection === 1 ? " ↑" : " ↓");
    startDiagnostics();
  };
});
setInterval(startDiagnostics, 1100);
$("#startRows").addEventListener("copy", (e) => {
  if (e.target.closest("input") || !startSelection.size) return;
  e.preventDefault();
  e.clipboardData.setData(
    "text/plain",
    orderedRows($("#startRows"))
      .filter((t) => startSelection.has(t))
      .map((t) =>
        [
          startDraft(t).name || t.name,
          ...(startDraft(t).spacing || startSpacing(t) || []),
          startDraft(t).input || binInfo(t),
        ].join("\t"),
      )
      .join("\n"),
  );
});
$("#startRows").addEventListener("paste", (e) => {
  if (e.target.closest("input") || !startSelection.size) return;
  const rows = e.clipboardData
    .getData("text/plain")
    .trim()
    .split(/\r?\n/)
    .map((row) => row.split("\t"));
  const list = orderedRows($("#startRows")).filter((t) =>
    startSelection.has(t),
  );
  if (rows.length !== list.length && rows.length !== 1) {
    startMessage.textContent = "Paste one row or one per selected volume";
    return;
  }
  e.preventDefault();
  stageStart((t) => {
    const [name, x, y, z, bin] =
      rows.length === 1 ? rows[0] : rows[list.indexOf(t)];
    if (!validTomoName(name)) throw Error("Invalid name");
    const info = { name };
    if (x !== undefined) {
      info.spacing = [x, y, z].map(Number);
      if (info.spacing.some((n) => !(n > 0 && n < 1e9)))
        throw Error("Paste Name, X, Y, Z, Bin as tab-separated values");
    }
    if (bin && bin !== "0") {
      if (!Number.isSafeInteger(+bin) || +bin < 1 || t.variant)
        throw Error("Check input binning");
      info.input = +bin;
    }
    return info;
  });
});
const libExtra = document.createElement("details");
libExtra.innerHTML =
  '<summary>Advanced filters</summary><input id="libNot" placeholder="Exclude tags · NOT"><div class="line"><input id="libMinDepth" type="number" min="0" placeholder="Min nm"><input id="libDepth" type="number" min="0" placeholder="Max nm"></div><select id="libExtraSort"><option>Catalog order</option><option>Name</option><option>Newest</option><option>Oldest</option><option>Thickness (thin → thick)</option><option>Thickness (thick → thin)</option></select><output id="libStats"></output>';
$("#batchReport").before(libExtra);
libExtra.oninput = drawLibrary;
function filteredLibrary(list, q) {
  const filtered = list.filter((r) => {
    const tags = (r.tags || []).map((x) => x.toLowerCase());
    if (q.exclude?.some((tag) => tags.includes(tag.toLowerCase())))
      return false;
    if (q.minDepth || q.maxDepth) {
      const nm = recordThicknessNm(r);
      if (nm == null) return false;
      if (q.minDepth && nm < q.minDepth) return false;
      if (q.maxDepth && nm > q.maxDepth) return false;
    }
    return true;
  });
  if (q.order === 1)
    filtered.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true }),
    );
  if (q.order === 2 || q.order === 3)
    filtered.sort(
      (a, b) =>
        (q.order === 2 ? -1 : 1) * String(a.date).localeCompare(String(b.date)),
    );
  if (q.order === 4 || q.order === 5)
    filtered.sort((a, b) => {
      const na = recordThicknessNm(a), nb = recordThicknessNm(b);
      if (na == null && nb == null) return 0;
      if (na == null) return 1;
      if (nb == null) return -1;
      return q.order === 4 ? na - nb : nb - na;
    });
  const done = filtered.filter((r) => r.review?.done).length,
    keep = filtered.filter((r) => r.review?.decision === "Keep").length;
  $("#libStats").textContent =
    filtered.length +
    " shown · " +
    done +
    " reviewed · " +
    keep +
    " keep · " +
    (filtered.length - done) +
    " pending";
  return filtered;
}
const galleryTools = document.createElement("div");
galleryTools.className = "deskGallery";
galleryTools.innerHTML =
  '<div class="triageViews" role="group" aria-label="Gallery wall mode">' +
  '<button type="button" class="triagePill" data-cover="3" title="XY thick slab average">XY Thick Slab</button>' +
  '<button type="button" class="triagePill" data-cover="8" title="XZ ice thickness cross-section">XZ Ice Thickness</button>' +
  '<button type="button" class="triagePill" data-cover="7" title="Show linked Mask">Mask Overlay</button>' +
  '<button type="button" class="triagePill" data-cover="5" title="Latest saved snapshot">Snapshots</button>' +
  '</div>' +
  '<div class="triageFilters" role="group" aria-label="QC filter">' +
  '<button type="button" class="triagePill on" data-filter="All">All <span class="tCnt">0</span></button>' +
  '<button type="button" class="triagePill dec-keep" data-filter="Keep">Keep <span class="tCnt">0</span></button>' +
  '<button type="button" class="triagePill dec-revisit" data-filter="Revisit">Revisit <span class="tCnt">0</span></button>' +
  '<button type="button" class="triagePill dec-exclude" data-filter="Exclude">Exclude <span class="tCnt">0</span></button>' +
  '</div>' +
  '<div class="triageControls">' +
  '<input placeholder="Filter name or tag" id="gallerySearch">' +
  '<select id="coverMode" aria-label="Thumbnail"><option>Project cover</option><option>Central slice</option><option>Auto best slice</option><option>Slab mean</option><option>Slab maximum</option><option>Latest snapshot</option><option>Last viewed Z</option><option>Linked Mask</option><option>XZ Ice Thickness</option></select>' +
  '<select id="gridSort"><option>Import order</option><option>Name</option><option>Project / date</option><option>Decision</option></select>' +
  '<select id="quickFilter" hidden><option>All</option><option>Unreviewed</option><option>Keep</option><option>Revisit</option><option>Exclude</option></select>' +
  '<button type="button" id="triageCompare" class="triageAct">Compare</button>' +
  '<button type="button" id="triageSummary" class="triageAct accent" disabled>Send to Summary</button>' +
  '</div>';
$("#gallerySelect").append(galleryTools);
function syncTriagePills() {
  const cm = $("#coverMode").selectedIndex;
  galleryTools.querySelectorAll(".triageViews .triagePill").forEach((b) => {
    b.classList.toggle("on", Number(b.dataset.cover) === cm);
  });
  const qf = $("#quickFilter").value;
  const counts = { All: 0, Keep: 0, Revisit: 0, Exclude: 0 };
  for (const t of tomos) {
    if (typeof tomoLane === "function" && tomoLane(t) === "standby") continue;
    counts.All++;
    const d = t.review?.decision;
    if (d && counts[d] !== undefined) counts[d]++;
  }
  galleryTools.querySelectorAll(".triageFilters .triagePill").forEach((b) => {
    const f = b.dataset.filter;
    b.classList.toggle("on", f === qf);
    const sp = b.querySelector(".tCnt");
    if (sp) sp.textContent = counts[f] ?? 0;
  });
}
galleryTools.querySelectorAll(".triageViews .triagePill").forEach((btn) => {
  btn.onclick = () => {
    const target = Number(btn.dataset.cover);
    $("#coverMode").selectedIndex = $("#coverMode").selectedIndex === target ? 0 : target;
    syncTriagePills();
    redrawCovers();
  };
});
galleryTools.querySelectorAll(".triageFilters .triagePill").forEach((btn) => {
  btn.onclick = () => {
    $("#quickFilter").value = btn.dataset.filter;
    filterCards();
  };
});
$("#triageCompare").onclick = () => { if (typeof openCompare === "function") openCompare(); };
$("#triageSummary").onclick = () => {
  const picked = tomos.filter((t) => t.selected);
  if (!picked.length) return;
  for (const t of tomos) t.include = !!t.selected;
  touchProject();
  $("#summaryTab")?.click();
};
function ensureGalleryFinBar() {
  let bar = $("#galleryFinishedBar");
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "galleryFinishedBar";
    bar.className = "galleryFinBar";
    bar.innerHTML =
      '<button type="button" id="galleryFinToggle"><span class="finCaret">▾</span><strong>Finished</strong><span id="galleryFinCount">0</span></button><span class="finHint">Double-click a finished card to move back to Import</span>';
    bar.querySelector("#galleryFinToggle").onclick = () => {
      window._galleryFinCollapsed = !window._galleryFinCollapsed;
      filterCards();
    };
  }
  if (bar.parentElement !== gridXY) gridXY.append(bar);
  return bar;
}
function filterCards() {
  const q = $("#gallerySearch").value.trim().toLowerCase(),
    k = $("#quickFilter").value,
    sort = $("#gridSort").selectedIndex;
  const tiles = [...gridXY.children].filter((el) => el.entry);
  const finBar = ensureGalleryFinBar();
  const collapsed = !!window._galleryFinCollapsed;
  let finCount = 0;
  for (const tile of tiles) {
    const t = tile.entry;
    const ln = typeof tomoLane === "function" ? tomoLane(t) : "active";
    if (ln === "standby") {
      tile.hidden = true;
      tile.classList.remove("lane-finished");
      continue;
    }
    const alt = t.auxVariant?.name || t.variant?.name || "";
    const match =
      [t.name, alt, ...(t.tags || [])].join(" ").toLowerCase().includes(q) &&
      (k === "Unreviewed"
        ? !t.review?.done
        : k === "All" || t.review?.decision === k);
    if (ln === "finished") {
      tile.classList.add("lane-finished");
      tile.title = "Finished · Double-click to move back to Import";
      if (match) finCount++;
      tile.hidden = !match || collapsed;
    } else {
      tile.classList.remove("lane-finished");
      tile.title = "Click to toggle selection · Double-click to review selection";
      tile.hidden = !match;
    }
  }
  const get = (t) =>
    [
      null,
      t.name,
      [t.library?.project, t.library?.date].join("/"),
      t.review?.decision || "",
    ][sort];
  if (sort)
    tiles.sort((a, b) =>
      get(a.entry).localeCompare(get(b.entry), undefined, { numeric: true }),
    );
  tiles.forEach((el, i) => {
    const ln = typeof tomoLane === "function" ? tomoLane(el.entry) : "active";
    el.style.order = ln === "finished" ? 100001 + i : i;
  });
  finBar.style.order = 100000;
  finBar.hidden = finCount === 0;
  finBar.classList.toggle("collapsed", collapsed);
  const caret = finBar.querySelector(".finCaret");
  if (caret) caret.textContent = collapsed ? "▸" : "▾";
  const cnt = finBar.querySelector("#galleryFinCount");
  if (cnt) cnt.textContent = String(finCount);
  syncTriagePills();
}
for (const id of ["gallerySearch", "gridSort", "quickFilter"])
  $("#" + id).oninput = filterCards;
// Smooth 60fps Gallery Hover Filmstrip Auto-Play & Instant Z-Scrub
let activeHoverTile = null, hoverPlayTimer = 0, hoverScrubbing = false;
function stopHoverPlay(restoreTile = null) {
  clearInterval(hoverPlayTimer);
  hoverPlayTimer = 0;
  hoverScrubbing = false;
  const tile = restoreTile || activeHoverTile;
  if (tile) {
    tile._filmAbort?.abort();
    tile._filmAbort = null;
    const bar = tile.querySelector(".zScrubWrap");
    if (bar) bar.hidden = true;
    const c = tile.querySelector(".plate canvas");
    if (c && tile._restCover && tile._restCover.width) {
      c.width = tile._restCover.width;
      c.height = tile._restCover.height;
      c.getContext("2d").drawImage(tile._restCover, 0, 0);
    }
  }
  if (!restoreTile || restoreTile === activeHoverTile) activeHoverTile = null;
}
function ensureZScrubBar(plate) {
  let bar = plate.querySelector(".zScrubWrap");
  if (!bar) {
    bar = document.createElement("div");
    bar.className = "zScrubWrap";
    bar.innerHTML = '<span class="zScrubLabel"></span><div class="zScrubTrack"><div class="zScrubFill"></div></div>';
    plate.append(bar);
  }
  return bar;
}
function paintFilmFrame(tile, frame, depth) {
  const plate = tile.querySelector(".plate");
  const c = plate?.querySelector("canvas");
  if (!c || !frame?.canvas) return;
  if (c.width !== frame.canvas.width || c.height !== frame.canvas.height) {
    c.width = frame.canvas.width;
    c.height = frame.canvas.height;
  }
  c.getContext("2d").drawImage(frame.canvas, 0, 0);
  const bar = ensureZScrubBar(plate);
  bar.hidden = false;
  const pct = depth > 1 ? (frame.z / (depth - 1)) * 100 : 0;
  bar.querySelector(".zScrubLabel").textContent = "Z " + frame.z + " / " + (depth - 1);
  bar.querySelector(".zScrubFill").style.width = pct.toFixed(1) + "%";
}
function startFilmstripPrefetch(tile) {
  const t = tile.entry;
  if (!t?.stack) return;
  const key = [t.index, t.stamp, t.originalName, t.auxVariant?.name || ""].join("|");
  if (tile._filmstrip?.key === key && (tile._filmstrip.done || tile._filmstrip.loading)) return;
  const depth = t.stack.shape[2];
  if (!(depth > 2)) return;
  const cuts = t.review?.slab?.cuts || t.qProfile?.cuts || t.stack.rawProfile?.cuts;
  const z0 = cuts ? clamp(cuts[0], 0, depth - 1) : Math.floor(depth * 0.15);
  const z1 = cuts ? clamp(cuts[1] - 1, z0 + 1, depth - 1) : Math.floor(depth * 0.85);
  const nFrames = Math.min(18, Math.max(6, z1 - z0 + 1));
  const zs = [];
  for (let i = 0; i < nFrames; i++) {
    zs.push(Math.round(z0 + (i * (z1 - z0)) / Math.max(1, nFrames - 1)));
  }
  const film = (tile._filmstrip = { key, zs, frames: new Array(nFrames).fill(null), done: false, loading: true, idx: 0, dir: 1 });
  const ctrl = (tile._filmAbort = new AbortController());
  let cursor = 0;
  const worker = async () => {
    while (cursor < nFrames && !ctrl.signal.aborted) {
      const idx = cursor++;
      const off = document.createElement("canvas");
      try {
        await deskPlane(off, t, 0, zs[idx], ctrl.signal, 256);
        if (ctrl.signal.aborted || tile._filmstrip !== film) return;
        film.frames[idx] = { z: zs[idx], canvas: off };
      } catch {
        return;
      }
    }
  };
  Promise.all([worker(), worker(), worker()]).then(() => {
    if (tile._filmstrip === film) {
      film.loading = false;
      film.done = film.frames.every(Boolean);
    }
  });
}
gridXY.addEventListener("pointerover", (e) => {
  const plate = e.target.closest(".plate");
  const tile = plate?.closest("button");
  if (!plate || !tile?.entry?.stack || gridXY.hidden || !gallery.open) return;
  if (tile === activeHoverTile) return;
  stopHoverPlay();
  activeHoverTile = tile;
  const c = plate.querySelector("canvas");
  if (c && c.width && c.height) {
    const snap = document.createElement("canvas");
    snap.width = c.width; snap.height = c.height;
    snap.getContext("2d").drawImage(c, 0, 0);
    tile._restCover = snap;
  }
  startFilmstripPrefetch(tile);
  const depth = tile.entry.stack.shape[2];
  hoverPlayTimer = setInterval(() => {
    if (hoverScrubbing || activeHoverTile !== tile || gridXY.hidden || !gallery.open) return;
    const film = tile._filmstrip;
    if (!film) return;
    const ready = film.frames.filter(Boolean);
    if (ready.length < 2) return;
    film.idx += film.dir;
    if (film.idx >= ready.length - 1) { film.idx = ready.length - 1; film.dir = -1; }
    else if (film.idx <= 0) { film.idx = 0; film.dir = 1; }
    paintFilmFrame(tile, ready[film.idx], depth);
  }, 95);
});
gridXY.addEventListener("pointermove", (e) => {
  const plate = e.target.closest(".plate");
  const tile = plate?.closest("button");
  if (!plate || !tile || tile !== activeHoverTile || !tile._filmstrip) return;
  const rect = plate.getBoundingClientRect();
  // Moving near bottom 28% of image scrubs instantaneously; upper area auto-plays smoothly
  const inScrubZone = e.clientY >= rect.bottom - Math.max(36, rect.height * 0.28);
  hoverScrubbing = inScrubZone;
  if (!inScrubZone) return;
  const ready = tile._filmstrip.frames.filter(Boolean);
  if (!ready.length) return;
  const frac = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
  const idx = Math.min(ready.length - 1, Math.floor(frac * ready.length));
  tile._filmstrip.idx = idx;
  paintFilmFrame(tile, ready[idx], tile.entry.stack.shape[2]);
});
gridXY.addEventListener("pointerout", (e) => {
  if (!activeHoverTile) return;
  const plate = activeHoverTile.querySelector(".plate");
  if (plate && !plate.contains(e.relatedTarget)) stopHoverPlay(activeHoverTile);
});
// Keyboard K/R/X triage shortcuts for selected cards in Gallery
document.addEventListener("keydown", (e) => {
  if (!gallery.open || browsing >= 0 || gridXY.hidden) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest("input,textarea,select,[contenteditable=true]")) return;
  const map = { k: "Keep", r: "Revisit", x: "Exclude" };
  const dec = map[e.key.toLowerCase()];
  if (!dec) return;
  const picked = tomos.filter((t) => t.selected);
  if (!picked.length) return;
  e.preventDefault();
  for (const t of picked) {
    const rv = reviewOf(t);
    rv.decision = rv.decision === dec ? "" : dec;
    rv.done = !!rv.decision;
  }
  showGallery();
  touchProject();
});
async function galleryCover(tile, z = null) {
  const t = tile.entry,
    canvas = tile.querySelector(".plate canvas");
  if (!t || !canvas || !t.stack) return;
  const auxWant = tile.auxMode || ($("#coverMode").selectedIndex === 7 ? "Mask" : "");
  const mode = z !== null ? 6 : $("#coverMode").selectedIndex;
    r = t.review || {},
    depth = t.stack.shape[2];
  tile.coverJob?.abort();
  const signal = (tile.coverJob = new AbortController()).signal;
  const tmp = document.createElement("canvas");
  try {
    const shot =
      mode === 5
        ? r.shots?.at(-1)
        : mode === 0
          ? r.shots?.find((x) => x.cover)
          : null;
    let range = r.slab?.cuts ||
      t.qProfile?.cuts ||
      t.stack.rawProfile?.cuts || [0, depth];
    let pos = z ?? (mode === 6 ? t.stack.position[2] : null);
    if (mode === 2) {
      let prof =
        t.qProfile ||
        t.stack.rawProfile ||
        (t.stack.data ? reviewProfile(t.stack) : null);
      if (!prof && t.stack.remote) {
        prof = await serverProfile(t,signal);
        if (prof) t.qProfile = prof;
      }
      if (!r.slab && prof?.cuts) range = prof.cuts;
      if (prof?.spread) {
        const arr = prof.spread.slice(...range);
        pos = range[0] + arr.indexOf(Math.max(...arr));
      } else pos = Math.floor((range[0] + range[1]) / 2);
    }
    const auxEntry = auxWant ? (sourceGrid(t).auxiliary || []).find((a) => a.kind === auxWant) || (sourceGrid(t).auxiliary || [])[0] : null;
    if (auxEntry) {
      const auxFile = auxSessions.get(auxEntry);
      let renderedAux = false;
      if (auxFile && typeof auxFile.arrayBuffer === "function") {
        const buf = await auxFile.arrayBuffer();
        const vol = parseMrc(buf, auxEntry.name);
        if (vol && vol.shape) {
          const midZ = Math.floor(vol.shape[2] / 2);
          const [aw, ah] = vol.shape;
          tmp.width = aw; tmp.height = ah;
          const g = tmp.getContext("2d", { willReadFrequently: true });
          const im = g.createImageData(aw, ah);
          const sl = rawSection(vol, 0, midZ);
          let lo = Infinity, hi = -Infinity;
          for (let i = 0; i < sl.length; i++) { const v = sl[i]; if (Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } }
          const span = hi - lo || 1;
          for (let i = 0, p = 0; i < sl.length; i++, p += 4) {
            const c = Math.max(0, Math.min(255, Math.round(((sl[i] - lo) / span) * 255)));
            im.data[p] = c; im.data[p+1] = c; im.data[p+2] = Math.min(255, Math.round(c * 1.15)); im.data[p+3] = 255;
          }
          g.putImageData(im, 0, 0);
          renderedAux = true;
        }
      }
      if (!renderedAux && t.cover?.blob) {
        const img = await createImageBitmap(t.cover.blob);
        tmp.width = img.width; tmp.height = img.height;
        tmp.getContext("2d", { willReadFrequently: true }).drawImage(img, 0, 0);
        img.close();
      }
    } else if (mode === 8) {
      await deskPlane(tmp, t, 1, Math.floor(t.stack.shape[1] / 2), signal, 384);
    } else if (shot || (pos === null && ![3, 4].includes(mode))) {
      const img = await createImageBitmap(
        shot ? new Blob([shot.png], { type: "image/png" }) : t.cover.blob,
      );
      const f = Math.min(1, 640 / Math.max(img.width, img.height));
      tmp.width = img.width * f;
      tmp.height = img.height * f;
      tmp.getContext("2d").drawImage(img, 0, 0, tmp.width, tmp.height);
      img.close();
    } else if (mode === 3 || mode === 4) {
      const count = Math.min(12, range[1] - range[0]);
      let sum, im;
      for (let n = 0; n < count; n++) {
        signal.throwIfAborted();
        await deskPlane(
          tmp,
          t,
          0,
          range[0] + Math.floor(((n + 0.5) * (range[1] - range[0])) / count),
          signal,
          384,
        );
        im = tmp.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, tmp.width, tmp.height);
        if (!sum) sum = new Float32Array(im.data.length / 4);
        for (let i = 0; i < sum.length; i++)
          sum[i] =
            mode === 3
              ? sum[i] + im.data[4 * i] / count
              : Math.max(sum[i], im.data[4 * i]);
      }
      for (let i = 0; i < sum.length; i++)
        im.data[4 * i] = im.data[4 * i + 1] = im.data[4 * i + 2] = sum[i];
      tmp.getContext("2d").putImageData(im, 0, 0);
    } else await deskPlane(tmp, t, 0, pos, signal, 512);
    signal.throwIfAborted();
    canvas.width = tmp.width;
    canvas.height = tmp.height;
    canvas.getContext("2d").drawImage(tmp, 0, 0);
    tile.customCover = !!shot || mode !== 0;
    tile.previewZ = pos;
    tile.title =
      pos !== null
        ? "Z " + pos + " · Alt + wheel to browse"
        : "Alt + wheel to browse Z";
  } catch (e) {
    if (!signal.aborted) tile.title = e.message;
  }
}
let coverEpoch = 0;
async function redrawCovers() {
  const epoch = ++coverEpoch;
  filterCards();
  for (const tile of gridXY.children) {
    if (epoch !== coverEpoch || !gallery.open || gridXY.hidden) return;
    if (!tile.entry) continue;
    if (
      !tile.hidden &&
      ($("#coverMode").selectedIndex ||
        tile.previewZ != null ||
        tile.customCover ||
        tile.entry.review?.shots?.some((x) => x.cover))
    )
      await galleryCover(tile);
  }
}
$("#coverMode").onchange = () => { syncTriagePills(); redrawCovers(); };
gridXY.addEventListener(
  "wheel",
  (e) => {
    const tile = e.target.closest("button");
    if (!e.altKey || !tile?.entry?.stack) return;
    e.preventDefault();
    const depth = tile.entry.stack.shape[2];
    const next = (tile.previewZ = clamp(
      (tile.previewZ ?? depth >> 1) + Math.sign(e.deltaY),
      0,
      depth - 1,
    ));
    clearTimeout(tile.coverTimer);
    tile.coverTimer = setTimeout(() => galleryCover(tile, next), 35);
  },
  { passive: false },
);
const batchDlg = deskDialog(
  "batch81",
  "Batch QC",
  '<p>Applies to selected, unlocked volumes. Blank fields keep their current values.</p><div></div><input placeholder="Add tags, separated by commas"><output></output>',
);
let lastBatch = [];
function batchTargets() {
  return tomos.filter(
    (t, i) => t.selected && !t.review?.done && !gridXY.children[i]?.hidden,
  );
}
function batchStamp(t) {
  return JSON.stringify([t.tags, ...qcChoices.map(([key]) => t.review?.[key])]);
}
const batchFields = qcChoices.map(([key, label, options]) => {
  const field = deskSelect([label + " · unchanged", ...options], 0);
  batchDlg.children[2].append(field);
  return { key, field };
});
batchDlg.append(
  deskButton("Apply to selected", () => {
    lastBatch = [];
    for (const t of batchTargets()) {
      const r = reviewOf(t);
      lastBatch.push({
        t,
        tags: t.tags,
        prior: qcChoices.map(([key]) => [key, r[key]]),
      });
      for (const { key, field } of batchFields)
        if (field.selectedIndex) r[key] = field.selectedOptions[0].text;
      t.tags = Runtime.parseTags(
        [...(t.tags || []), batchDlg.querySelector("input").value].join(","),
      );
      lastBatch.at(-1).stamp = batchStamp(t);
      syncRecord(t);
    }
    batchDlg.close();
    touchProject();
    showGallery();
    $("#batchNote").textContent = lastBatch.length + " updated";
    if($("#undoBatch"))$("#undoBatch").hidden = !lastBatch.length;
  }),
);
galleryTools.append(
  deskButton("Batch QC", () => {
    for (const { field } of batchFields) field.selectedIndex = 0;
    batchDlg.querySelector("input").value = "";
    batchDlg.querySelector("output").textContent =
      batchTargets().length + " visible and eligible";
    batchDlg.showModal();
  }),
  deskButton(
    "Undo",
    () => {
      for (const { t, tags, prior, stamp } of lastBatch)
        if (tomos.includes(t) && !t.review?.done && stamp === batchStamp(t)) {
          t.tags = tags;
          Object.assign(reviewOf(t), Object.fromEntries(prior));
          syncRecord(t);
        }
      lastBatch = [];
      if($("#undoBatch"))$("#undoBatch").hidden = true;
      touchProject();
      showGallery();
    },
    "undoBatch",
  ),
);
if($("#undoBatch"))$("#undoBatch").hidden = true;
function reviewScale() {}

// Cine operates on the existing source plane LRU. Buffered runs never skip a layer.
const cineAxes=["XY","XZ","YZ"]
const cineKey=(t,mode,pos,fmt)=>[t.index,t.stamp,cineAxes[mode],pos,fmt].join("/")
let cine=null, ahead86=null
async function cineRun(t,mode,positions,fmt,signal){
 const stamp=t.stamp,stack=t.stack
 const response=await new window.VolumeAPI(local.key).request('/stream/frames',{index:t.index,stamp,axis:cineAxes[mode],positions,quality:fmt},signal)
 const reader=response.body.getReader()
 let chunk=new Uint8Array(),start=0
 async function read(n){
  const result=new Uint8Array(n)
  for(let at=0;at<n;){
   if(start===chunk.length){
    const part=await reader.read()
    if(part.done)throw Error('Frame stream interrupted')
    chunk=part.value;start=0
   }
   const len=Math.min(n-at,chunk.length-start)
   result.set(chunk.subarray(start,start+len),at)
   at+=len;start+=len
  }
  return result
 }
 try{
  for(const pos of positions){
   const header=new DataView((await read(8)).buffer)
   const h=header.getUint32(0,true),size=header.getUint32(4,true)
   if(h>8192||size>67108864)throw Error('Invalid frame size')
   const meta=JSON.parse(new TextDecoder().decode(await read(h)))
   const [i,j]=viewPlanes[mode]
   if(meta.pos!==pos||meta.w!==stack.shape[i]||meta.h!==stack.shape[j]||size!==meta.w*meta.h*(fmt==='float'?4:1))throw Error('Unexpected frame grid')
   const raw=await read(size)
   if(signal.aborted||stamp!==t.stamp||stack!==t.stack)return
   const key=cineKey(t,mode,pos,fmt)
   if(!streamPlanes.has(key)){
    const data=fmt==='float'?new Float32Array(raw.buffer):new Uint8ClampedArray(raw.buffer)
    streamPlanes.set(key,{...meta,data});streamBytes+=size;trimPlanes()
   }
  }
 }finally{reader.cancel().catch(()=>{})}
}

