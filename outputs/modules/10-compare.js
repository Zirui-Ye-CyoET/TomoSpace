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
// Explicit choice scoped to the linked entry. Never change the source header on link.
async function maskChoice(file,t,h,root,batch={}) {
  if(!h.order||!root.order||String(h.order)!==String(root.order)||
     String(h.shape)!==String(root.shape)||!root.spacing.every(x=>Number.isFinite(x)&&x>0)||
     h.spacing.every((x,i)=>x>0&&Math.abs(x-root.spacing[i])<=.001))return null;
  const projectOverride=()=>({spacing:root.spacing.slice(),shape:h.shape.slice(),order:h.order.slice(),disk:h.spacing.slice()});
  const aligned=()=>{
    const fixed=calibratedHeader(h,projectOverride())
    return fixed.origin?.length===3&&fixed.origin.every((x,i)=>Math.abs(x-root.origin?.[i])<=1e-4)
  }
  if(batch.all&&aligned())return projectOverride()
  const dialog=document.createElement('dialog');
  dialog.style.cssText='max-width:450px;padding:22px;color:var(--ink);background:var(--panel,#18222d)';
  dialog.innerHTML='<strong>Mask calibration mismatch</strong><p></p><select><option value="project">Use original spacing in project only</option><option value="keep">Keep mismatch · compare only</option></select><p>Check alignment independently. Spacing does not correct origin or orientation.</p><button>Cancel link</button> <button class="on">Apply</button>';
  const sel=dialog.querySelector('select');
  if(batch.multiple&&aligned()){
    const all=deskButton("Apply all",()=>dialog.close("all"))
    all.id="maskApplyAll"
    dialog.append(all)
    const hint=document.createElement("p")
    hint.textContent="Apply all uses each matched original's spacing for compatible masks in this batch only. Files stay unchanged."
    dialog.append(hint)
    sel.onchange=()=>all.disabled=sel.value!=='project'
  }
  if(libraryDesktop&&local?.desktop!==false&&file.index!=null&&t.index!=null&&file.index!==t.index)
    sel.add(new Option('Write original mask header (backup)','write'));
  dialog.querySelector('p').textContent=file.name+' → '+t.name+' · '+h.shape.join(' × ')+' · mask '+h.spacing.join(' / ')+' → '+root.spacing.join(' / ')+' Å';
  document.body.append(dialog);
  const action=await new Promise(resolve=>{
    dialog.onclose=()=>resolve(dialog.returnValue);
    const [cancel,apply]=dialog.querySelectorAll('button');
    cancel.onclick=()=>dialog.close('');
    apply.onclick=()=>dialog.close(sel.value);
    dialog.showModal();
  });
  dialog.remove();
  if(!action||!auxDialog.open||!listedGrid(t))throw Error('Link cancelled');
  if(action==='keep')return null;
  if(action==='write'){
    if(!confirm('Write spacing to the original mask '+file.name+' now? This also affects other projects.'))throw Error('Write cancelled');
    const info=await catalogCall('sync_mask_spacing',{index:file.index,source:t.index,stamp:file.stamp,sourceStamp:t.stamp,confirmed:true});
    file.stamp=info.stamp;
    for(const k of ['digest','contentHash','streamHeader','digestStamp'])delete file[k];
    Object.assign(h,await compareHeader(file));
    return null;
  }
  if(action==="all")batch.all=true;
  return projectOverride();
}
function calibratedHeader(h,c){
  if(!c)return h;
  if(String(h.shape)!==String(c.shape)||String(h.order)!==String(c.order)||
     String(h.spacing)!==String(c.disk)||!c.spacing.every(x=>Number.isFinite(x)&&x>0))
    throw Error('Mask changed. Relink and confirm calibration.');
  const origin=h.headerBytes?Science.origin(new DataView(h.headerBytes),h.le,h.order,c.spacing):h.origin;
  return {...h,spacing:c.spacing.slice(),origin};
}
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
      const pending = [],batch={multiple:draft.filter(x=>x.kind.selectedIndex===1&&x.parent.selectedIndex>0).length>1};
      for (const { file, kind, parent } of draft) {
        const t = rows[parent.selectedIndex - 1];
        if (!t) continue;
        if (!listedGrid(t)) throw Error("Project changed");
        note.textContent = task.state = "Checking " + file.name;
        const raw=await compareHeader(file),root=await compareHeader(t);
        const override=kind.selectedIndex===1?await maskChoice(file,t,raw,root,batch):null;
        const h=calibratedHeader(raw,override);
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
          shape: h.shape, override,
          relative:
            String(h.order)!==String(root.order)||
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
        family(root).delete("aux:"+entry.name);
        auxSessions.set(entry, file);
      }
      touchProject();
      cleanRefresh();
      auxDialog.close();
      globalThis.AnnotationUI?.schedule();
      $("#batchNote").textContent =
        pending.length +
        " linked · "+pending.filter(x=>x.entry.override).length+" calibrated · "+pending.filter(x=>x.entry.relative).length+" compare only" +
        (pending.some((x) => !x.entry.ref) ? " · session only" : "");
      if (gridXY) for (const tile of gridXY.children) if (tile.entry) versionPicker(tile, tile.entry);
      if(gallery.open&&!gridXY.hidden&&$("#coverMode").selectedIndex>=7)redrawCovers()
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
  return calibratedHeader(await diskCompareHeader(t),t.maskOverride);
}
async function diskCompareHeader(t) {
  if (t.streamHeader) return t.streamHeader;
  const h = await inspectInput(t);
  if (h) return h;
  const f = await middleFile(t),
    buf = await f.slice(0, 1024).arrayBuffer();
  const view = new DataView(buf),
    info = Science.parseHeader(view, f.size);
  return {
    ...info,headerBytes:buf,
    origin: Science.origin(view, info.le, info.order, info.spacing),
  };
}
async function openAuxiliary(a) {
  const src=await rawAuxiliary(a);
  if(!a.override)return src;
  const entry={...src,maskOverride:a.override};
  await compareHeader(entry);
  return entry;
}
async function rawAuxiliary(a) {
  if (auxSessions.has(a)) return auxSessions.get(a);
  if (!a.ref || !/^[0-9a-f]{64}$/.test(a.ref))
    throw Error("Relink this map in Start");
  const t = JSON.parse(await postLocal("/project/resolve", a.ref));
  if (!t) throw Error("Map missing · relink in Start");
  const freshHash = await fingerprint(t);
  const sameContent = a.contentHash && t.contentHash && a.contentHash === t.contentHash;
  const sameFile = t.name === a.name || (t.label && (t.label === a.name || t.label.endsWith("/" + a.name)));
  if (freshHash !== a.hash) {
    if (sameContent || (sameFile&&!a.override)) {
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
    if(!aux){
      globalThis.Studio98?.compareTone(t,c)
      if(!linked)globalThis.Studio98?.overlay(t,c.getContext('2d'),mode,pos,[0,0,c.width,c.height])
    }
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
      returnToVolume();
    },
    "libNavigate",
  ),
);


// Both projections address the same model point arrays, including across classes.
for(const id of ['startNone','galleryNone','linkMask']){
  $('#'+id).after(deskButton('Links…',()=>manageLinks(id==='linkMask'&&currentTomo?sourceGrid(currentTomo):null),id+'Links'))
}
