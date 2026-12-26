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

