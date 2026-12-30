// Drafts never enter a saved model or an undo snapshot.
let annDraft = null,
  annCursor = null,
  annWarning = "",
  annFrame = 0;
function annCancel() {
  annSuggestion = null;
  annDraft = annCursor = null;
  annWarning = "";
}
function placeParticle(p) {
  annSuggestion = null;
  const o = Runtime.identify(obj);
  if(globalThis.AnnotationUI?.intercept(o,p))return;
  if (o.paired && !annDraft) {
    adding = true;
    annDraft = { o, volume, tail: p };
    annCursor = null;
    annWarning = "";
    modUpdate();
    return;
  }
  const tail = o.paired ? annDraft?.tail : null;
  if (tail) {
    try {
      if (!annDraft.head) Runtime.direction(tail, p);
    } catch (e) {
      modelStatus.textContent = e.message;
      return;
    }
  }
  if (tail && o.full && !annDraft.head) {
    annDraft.head = p;
    annCursor = null;
    modUpdate();
    return;
  }
  const side = annDraft?.head ? p : null,
    head = annDraft?.head || p;
  if (side)
    try {
      Runtime.relFrame({ tail, head, side }, [1, 1, 1]);
    } catch (e) {
      modelStatus.textContent = e.message;
      return;
    }
  const center = tail ? Runtime.midpoint(tail, head) : p;
  annCancel();
  if(globalThis.AnnotationUI?.overlaps(o,center)){modUpdate();return}
  const limit = $("#annDistance").valueAsNumber;
  if (
    limit > 0 &&
    o.items.some(([q],i) => !o.records[i]?.excluded && Math.hypot(...q.map((x, i) => x - center[i])) < limit)
  )
    annWarning = "Nearby particle · check overlap";
  modRemember();
  instance = appendInstance(o);
  o.items[instance].push(center);
  const r = Runtime.identify(o).records[instance];
  if (tail) Object.assign(r, { tail, head, side });
  modVertex = center;
  objectSelected = false;
  drawingModel = false;
  modReveal();
}
function drawAnnotation(v, g) {
  if (!$("#annAxis").checked && !annDraft && !annSuggestion) return;
  function marker(tail, head, color, selected, draft) {
    const [x, y, z] = modProject(v, tail),
      [u, w, d] = head ? modProject(v, head) : [x, y, z];
    if (
      !selected &&
      !draft &&
      Math.min(Math.abs(z), Math.abs(d)) > 1 &&
      z * d > 0
    )
      return;
    g.save();
    if(draft){
      g.setLineDash([4,3]);
      g.beginPath();g.moveTo(x,y);g.lineTo(u,w);
      ParticleInk.stroke(g,color,1.2);
      g.setLineDash([]);
      g.beginPath();g.arc(x,y,3,0,Math.PI*2);ParticleInk.stroke(g,color,1.2);
    }
    if(head)ParticleInk.chevron(g,draft?u:x,draft?w:y,draft?0:5,u-x,w-y,d-z,color);
    g.restore();
  }
  if (annSuggestion)
    marker(annSuggestion.tail, annSuggestion.head, "#ffb565", true, true);
  if (annDraft && annDraft.volume === volume) {
    marker(annDraft.tail, annDraft.head || annCursor, "#ffcf69", true, true);
    if (annDraft.head)
      marker(
        Runtime.midpoint(annDraft.tail, annDraft.head),
        annCursor,
        "#ff8795",
        true,
        true,
      );
  }
  if (
    $("#annAxis").checked && $("#relPanel").open && !globalThis.staStyle?.hide(obj?.records?.[instance]) &&
    obj?.shown &&
    !obj.type &&
    obj.records?.[instance]?.head
  ) {
    try {
      const { center: p, frame } = relPose(
        obj.records[instance],
        obj.items[instance][0],
      );
      frame.forEach((a, i) =>
        marker(
          p,
          p.map((v, k) => v + a[k] * 8),
          SliceHUD.axes[i],
          true,
          false,
        ),
      );
    } catch {}
  }
}
for (const v of [...views.filter((v) => v.a), oblique])
  v.c.addEventListener("pointermove", (e) => {
    if (
      !modOn ||
      !annDraft ||
      drag ||
      e.buttons ||
      (v === oblique && (!v.screen || v.rotate))
    )
      return;
    const base = v === oblique ? v.center : P,
      [x, y] = modProject(v, base),
      diff = modDelta(v, e.offsetX - x, e.offsetY - y);
    annCursor = base.map((n, k) => n + diff[k]);
    if (!annFrame)
      annFrame = requestAnimationFrame(() => {
        annFrame = 0;
        if (modOn && annDraft) modPaint();
      });
  });
