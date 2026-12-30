// One logical Gallery row, independent image histories for each sampling grid.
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
      calibration: aux.override?.spacing.slice() || (root.calibration ? root.calibration.slice() : null),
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
          appState.project.busy ||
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
        next.selected = t.selected; next.inGallery=t.inGallery;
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
        qualityControls();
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
    appState.project.busy ||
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
    if (typeof libraryDialog !== "undefined" && libraryDialog?.open && typeof refreshLibrary === "function") {
      try { await refreshLibrary(); } catch {}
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
    const history = appState.project.deletionHistory(directoryKey);
    const undoFn = async () => {
      if (warming) {
        warmAbort.abort();
        await warmTask;
      }
      if(history !== appState.project.deletionHistory(directoryKey)) return;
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
      qualityControls();
      touchProject();
      startMessage.textContent = "Restored " + gone.length + " tomogram" + (gone.length > 1 ? "s" : "");
    };
    startMessage.textContent = gone.length + " removed from list · Ctrl+Z to undo · Files kept";
    rememberSessionRemoval("start", gone, undoFn);
  } catch (err) {
    startMessage.textContent = err.message;
  } finally {
    applyingStart = false;
  }
}


async function removeGallerySelected() {
  if (
    !projectAllowed() ||
    appState.project.busy ||
    applyingStart ||
    importPending ||
    mdocBusy ||
    opening
  )
    return;
  const gone = tomos.filter((t) => t.selected && tomoLane(t) === "active");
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
      const idx = tomos.indexOf(t);
      if (idx >= 0) tomos.splice(idx, 1);
      changes.delete(t);
      startSelection.delete(t);
      for (const x of family(t).values()) discardOriginal(x);
    }
    applyingStart = false;
    galleryAnchor = null;
    startAnchor = null;
    gridXY.replaceChildren();
    listTomos();
    if (tomos.length) showGallery();
    else openStart();
    if (typeof libraryDialog !== "undefined" && libraryDialog?.open && typeof refreshLibrary === "function") {
      try { await refreshLibrary(); } catch {}
    }
    touchProject();
    qualityControls();
    const history = appState.project.deletionHistory(directoryKey);
    const undoFn = async () => {
      if (warming) {
        warmAbort.abort();
        await warmTask;
      }
      if (history !== appState.project.deletionHistory(directoryKey)) return;
      for (const t of gone) {
        if (!tomos.includes(t)) {
          tomos.splice(Math.min(snapshot.indexOf(t), tomos.length), 0, t);
        }
        t.selected = true;
        if (drafts.has(t)) changes.set(t, drafts.get(t));
      }
      listTomos();
      showGallery();
      qualityControls();
      touchProject();
      if ($("#batchNote")) $("#batchNote").textContent = "Restored " + gone.length + " tomogram" + (gone.length > 1 ? "s" : "");
    };
    if ($("#batchNote")) $("#batchNote").textContent = gone.length + " removed · Ctrl+Z to undo · Files kept";
    rememberSessionRemoval("gallery", gone, undoFn);
  } catch (err) {
    if ($("#batchNote")) $("#batchNote").textContent = err.message;
  } finally {
    applyingStart = false;
  }
}
if ($("#galleryDelete")) $("#galleryDelete").onclick = () => removeGallerySelected();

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


