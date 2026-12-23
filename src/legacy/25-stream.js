// Header reads are independent of the gallery's density queue.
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
async function streamRead(t, axis, pos, quality, signal) {
  const api = new window.VolumeAPI(local.key);
  for (let i = 0; ; i++) {
    const stamp = t.stamp;
    try {
      const res = await api.slice(
        { index: t.index, axis, pos, quality, stamp, radius: 0 },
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
    quality: quality()==="Original"?"float":"display",
    radius: 0,
    basis,
    w,
    h,
    count,
  };
  const id = JSON.stringify(spec);
  if (detailJob?.id === id) return detailJob.value;
  clearTimeout(detailJob?.timer);
  detailJob?.controller.abort();
  const job = (detailJob = { id, controller: new AbortController() });
  if (w * h * count > 16000000) {
    $("#galleryMessage").textContent =
      "Reduce Img to render this section";
    return;
  }
  $("#galleryMessage").textContent = "";
  job.timer = setTimeout(async () => {
    try {
      const res = await new window.VolumeAPI(local.key).slice(
        spec,
        job.controller.signal,
      );
      const { low, high } = JSON.parse(res.headers.get("X-Plane"));
      const img = new (spec.quality==="float"?Float32Array:Uint16Array)(await res.arrayBuffer());
      if (job !== detailJob || tomos[browsing] !== t) return;
      const scale = (high - low) / 65534;
      job.value = spec.quality==="float"?Float32Array.from(img,x=>(x-s.lo)*s.gain):Float32Array.from(img, (x) =>
        x === 65535 ? NaN : (low + x * scale - s.lo) * s.gain,
      );
      queueView();
    } catch (err) {
      if (job === detailJob) $("#galleryMessage").textContent = err.message;
    }
  }, 140);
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
      if (job === detailJob) $("#galleryMessage").textContent = e.message;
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
  viewXY.width = w;
  viewXY.height = h;
  const raw = new Float32Array(w * h);
  if(data instanceof Float32Array)prefetchOriginal(tomos[browsing],mode,s.position[viewPlanes[mode][2]])
  const m = data instanceof Float32Array?s.gain:((high - low) * s.gain) / 255,
    b = ((data instanceof Float32Array?0:low) - s.lo) * s.gain;
  for (let y = 0, p = 0; y < h; y++)
    for (let x = 0; x < w; x++) raw[p++] = data[(h - y - 1) * w + x] * m + b;
  reviewPixels(raw, new ImageData(w, h));
  return true;
}

// Native orthogonal browsing keeps just the three visible sections and an LRU.
function streamNavigate(index, saved=null) {
  const entry = tomos[index],
    s = entry.stack,
    dims = s.shape;
  const dialog = document.createElement("dialog");
  dialog.id = "fastNav";
  dialog.innerHTML = `<div class="fastTop"><b>Navigate · Stream</b><span></span><button id="fastGuides">Guides</button><button id="fastLevel">Lamella Leveling</button><button id="fastFull">Full analysis</button><button id="fastSave">Save project</button><button id="fastExit">Back</button></div><div class="fastViews"></div>
 <div class="fastBottom"><button id="fastPrev">← Previous</button><button id="fastNext">Next →</button><label>Contrast <input type="range" value="1" min=".25" max="4" step=".05"></label><output></output></div>`;
  document.body.append(dialog);
  const el = (q) => dialog.querySelector(q);
  let guides = saved?.guides!==false,
    seq = 0,
    timer,
    controller,
    loading = false;
  const canvases = viewPlanes.map(([i, j, k], a) => {
    const box = document.createElement("figure"),
      canvas = document.createElement("canvas"),
      title = document.createElement("figcaption");
    box.append(canvas, title);
    el(".fastViews").append(box);
    canvas.onpointerdown = (e) => {
      if (loading || e.button) return;
      const r = canvas.getBoundingClientRect();
      s.position[i] = clamp(
        Math.floor(((e.clientX - r.left) / r.width) * dims[i]),
        0,
        dims[i] - 1,
      );
      s.position[j] = clamp(
        Math.floor(((r.bottom - e.clientY) / r.height) * dims[j]),
        0,
        dims[j] - 1,
      );
      change();
    };
    canvas.onwheel = (e) => {
      e.preventDefault();
      s.position[k] = clamp(
        s.position[k] + Math.sign(e.deltaY) * (e.shiftKey ? 10 : 1),
        0,
        dims[k] - 1,
      );
      change();
      cineLook(entry,a,s.position[k],Math.sign(e.deltaY),dialog)
    };
    return { box, canvas, title, i, j, k, a };
  });
  function draw() {
    if (!dialog.open) return;
    for (const { box, canvas, title, i, j, k, a, frame } of canvases) {
      const pos = s.position[k];
      title.textContent =
        ["XY", "XZ", "YZ"][a] +
        " · " +
        axes[k] +
        " " +
        pos +
        " / " +
        (dims[k] - 1);
      if (!frame || frame.pos !== pos) {
        title.textContent += " · Loading";
        canvas.style.opacity = 0.35;
        continue;
      }
      const { w, h, data } = frame;
      canvas.style.opacity = 1;
      const scale = Math.min(
        (box.clientWidth - 2) / w,
        (box.clientHeight - 2) / h,
      );
      canvas.style.width = w * scale + "px";
      canvas.style.height = h * scale + "px";
      if(canvas.width!==w)canvas.width=w
      if(canvas.height!==h)canvas.height=h
      const g=canvas.getContext('2d'),contrast=+el("input").value
      if(canvas.lastFrame!==frame||canvas.gain!==contrast){
        const lut=new Uint32Array(256)
        for(let i=0;i<256;i++){
          const gray=Math.round(clamp(128+(i-128)*contrast,0,255))
          lut[i]=0xff000000|gray*0x010101
        }
        if(!canvas.image||canvas.image.width!==w||canvas.image.height!==h)canvas.image=new ImageData(w,h)
        const pixels=new Uint32Array(canvas.image.data.buffer)
        for(let y=0,p=0;y<h;y++){
          let source=(h-1-y)*w
          for(let x=0;x<w;x++)pixels[p++]=lut[data[source++]]
        }
        canvas.lastFrame=frame;canvas.gain=contrast
      }
      g.putImageData(canvas.image,0,0)
      if (guides) {
        g.fillStyle = "#69e2d79c";
        g.fillRect(s.position[i], 0, 1, h);
        g.fillRect(0, h - 1 - s.position[j], w, 1);
      }
    }
  }
  function change() {
    const token = ++seq;
    loading = true;
    draw();
    clearTimeout(timer);
    controller?.abort();
    controller = new AbortController();
    const signal = controller.signal;
    el("output").textContent =
      "XYZ " + s.position.join(" / ") + " · Click to locate · Scroll to slice";
    timer = setTimeout(async () => {
      try {
        const first=canvases[0]
        if(!first.frame){
          const frame=await getPlane(entry,0,s.position[first.k],signal)
          if(token!==seq)return
          first.frame=frame;loading=false;draw()
        }
        await Promise.all(
          canvases.map(async (c) => {
            if(signal.aborted)return
            if (c.frame?.pos === s.position[c.k]) return;
            const data = await getPlane(entry, c.a, s.position[c.k], signal);
            if (token === seq) {c.frame = data; loading=false; draw()}
          }),
        );
        if(token===seq)loading=false;
      } catch (e) {
        if (token === seq) {
          loading = false;
          el("output").textContent = e.message;
        }
      }
    }, 0);
  }
  dialog.ready=()=>canvases.every(c=>c.frame?.pos===s.position[c.k])
  dialog.present=(a,z,frame)=>{
    const c=canvases[a]
    s.position[c.k]=z
    c.frame=frame
    el('output').textContent='XYZ '+s.position.join(' / ')
    draw()
  }
  const controls=cineUI(dialog,dialog,entry)
  controls.sync()
  const resize = new ResizeObserver(draw);
  dialog.onclose = () => {
    cineStop()
    if(!dialog.fullOpen)lastStream={entry,saved:dialog.session(),position:s.position.slice()}
    seq++;
    controller?.abort();
    clearTimeout(timer);
    resize.disconnect();
    dialog.remove();
    if (gallery.open && tomos[browsing] === entry) queueView();
  };
  el("span").textContent = entry.name;
  el("input").oninput = draw;
  if(Number.isFinite(saved?.contrast))el("input").value=saved.contrast
  dialog.session=()=>({index,guides,contrast:+el("input").value})
  el("#fastSave").onclick=async()=>{
    if(projectBusy)return
    el("#fastSave").disabled=true
    el("output").textContent="Saving…"
    await projectTask(()=>writeProject(),true)
    el("output").textContent=$("#projectStatus").textContent
    el("#fastSave").disabled=false
  }
  const marks=document.createElement('select')
  function refill(){marks.replaceChildren(new Option('Bookmarks',''),...reviewOf(entry).marks.map((m,i)=>new Option(m.name,String(i))))}
  refill()
  marks.onchange=()=>{if(marks.value!==''){s.position=gridCursor(entry,reviewOf(entry).marks[+marks.value].meta.xyz);change();marks.value=''}}
  el('#fastExit').before(marks,deskButton('+ Bookmark',()=>{navMark(entry,s.position);refill()}))
  el("#fastExit").onclick = () => dialog.close();
  el("#fastGuides").onclick = () => {
    guides = !guides;
    draw();
  };
  el("#fastLevel").onclick = () => streamLevel(entry);
  el("#fastFull").textContent =
    "Full analysis · " +
    (entry.streamHeader.size / 2 ** 30).toFixed(2) +
    " GiB";
  el("#fastFull").title =
    "Download this volume for full Model, Segment, Slicer and export tools";
  if(originalJob(entry)){
    const job=originalJob(entry)
    el("#fastFull").textContent="Full analysis · Preloading…"
    job.ready.then(()=>{
      if(dialog.open)el("#fastFull").textContent=localDensity(entry)?"Full analysis · Ready":"Full analysis"
    })
  }
  el("#fastFull").onclick = () => {
    dialog.fullOpen=true
    dialog.close();
    navigateXY(index, true);
  };
  for (const [id, delta] of [
    ["#fastPrev", -1],
    ["#fastNext", 1],
  ]) {
    el(id).disabled = !tomos[index + delta]?.stack;
    if(tomos[index+delta]&&!tomos[index+delta].stack)warmTask?.then(()=>{
      if(dialog.open)el(id).disabled=!tomos[index+delta]?.stack;
    });
    el(id).onclick = () => {
      dialog.close();
      navigateXY(index + delta);
    };
  }
  dialog.onkeydown = (e) => {
    e.stopPropagation();
    if((e.ctrlKey||e.metaKey)&&e.code==="KeyS"){e.preventDefault();el("#fastSave").click()}
    if (e.ctrlKey && e.code === "KeyT") {
      e.preventDefault();
      el("#fastGuides").click();
    }
  };
  el('#fastLevel').before(deskButton('3D',()=>{
    cineStop();dialog.close();entry.selected=true;showXY(index);chooseView(3)
  }))
  dialog.showModal();
  resize.observe(el(".fastViews"));
  change();
}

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
    }catch(e){if(job===serverRay)$("#galleryMessage").textContent=e.message}
  },25);
  return false;
}
