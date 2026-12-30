// Cross-editor history shares chronological ordering without copying image bytes.
const annRedo = new WeakMap();
function annBranch() {
  annRedo.delete(logbook || modHistory);
}
function annotationStep(redo) {
  if (annDraft) {
    annCancel();
    modUpdate();
    return;
  }

  if (segPreview || drag || segBusy || polygonDraft) return;
  if (!modOn && modSource !== volume) {
    if (logbook) jump7(logbook.pos + (redo ? 1 : -1));
    return;
  }
  const stack = annRedo.get(logbook || modHistory) || [];
  const image = logbook?.entries[logbook.pos],
    prior = modSource === volume ? modHistory.at(-1) : null;
  if (redo) {
    const next = stack.at(-1);
    if (!next || next.rev !== sequence) return;
    stack.pop();
    if (next.model) {
      stepModel(true);
      if (modHistory.length) modHistory.at(-1).stamp = next.stamp;
    } else jump7(logbook.pos + 1);
  } else {
    const model =
      prior && (!image || !logbook.pos || (prior.stamp || 0) >= image.stamp);
    if (!model && !logbook?.pos) return;
    if (stack.at(-1)?.rev !== sequence) stack.length = 0;
    stack.push({
      model: !!model,
      rev: sequence,
      stamp: model ? prior.stamp : image.stamp,
    });
    annRedo.set(logbook || modHistory, stack);
    if (model) stepModel(false);
    else jump7(logbook.pos - 1);
  }
  if (modOn) modUpdate();
  touchProject();
}
function sphereStrokes(centers, radius, erase, note) {
  const strokes = [],
    s = metric(),
    spacing = s.every((x) => x > 0) ? s.map((v) => v / s[0]) : [1, 1, 1];
  let bytes = 0;
  for (const p of centers)
    Runtime.spherePlanes(p, radius, spacing, viewBox(), (mask, z, box) => {
      const stroke = planeStroke(mask, [0, 1, 2], z, box, note);
      if (stroke) {
        bytes += stroke.bits.length;
        if (bytes > 32000000 || strokes.length >= 100000)
          throw Error("Select fewer particles or a smaller radius.");
        stroke.erase = erase;
        strokes.push(stroke);
      }
    });
  return strokes;
}
function ballStroke(s) {
  const [i, j, k] = s.a,
    points = [];
  for (const [x, y] of s.points) {
    const q = [];
    q[i] = x - 0.5;
    q[j] = y - 0.5;
    q[k] = s.center;
    const prev = points.at(-1);
    if (prev) {
      const steps = Math.ceil(
        Math.hypot(x - 0.5 - prev[i], y - 0.5 - prev[j]) /
          Math.max(0.5, s.radius / 2),
      );
      for (let t = 1; t < steps; t++)
        points.push(q.map((v, a) => prev[a] + ((v - prev[a]) * t) / steps));
    }
    points.push(q);
  }
  try {
    const out = sphereStrokes(
      points,
      s.radius,
      s.erase,
      s.erase ? "Erase ball" : "Ball brush",
    );
    if (!out.length) return;
    s.layer.strokes = s.layer.strokes.concat(out);
    paintChange(() => s.layer.strokes.splice(-out.length));
  } catch (err) {
    segMsg(err.message);
    render();
  }
}
function newDerivedLayer(name, strokes, origin) {
  if (!strokes.length || layers.length >= 512)
    throw Error("Empty mask or label limit reached.");
  const prev = activeLayer;
  const layer = {
    uid: Runtime.annotationId(),
    name: name.slice(0, 48),
    group: selectionPath,
    serial: layers.length + 1,
    color: obj?.color || "#5ceace",
    strokes,
    origin,
  };
  layers.push(layer);
  activeLayer = layer;
  $("#paintTint").checked = true;
  paintChange(() => {
    layers.splice(layers.indexOf(layer), 1);
    activeLayer = prev;
  });
  touchProject();
  if (modOn) {
    $("#annLayers").open = true;
    modUpdate();
  }
}
$("#annToMask").onclick = () => {
  try {
    const centers = obj.items.map((a) => a[0]);
    newDerivedLayer(
      obj.name + " · spheres",
      sphereStrokes(centers, obj.size, false, "Particle approximation"),
      { object: obj.uid, ids: obj.records.map((r) => r.uid), radius: obj.size },
    );
    modelStatus.textContent =
      "Created approximate mask · " + centers.length + " centers";
  } catch (e) {
    modelStatus.textContent = e.message;
  }
};
let annProposal;
function clearCenters() {
  annProposal = null;
  $("#annAccept").hidden = $("#annReject").hidden = true;
  $("#annMsg").textContent = "";
}
$("#annReject").onclick = clearCenters;
$("#annCenters").onclick = () => {
  clearCenters();
  try {
    if (
      !activeLayer?.strokes.length ||
      segBusy ||
      segPreview ||
      ball ||
      polygonDraft
    )
      throw Error("Finish a label first.");
    const box = viewBox().map((a) => a.slice());
    for (let k = 0; k < 3; k++) {
      const strokes = activeLayer.strokes;
      box[0][k] = Math.max(
        box[0][k],
        strokes.reduce((n, s) => Math.min(n, s.lo[k]), Infinity),
      );
      box[1][k] = Math.min(
        box[1][k],
        strokes.reduce((n, s) => Math.max(n, s.hi[k]), -Infinity),
      );
    }
    const dims = lengths(box);
    if (dims.some((n) => n <= 0) || dims.reduce((n, v) => n * v, 1) > 16000000)
      throw Error("Crop around the label (up to 16M voxels).");
    const points = Runtime.components(
      selectionGrid(...box, dims),
      dims,
      box[0],
      Math.max(1, $("#annMin").valueAsNumber || 1),
    );
    if (!points.length) throw Error("No matching components.");
    annProposal = {
      points,
      volume,
      layer: activeLayer,
      revision: paintRevision,
      box: String(viewBox()),
    };
    $("#annMsg").textContent =
      points.length +
      " candidate centers · " +
      points
        .slice(0, 3)
        .map((r) => r.point.map((x) => +x.toFixed(1)).join(", "))
        .join(" / ");
    $("#annAccept").hidden = $("#annReject").hidden = false;
  } catch (e) {
    $("#annMsg").textContent = e.message;
  }
};
$("#annAccept").onclick = () => {
  const proposal = annProposal;
  clearCenters();
  if (
    !proposal ||
    proposal.volume !== volume ||
    proposal.layer !== activeLayer ||
    proposal.revision !== paintRevision ||
    proposal.box !== String(viewBox())
  )
    return segMsg("Label changed. Preview again.");
  const o = Runtime.identify(
    demoObject(
      activeLayer.name + " centers",
      0,
      activeLayer.color,
      5,
      proposal.points.map((r) => [r.point]),
    ),
  );
  o.originLabel = activeLayer.uid ??= Runtime.annotationId();
  o.records.forEach((r, i) => {
    r.qc = "Uncertain";
    r.voxels = proposal.points[i].count;
  });
  modelMode(true);
  if (!modOn) return;
  modRemember();
  objects.push(o);
  o.expanded = true;
  modChoose(o, 0);
  touchProject();
};
function syncLabelTools() {
  const other = $("#annOther"),
    sel = $("#annZ"),
    axis = imageView.a[2];
  const key = JSON.stringify([
    paintRevision,
    axis,
    layers.indexOf(activeLayer),
  ]);
  if (key === sel.dataset.key) return;
  sel.dataset.key = key;
  other.replaceChildren(
    ...layers.flatMap((m, i) =>
      m === activeLayer ? [] : [new Option(m.name, i)],
    ),
  );
  const planes = new Map();
  for (const s of activeLayer?.strokes || [])
    if (s.a[2] === axis && !s.erase)
      planes.set(
        s.center ?? s.lo[axis],
        s.note?.startsWith("Interpolate") ? "Suggested" : "Marked",
      );
  sel.replaceChildren(
    ...[...planes]
      .sort(([a], [b]) => a - b)
      .map(([z, label]) => new Option(axes[axis] + " " + z + " · " + label, z)),
  );
  $("#annJump").disabled = !planes.size;
}
$("#annJump").onclick = () =>
  setSlice(imageView.a[2], Number($("#annZ").value));