// Start and Gallery share one session-local command history. Library is project scoped.
function rememberSessionRemoval(page, rows, undo) {
  const h=appState.project.deletionHistory(directoryKey)
  if(!h.replaying) h.redo=[]
  appState.project.rememberDeletion(directoryKey,'start',{page,rows,undo})
}
async function sessionHistory(redo){
  const h=appState.project.deletionHistory(directoryKey)
  if(h.replaying||applyingStart||opening||appState.project.busy||importPending||mdocBusy)return
  const stack=redo?(h.redo??=[]):h.start
  const cmd=stack.at(-1)
  if(!cmd)return
  h.replaying=true
  try{
    if(!redo){
      await cmd.undo()
      if(h.start.at(-1)===cmd){stack.pop();(h.redo??=[]).push(cmd)}
    }else{
      const rows=cmd.rows.map(t=>tomos.find(x=>sourceGrid(x)===sourceGrid(t)))
      if(rows.some(x=>!x)){stack.length=0;return}
      const old=h.start.at(-1)
      startSelection.clear()
      for(const t of rows)startSelection.add(t)
      await removeStartRows()
      if(old!==h.start.at(-1)){stack.pop();if(cmd.page==='gallery'&&tomos.length)showGallery()}
    }
  }finally{h.replaying=false}
}

// Detach references only. The original grid owns the link lists.
function manageLinks(only=null) {
  const dialog=deskDialog('manageLinks','Linked volumes',
    '<p>Unlink removes the reference from this session. Files stay on disk. Switch active versions to Original in Gallery first.</p><div class="linkRows"></div><output></output>')
  const list=dialog.querySelector('.linkRows'), status=dialog.querySelector('output')
  const history=[], owner=appState.project.id, dir=directoryKey
  const valid=root=>owner===appState.project.id&&dir===directoryKey&&listedGrid(root)&&!appState.project.busy&&!applyingStart&&!switching&&!opening
  const refresh=root=>{
    touchProject()
    for(const tile of gridXY.children)if(tile.entry&&sourceGrid(tile.entry)===root)versionPicker(tile,tile.entry)
    if(currentTomo&&sourceGrid(currentTomo)===root)$('#maskManager').onchange?.()
    cleanRefresh()
    globalThis.AnnotationUI?.schedule()
    draw()
  }
  const undo=deskButton('Undo unlink',()=>{
    const last=history.at(-1)
    if(!last||!valid(last.root)||last.group.includes(last.item))return
    history.pop()
    last.group.splice(last.idx,0,last.item)
    if(last.cache)family(last.root).set(last.key,last.cache)
    status.textContent='Restored '+last.name
    refresh(last.root)
  })
  dialog.append(undo)
  function draw(){
    list.replaceChildren()
    undo.disabled=!history.length
    for(const t of tomos){
      const root=sourceGrid(t)
      if(only&&only!==root)continue
      for(const group of [root.auxiliary,root.leveling?.files,root.derivatives]){
        for(const item of group||[]){
          const aux=group===root.auxiliary, name=aux?item.name:gridName(item)
          const key=aux?'aux:'+name:name
          const active=x=>x&&sourceGrid(x)===root&&(aux?x.auxVariant?.name===name:versionId(x)===name)
          const row=document.createElement('div')
          row.style.cssText='display:flex;gap:12px;justify-content:space-between;align-items:center;padding:7px;border-bottom:1px solid #46525e;overflow-wrap:anywhere'
          const label=document.createElement('span')
          label.textContent=root.name+' · '+(aux?item.kind:group===root.derivatives?'Derived':'Leveled')+' · '+name
          const button=deskButton('Unlink',()=>{
            if(!valid(root)||!group.includes(item))return
            if(active(t)||active(currentTomo)){status.textContent='Switch this volume to Original in Gallery first.';return}
            if(!confirm('Unlink '+name+' from '+root.name+'? Save version-specific work separately first. Files will not be deleted.'))return
            const idx=group.indexOf(item)
            history.push({root,group,item,idx,name,key,cache:family(root).get(key)})
            group.splice(idx,1)
            family(root).delete(key)
            if(item.kind==='Mask'&&currentTomo&&sourceGrid(currentTomo)===root){
              resetMask();render()
            }
            status.textContent='Unlinked '+name
            refresh(root)
          })
          row.append(label,button);list.append(row)
        }
      }
    }
    if(!list.children.length)list.textContent='No linked volumes.'
  }
  draw()
  dialog.onclose=()=>dialog.remove()
  dialog.showModal()
}