function annThumb(p, [i, j, k], title, frame = null, scale = null) {
  const c = document.createElement("canvas"),
    n = (c.width = c.height = 80),
    g = c.getContext("2d");
  const s = scale ?? Math.max(16, 2 * obj.size) / 40;
  function paintOverlay() {
    g.fillStyle = "#8af8dc";
    g.font = "bold 11px monospace";
    g.fillText(title, 3, 12);
    for (const sign of [-1, 1]) {
      g.fillRect(40 + sign * 5, 40, sign * 5, 1);
      g.fillRect(40, 40 + sign * 5, 1, sign * 5);
    }
  }
  function paintFrom(reader) {
    const q = p.map(Math.round),
      data = g.createImageData(n, n);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        if (frame) {
          for (let a = 0; a < 3; a++)
            q[a] = Math.round(
              p[a] + s * ((x - 40) * frame[i][a] + (40 - y) * frame[j][a]),
            );
        } else {
          q[i] = Math.round(p[i] + (x - 40) * s);
          q[j] = Math.round(p[j] + (y - 40) * s);
        }
        const off = 4 * (x + y * n);
        if (q.some((a, ax) => a < 0 || a >= D[ax])) continue;
        const val = reader(q[0], q[1], q[2]);
        const value = grayFor(Number.isFinite(val) ? val : 0);
        data.data.fill(value, off, off + 3);
        data.data[off + 3] = 255;
      }
    g.putImageData(data, 0, 0);
    paintOverlay();
  }
  if (volume) {
    paintFrom((x, y, z) =>
      voxel(volume, x * volume.stride[0] + y * volume.stride[1] + z * volume.stride[2]),
    );
    if (volume.streaming && currentTomo && currentTomo.index != null && typeof window.fetchSubvolume === "function") {
      const half = Math.ceil(42*s*(frame?Math.max(...[0,1,2].map(k=>Math.abs(frame[i][k])+Math.abs(frame[j][k]))):1)) + 2;
      const x0 = Math.max(0, Math.floor(p[0] - half)), x1 = Math.min(D[0], Math.ceil(p[0] + half));
      const y0 = Math.max(0, Math.floor(p[1] - half)), y1 = Math.min(D[1], Math.ceil(p[1] + half));
      const z0 = Math.max(0, Math.floor(p[2] - half)), z1 = Math.min(D[2], Math.ceil(p[2] + half));
      const tomoSnap = currentTomo;
      window.fetchSubvolume(volume.entry || tomoSnap, x0, x1, y0, y1, z0, z1).then((box) => {
        if (!box || currentTomo !== tomoSnap || !c.isConnected) return;
        paintFrom((x, y, z) => {
          const ix = x - box.x0, iy = y - box.y0, iz = z - box.z0;
          if (ix < 0 || ix >= box.nx || iy < 0 || iy >= box.ny || iz < 0 || iz >= box.nz) return NaN;
          return box.data[ix + box.nx * (iy + box.ny * iz)];
        });
      });
    }
  } else {
    paintOverlay();
  }
  return c;
}
function annotationPanel() {
  if (obj?.type===0) refreshReviewMaps();
  if (
    annDraft &&
    (annDraft.o !== obj ||
      annDraft.volume !== volume ||
      !adding ||
      !obj?.shown ||
      obj.locked)
  )
    annCancel();
  $("#annLayers").hidden = !volume || !layers.length;
  $("#annList").replaceChildren(
    ...layers.map((layer) => {
      layer.uid ??= Runtime.annotationId();
      const b = document.createElement("button");
      b.textContent = layer.name;
      b.classList.toggle("on", layer === activeLayer);
      b.onclick = () => {
        annCancel();
        activeLayer = layer;
        selectionPath = layer.group;
        $("#paintTint").checked = true;
        paintRevision++;
        paintList();
        modUpdate();
      };
      return b;
    }),
  );
  syncSpatial();
  $("#annPanel").hidden = !obj || !!obj.type;
  if (!obj || obj.type) return;
  const r = Runtime.identify(obj).records[instance],
    p = obj.items[instance]?.[0];
  $("#annMode").value = obj.paired ? (obj.full ? "full" : "pair") : "center";
  for(const [i,b] of [...$("#pickModes").children].entries()){b.classList.toggle("on",i===$("#annMode").selectedIndex);b.disabled=obj.locked}
  $("#pickDiameter").disabled=obj.locked||!nmPerVoxel();$("#pickDiameter").value=nmPerVoxel()?+(2*obj.size*nmPerVoxel()).toPrecision(7):"";
  $("#modAdd").textContent = annDraft
    ? annDraft.head
      ? "Pick +X"
      : "Pick head"
    : obj.paired
      ? "Pick tail"
      : "+ Pick";
  $("#annPick").textContent = annDraft
    ? annDraft.head
      ? "Pick +X"
      : "Pick head"
    : obj.paired
      ? "Pick tail"
      : "Pick center";
  $("#annPick").disabled = obj.locked || !obj.shown;
  $("#annCancel").hidden = !annDraft;
  $("#annFlip").disabled = !selectedEntries().some(
    ({ o, i }) => !o.locked && o.shown && o.records[i]?.tail,
  );
  const part = $("#annPart");
  if (part.dataset.id !== r?.uid) part.value = "center";
  part.dataset.id = r?.uid || "";
  part.hidden = !r?.tail;
  part.lastElementChild.disabled = !r?.side;
  if ($("#relPanel").open) relInspect();
  $("#annReview").disabled = !obj.items.length;
  $("#annToMask").disabled = !volume || !obj.items.length || oblique.on;
  const xyz = (p) => p.map((n) => +n.toFixed(2)).join("  ");
  const detail = annDraft
    ? "Tail   " +
      xyz(annDraft.tail) +
      (annDraft.head
        ? "\nPlace off-axis +X point"
        : "\nChange slice or place head")
    : r?.head
      ? "Tail   " +
        xyz(r.tail) +
        "\nCenter " +
        xyz(p) +
        "\nHead   " +
        xyz(r.head) +
        "\nLength " +
        (metric().every((x) => x > 0)
          ? (Runtime.direction(r.tail, r.head, metric()).length / 10).toFixed(
              2,
            ) + " nm"
          : Runtime.direction(r.tail, r.head).length.toFixed(2) + " vox")
      : p
        ? "Center " + xyz(p) + " · Unknown orientation"
        : "";
  $("#annDetails").textContent = [detail, annWarning]
    .filter(Boolean)
    .join("\n");
  $("#annThumbs").replaceChildren(
    ...(volume && p
      ? [
          annThumb(p, [0, 1, 2], "XY"),
          annThumb(p, [0, 2, 1], "XZ"),
          annThumb(p, [1, 2, 0], "YZ"),
        ]
      : []),
  );
  annCount();
}
function annCount() {
  const rows = obj.records.filter(
    (r) => !r.excluded && (!$("#annAccepted").checked || r.qc === "Accepted"),
  );
  const n = rows.filter((r) => r.tail).length;
  $("#annCounts").textContent =
    rows.length +
    " total · " +
    n +
    " directed · " +
    (rows.length - n) +
    " undirected";
  $("#annExport").disabled = !rows.length || !!annDraft;
}
$("#annAccepted").onchange = annCount;
$("#annPick").onclick = () => $("#modAdd").click();
$("#annMode").onchange = (e) => {
  e.target.blur();
  annCancel();
  obj.full = e.target.value === "full";
  obj.paired = e.target.value !== "center";
  changedModel();
  $("#modAdd").click();
};
$("#annAxis").onchange = modPaint;
$("#annCancel").onclick = () => {
  annCancel();
  modUpdate();
};
$("#annFlip").onclick = () => {
  const rows = selectedEntries().filter(
    ({ o, i }) => !o.locked && o.shown && o.records[i].tail,
  );
  if (!rows.length) return;
  modRemember();
  for (const { o, i } of rows) {
    const r = o.records[i];
    Object.assign(r,ScientificIO.flipRecord(r));
  }
  modUpdate();
};
let reviewPage = 0;
const reviewSet = new Set();
function renderPicks() {
  const filter = $("#annFilter").value;
  const list = obj.records
    .map((r, i) => i)
    .filter(
      (i) => filter === "All" || (obj.records[i].qc || "Unrated") === filter,
    );
  const end = Math.max(0, Math.ceil(list.length / 30) - 1);
  reviewPage = clamp(reviewPage, 0, end);
  $("#annPage").textContent =
    reviewPage + 1 + " / " + (end + 1) + " · " + list.length;
  $("#annNext").disabled = reviewPage === end;
  $("#annPrev").disabled = !reviewPage;
  $("#annGrid").replaceChildren(
    ...list.slice(reviewPage * 30, reviewPage * 30 + 30).map((i) => {
      const b = document.createElement("button"),
        r = obj.records[i];
      b.dataset.item = i;
      b.classList.toggle("on", reviewSet.has(i));
      b.append(
        annThumb(obj.items[i][0], [0, 1, 2], r.tail ? "Axis" : "XY"),
        document.createTextNode(obj.names[i] + " · " + (r.qc || "Unrated")),
      );
      b.onclick = () => {
        if (b.classList.toggle("on")) reviewSet.add(i);
        else reviewSet.delete(i);
      };
      b.ondblclick = () => {
        $("#annDialog").close();
        modChoose(obj, i);
      };
      return b;
    }),
  );
  $("#annRatings")
    .querySelectorAll("button")
    .forEach((b) => (b.disabled = obj.locked));
}
$("#annReview").onclick = () => {
  annCancel();
  annotationPanel();
  reviewSet.clear();
  reviewPage = 0;
  $("#annFilter").value = "All";
  renderPicks();
  $("#annDialog").showModal();
};
$("#annClose").onclick = () => $("#annDialog").close();
$("#annFilter").onchange = () => {
  reviewPage = 0;
  reviewSet.clear();
  renderPicks();
};
$("#annAll").onclick = () =>
  $("#annGrid")
    .querySelectorAll("button:not(.on)")
    .forEach((b) => b.click());
