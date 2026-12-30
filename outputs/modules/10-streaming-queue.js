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
      shape,order,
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
  completedSection=presentedSection=null;sectionCache.clear()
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
function refineSection(s, frame, count, interactive = false) {
  const t = tomos[browsing],
    { W: w, H: h, point, u, v, n, fx, fy } = frame;
  const basis = point(0, 0).map((p, i) => [u[i] * fx, -v[i] * fy, n[i], p]);
  const spec = {
    index: t.index,
    stamp: t.stamp,
    axis: "oblique", rawOnly:true,
    pos: null,
    quality: interactive ? "display8" : (quality()==="Original"?"float":"display8"),
    radius: 0,
    basis,
    w,
    h,
    count,
  };
  const id = JSON.stringify(spec);
  if(detailJob?.id===id&&detailJob.value)return detailJob.value;
  if(sectionCache.has(id)){
    detailJob?.controller.abort()
    detailJob={...sectionCache.get(id),controller:new AbortController(),timing:"Slicer · cached"}
    completedSection=null
    return detailJob.value
  }
  if (w * h * count > 16000000) {
    $("#galleryMessage").textContent = "Reduce Img to render this section";
    return;
  }
  $("#galleryMessage").textContent = "";
  if (detailJob && detailJob.inFlight) {
    detailJob.pendingSpec = detailJob.id===id?null:{ id, spec, t, s };
    return null;
  }
  const runSection = async (reqId, reqSpec, reqT, reqS) => {
    const ctrl = new AbortController();
    const started=performance.now();
    const job = (detailJob = { id: reqId, controller: ctrl, inFlight: true, value: null, pendingSpec: null });
    try {
      const res = await new window.VolumeAPI(local.key).slice(reqSpec, ctrl.signal);
      const hdr = JSON.parse(res.headers.get("X-Plane"));
      const { low, high } = hdr;
      const isFloat = reqSpec.quality === "float";
      const is8 = reqSpec.quality === "display8" || hdr.bits === 8;
      const buf = await res.arrayBuffer();
      const img = isFloat ? new Float32Array(buf) : is8 ? new Uint8Array(buf) : new Uint16Array(buf);
      if (detailJob!==job||viewMode!==4||tomos[browsing] !== reqT) { job.inFlight = false; return; }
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
      job.timing=(hdr.renderer||"Server")+" · "+reqSpec.w+"×"+reqSpec.h+" · "+Math.round(performance.now()-started)+" ms"
      completedSection={id:reqId,stack:reqS,t:reqT,data:job.value,w:reqSpec.w,h:reqSpec.h}
      sectionCache.set(reqId,{id:reqId,value:job.value})
      while(sectionCache.size>8||Array.from(sectionCache.values()).reduce((n,x)=>n+x.value.byteLength,0)>33554432)sectionCache.delete(sectionCache.keys().next().value)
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
  // XZ and profile scans can touch the entire file. Give sequential
  // playback first use of a cold disk and abandon obsolete work on switch.
  async function whenIdle(){
    while(active()&&!signal.aborted&&cine)await new Promise(r=>setTimeout(r,250));
    return active()&&!signal.aborted;
  }
  setTimeout(async()=>{
    if(!await whenIdle())return;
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
      if(!t.qProfile&&await whenIdle()){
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
function paintServerRay(s,c,u,down,n,W,H,m,scale,dims,settings,interactive=false){
  const t=tomos[browsing], extent=Math.hypot(...dims);
  const sameTomo=serverRay?.tomo===t;
  const hasFrame=sameTomo&&!!serverRay?.lastValue;
  const fastMode=interactive||!hasFrame;
  const cap=fastMode?320:768;
  const k=Math.min(1,cap/Math.max(1,W,H));
  const spec={index:t.index,stamp:t.stamp,axis:"projection",quality:"display",pos:null,radius:0,
    preview:fastMode,dims,method:$("#rayMethod").value,w:Math.max(1,Math.round(W*k)),h:Math.max(1,Math.round(H*k)),
    camera:u.map((a,i)=>[a*W/m,down[i]*H/m,n[i]*extent].map(x=>x/(scale[i]*s.shape[i]))),
    window:[settings.low,settings.high,settings.opacity,+settings.invert]};
  const id=JSON.stringify(spec);
  if(serverRay?.id===id&&serverRay.value){
    c.getContext("2d").drawImage(serverRay.value,0,0,W,H);
    return true;
  }
  const prevCanvas=hasFrame?serverRay.lastValue:null;
  if(prevCanvas){
    const g=c.getContext("2d");
    g.imageSmoothingEnabled=true;
    g.drawImage(prevCanvas,0,0,W,H);
  }
  if(serverRay?.inFlight&&sameTomo){
    serverRay.pending={id,spec,fastMode,interactive};
    return !!prevCanvas;
  }
  if(!sameTomo)serverRay?.controller?.abort();
  const runRay=async(reqId,reqSpec,reqFast,reqInteractive)=>{
    const started=performance.now(),ctrl=new AbortController();
    const job=serverRay={id:reqId,spec:reqSpec,tomo:t,controller:ctrl,inFlight:true,value:null,lastValue:serverRay?.tomo===t?serverRay.lastValue:null,pending:null,renderer:serverRay?.renderer||""};
    try{
      const res=await new window.VolumeAPI(local.key).slice(reqSpec,ctrl.signal);
      const {w,h,grid,renderer}=JSON.parse(res.headers.get("X-Plane"));
      const pixels=new Uint8Array(await res.arrayBuffer());
      if(job!==serverRay||t!==tomos[browsing]||viewMode!==3){job.inFlight=false;return;}
      const canvas=document.createElement("canvas");
      canvas.width=w;canvas.height=h;
      const im=new ImageData(w,h);
      for(let p=0;p<pixels.length;p++){
        im.data[4*p]=im.data[4*p+1]=im.data[4*p+2]=pixels[p];
        im.data[4*p+3]=255;
      }
      canvas.getContext("2d").putImageData(im,0,0);
      s.projection={w:grid[0],h:grid[1],d:grid[2]};
      job.renderer=renderer+" · "+w+"×"+h+" · "+Math.round(performance.now()-started)+" ms"+(reqFast?" · preview":"");job.value=canvas;job.lastValue=canvas;job.inFlight=false;
      queueView();
      if(job.pending){
        const next=job.pending;job.pending=null;
        if(next.id!==job.id&&tomos[browsing]===t&&viewMode===3)runRay(next.id,next.spec,next.fastMode,next.interactive);
      }else if(reqFast&&!reqInteractive&&tomos[browsing]===t&&viewMode===3){
        // Automatically refine the fast initial preview to full crisp resolution.
        setTimeout(()=>{if(tomos[browsing]===t&&viewMode===3&&!orbit&&!(typeof orbitActive!=='undefined'&&orbitActive))queueView();},30);
      }
    }catch(e){
      job.inFlight=false;
      if(e?.name==="AbortError"||job!==serverRay)return;
      if(job.pending){
        const next=job.pending;job.pending=null;
        runRay(next.id,next.spec,next.fastMode,next.interactive);
        return;
      }
      serverRay=null;$("#galleryMessage").textContent=e.message;
    }
  };
  runRay(id,spec,fastMode,interactive);
  return !!prevCanvas;
}

// The project owns the queue. A view change never cancels a transfer.
let qualityAheadJob, qualitySource, runningOriginal;
const quality = () => $("#qualityMode").value || "Adaptive";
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
    const key = cineEvictionKey(streamPlanes,cine?.queued);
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


// Completed frames can arrive during an ongoing drag. Keep the newest pose queued,
// but present successive results instead of waiting for a matching mouse event.
const sectionCache=new Map()
let completedSection=null,presentedSection=null
function motionPixels(raw,image){
  const t=reviewTone(),pixels=image.data
  const range=t.white-t.black
  const lut=new Uint8ClampedArray(4097)
  for(let i=0;i<lut.length;i++){
    lut[i]=SharedImageUI.mapGray(t.black+i*range/4096,t.black,t.white,t.gamma,t.bright,t.invert)
  }
  for(let i=0,j=0;i<raw.length;i++,j+=4){
    const x=raw[i]
    const v=Number.isFinite(x)?lut[Math.max(0,Math.min(4096,Math.round((x-t.black)*4096/(range||1))))]:0
    pixels[j]=pixels[j+1]=pixels[j+2]=v
    pixels[j+3]=255
  }
  viewRaw=raw
  viewXY.getContext('2d',{willReadFrequently:true}).putImageData(image,0,0)
}
function drawMotionSection({w,h,data}){
  if(viewXY.width!==w)viewXY.width=w
  if(viewXY.height!==h)viewXY.height=h
  const image=new ImageData(w,h)
  if(reviewTone().filter||reviewTone().relative)reviewPixels(data,image)
  else motionPixels(data,image)
}