$("#segExtent").onchange = () => segTools();
$("#annOp").addEventListener("change",()=>$("#islandLabel").hidden=$("#annOp").value!=="Remove islands");
$("#annRun").onclick = async () => {
  if (
    !segActive ||
    !activeLayer ||
    segPreview ||
    segBusy ||
    ball ||
    polygonDraft
  )
    return;
  const op = $("#annOp").value,
    other = layers[$("#annOther").value],
    otherNeeded = ["Intersection", "Union", "Subtract"].includes(op);
  const range = [$("#annLow").valueAsNumber, $("#annHigh").valueAsNumber],
    box = copy(viewBox()),
    m = activeLayer,
    version = paintRevision;
  const out = [],
    halo = ["Open", "Close"].includes(op) ? 2 : 1;
  if (otherNeeded && !other) return segMsg("Choose another label.");
  if (
    op === "Density range" &&
    (!range.every(Number.isFinite) || range[0] > range[1])
  )
    return segMsg("Check density limits.");
  segBusy = true;
  segTools();
  try {
    let bytes = 0,
      count = 0;
    const islands=["Keep largest","Remove islands"].includes(op);
    const minimum=$("#islandSize").valueAsNumber;
    if(op==="Remove islands"&&(!Number.isSafeInteger(minimum)||minimum<1))throw Error("Enter a positive minimum size.");
    if(islands){
      const [w,h]=lengths(box),c=LabGeometry.components(box,metric())
      for(const [lo,hi] of LabGeometry.slabs(box)){
        segMsg("Analyzing components · plane "+lo[2])
        await new Promise(resolve=>setTimeout(resolve,0))
        if(!segActive||activeLayer!==m||version!==paintRevision||String(box)!==String(viewBox()))throw Error("Preview canceled.")
        const v=selectionGrid(lo,hi,lengths([lo,hi]),m)
        for(let z=lo[2],i=0;z<hi[2];z++,i+=w*h)c.add(v.subarray(i,i+w*h),z)
      }
      const {runs,items}=c.finish()
      const keep=new Set((op==="Keep largest"?items.slice(0,1):items.filter(x=>x.n>=minimum)).map(x=>x.id))
      const mask=new Uint8Array(w*h)
      for(let i=0;i<runs.length;){
        const z=runs[i].z
        let changed=false
        mask.fill(0)
        while(i<runs.length&&runs[i].z===z){
          const r=runs[i++],j=(r.y-box[0][1])*w-box[0][0]
          if(!keep.has(r.id)){mask.fill(1,j+r.a,j+r.b);changed=true}
        }
        if(changed){
          const s=planeStroke(mask,[0,1,2],z,box,op)
          s.erase=true;out.push(s);bytes+=s.bits.length
          if(bytes>96000000||out.length>30000)throw Error("Preview too large. Crop or isolate an instance.")
        }
      }
    }else for (const [a,b] of Runtime.maskTiles(box)) {
      if (count++ % 4 === 0) {
        segMsg("Preview · block " + count);
        await new Promise((r) => setTimeout(r, 0));
        if (
          !segActive ||
          activeLayer !== m ||
          version !== paintRevision ||
          String(box) !== String(viewBox())
        ) {
          segMsg("Preview canceled.");
          return;
        }
      }
      const lo = a.map((x, k) => Math.max(box[0][k], x - halo)),
        hi = b.map((x, k) => Math.min(box[1][k], x + halo)),
        size = lengths([lo, hi]);
      const before = selectionGrid(lo, hi, size, m),
        after = op === "Density range"
            ? null
            : Runtime.refineMask(
                before,
                size,
                op,
                otherNeeded ? selectionGrid(lo, hi, size, other) : null,
              );
      const [w, h] = lengths([a, b]);
      let density;
      if(!after && volume.streaming){
        const source=volume;
        density=await window.fetchSubvolume(currentTomo,a[0],b[0],a[1],b[1],a[2],b[2]);
        if(!density||source!==volume||version!==paintRevision||!segActive||activeLayer!==m||String(box)!==String(viewBox()))
          throw Error("Density preview interrupted. Retry.");
      }
      for (let z = a[2]; z < b[2]; z++) {
        const delta = [new Uint8Array(w * h), new Uint8Array(w * h)];
        let changed = false;
        for (let y = a[1]; y < b[1]; y++)
          for (let x = a[0]; x < b[0]; x++) {
            const index =
              x - lo[0] + size[0] * (y - lo[1] + size[1] * (z - lo[2]));
            let next;
            if (after) next = after[index];
            else {
              const [sx, sy, sz] = volume.stride,
                value = density?density.data[x-a[0]+w*(y-a[1]+h*(z-a[2]))]:voxel(volume, x * sx + y * sy + z * sz);
              next = Number(value >= range[0] && value <= range[1]);
            }
            if (next === before[index]) continue;
            changed = true;
            delta[next][x - a[0] + w * (y - a[1])] = 1;
          }
        if (changed)
          delta.forEach((mask, index) => {
            const s = planeStroke(mask, [0, 1, 2], z, [a, b], op);
            if (s) {
              s.erase = !index;
              out.push(s);
              bytes += s.bits.length;
            }
          });
        if (out.length > 30000 || bytes > 32000000)
          throw Error("Preview too large. Use a smaller crop.");
      }
    }
    if (!out.length) return segMsg("No change.");
    segPreview = { m, out };
    paintRevision++;
    segMsg(op + " · inspect before applying.");
    render();
  } catch (e) {
    segMsg(e.message);
  } finally {
    segBusy = false;
    segTools();
  }
};