for (const [id, step] of [
  ["annNext", 1],
  ["annPrev", -1],
])
  $("#" + id).onclick = () => {
    reviewSet.clear();
    reviewPage += step;
    renderPicks();
  };
$("#annRatings").onclick = (e) => {
  if (!reviewSet.size || obj.locked || e.target.tagName !== "BUTTON") return;
  modRemember();
  for (const i of reviewSet)
    obj.records[i].qc =
      e.target.textContent === "Unrated" ? "" : e.target.textContent;
  reviewSet.clear();
  renderPicks();
  modelUI();
};
async function particleBundle(o, accepted, random) {
  if(!Workspace99.live(o))throw Error('Select the active particle set.')
  if(!accepted&&Workspace99.audit([o]).rejected&&!confirm('Include rejected reviews in this bundle?'))throw Error('Export cancelled.')
  const { rows, directed, motl, axes, coords } = Runtime.particleTables(
    o,
    metric(),
    accepted,
    random, $("#legacyMOTL").checked,
  );
  const zip = roiArchive("Particles/"),
    files = new Map();
  const add = (key, text) => files.set(key, new Blob([text + "\n"]));
  const mod = (name, pts, type = 0) =>
    files.set(
      name + ".mod",
      encodeMod([demoObject(name, type, o.color, type ? 2 : o.size, pts)],$("#modHalf").checked),
    );
  add("coordinates.csv", coords);
  mod("all_centers", [rows.map((r) => r.center)]);
  if (directed.length) {
    mod(
      "pairs",
      directed.map((r) => [r.head, r.tail]),
      1,
    );
    for (const key of ["head", "center", "tail"])
      mod(key === "center" ? "centroid" : key, [directed.map((r) => r[key])]);
    add("pairs_InitMOTL.csv", motl);
    add("pairs_RotAxes.csv", axes);
  }
  add(
    "manifest.json",
    JSON.stringify(
      {
        version: 1,
        source: source(),
        object: o.name,
        objectId: o.uid,
        dimensions: D,
        spacing: metric(),
        offset: volume?.offsetXYZ,
        coordinates: $("#modHalf").checked?"IMOD XY +0.5":"point2model XYZ",
        reference: $("#legacyMOTL").checked?"Y":"Z",
        axis: "head minus tail in voxel coordinates",
        roll: random ? "random radians" : "stored frame or zero",
        rows,
      },
      null,
      2,
    ),
  );
  for (const [name, blob] of files) await zip.add(name, blob);
  return zip.finish();
}
$("#annExport").onclick = async () => {
  const b = $("#annExport"),
    name = modelStem() + "_particles.zip",
    src = volume,
    dir = directoryKey,
    target = chosen;
  b.disabled = true;
  try {
    const file = await particleBundle(
      obj,
      $("#annAccepted").checked,
      $("#annRoll").checked,
    );
    if (volume !== src || dir !== directoryKey || target !== chosen)
      throw Error("Workspace changed. Retry export.");
    if (chosen || serverActive())
      modelStatus.textContent =
        "Saved · Model/" + (await saveLocal(name, file, "Model"));
    else {
      downloadBlob(name, file);
      modelStatus.textContent = name;
    }
  } catch (e) {
    modelStatus.textContent = e.message;
  } finally {
    if (obj && !obj.type) annCount();
    else b.disabled = false;
  }
};


// Hover compares identities from the existing hit test, never changes selection.
for(const v of [...views.filter(v=>v.a),oblique]){
  let raf=0;
  const mark=a=>{
    if(v.hoverPick===a)return;
    v.hoverPick=a;
    if(modOn){
      if(v===oblique){if(oblique.on&&v.raw)paintSlicer(true)}
      else if(!oblique.on)queueRender(1<<views.indexOf(v));
    }
  };
  v.c.addEventListener('pointermove',e=>{
    cancelAnimationFrame(raf);
    if(!modOn||drag||annDraft||e.buttons||guidesHidden())return mark(null);
    raf=requestAnimationFrame(()=>{
      if(!modOn||drag||!(v===oblique?v.screen:v.transform))return;
      const hit=modHit(v,e.offsetX,e.offsetY);
      mark(hit?hit.o.items[hit.n]:null);
    });
  });
  v.c.addEventListener('pointerleave',()=>{cancelAnimationFrame(raf);mark(null)});
}
