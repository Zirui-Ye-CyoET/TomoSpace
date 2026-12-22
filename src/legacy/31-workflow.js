// Sort the display without changing persisted indices or ongoing job references.
function orderedRows(container) {
  const nodes = [...container.children],
    byNode = new Map(nodes.map((el, i) => [el, tomos[i]]));
  return nodes
    .sort((a, b) => Number(a.style.order) - Number(b.style.order))
    .map((el) => byNode.get(el));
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
  '<summary>Advanced filters</summary><input id="libNot" placeholder="Exclude tags · NOT"><input id="libDepth" type="number" min="0" placeholder="Max Z depth · nm"><select id="libExtraSort"><option>Catalog order</option><option>Name</option><option>Newest</option><option>Oldest</option></select><output id="libStats"></output>';
$("#batchReport").before(libExtra);
libExtra.oninput = drawLibrary;
function filteredLibrary(list, q) {
  const filtered = list.filter((r) => {
    const tags = (r.tags || []).map((x) => x.toLowerCase());
    if (q.exclude?.some((tag) => tags.includes(tag.toLowerCase())))
      return false;
    if (q.maxDepth) {
      const s = r.review?.slab;
      const live = libLoaded(r),
        z = (live && startSpacing(live)?.[2]) || r.review?.pixelZ;
      if (
        !s ||
        s.method === "Check" ||
        !(z > 0) ||
        ((s.cuts[1] - s.cuts[0]) * z) / 10 > q.maxDepth
      )
        return false;
    }
    return true;
  });
  if (q.order === 1)
    filtered.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true }),
    );
  if (q.order > 1)
    filtered.sort(
      (a, b) =>
        (q.order === 2 ? -1 : 1) * String(a.date).localeCompare(String(b.date)),
    );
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
  '<input placeholder="Filter name or tag" id="gallerySearch"><select id="coverMode" aria-label="Thumbnail"><option>Project cover</option><option>Central slice</option><option>Auto best slice</option><option>Slab mean</option><option>Slab maximum</option><option>Latest snapshot</option><option>Last viewed Z</option></select><select id="gridSort"><option>Import order</option><option>Name</option><option>Project / date</option><option>Decision</option></select><select id="quickFilter"><option>All</option><option>Unreviewed</option><option>Keep</option><option>Revisit</option><option>Exclude</option></select>';
$("#gallerySelect").append(galleryTools);
function filterCards() {
  const q = $("#gallerySearch").value.trim().toLowerCase(),
    k = $("#quickFilter").value,
    sort = $("#gridSort").selectedIndex;
  const tiles = [...gridXY.children];
  for (const tile of tiles) {
    const t = tile.entry;
    tile.hidden =
      ![t.name, ...(t.tags || [])].join(" ").toLowerCase().includes(q) ||
      (k === "Unreviewed"
        ? !!t.review?.done
        : k !== "All" && t.review?.decision !== k);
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
  tiles.forEach((el, i) => (el.style.order = i));
}
for (const id of ["gallerySearch", "gridSort", "quickFilter"])
  $("#" + id).oninput = filterCards;
async function galleryCover(tile, z = null) {
  const t = tile.entry,
    canvas = tile.querySelector(".plate canvas");
  if (!canvas || !t.stack) return;
  const mode = z !== null ? 6 : $("#coverMode").selectedIndex,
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
        const frame = await streamRead(t, "proxy", null, "display", signal);
        prof = reviewProfile(frame);
        if (prof) t.qProfile = prof;
      }
      if (!r.slab && prof?.cuts) range = prof.cuts;
      if (prof?.spread) {
        const arr = prof.spread.slice(...range);
        pos = range[0] + arr.indexOf(Math.max(...arr));
      } else pos = Math.floor((range[0] + range[1]) / 2);
    }
    if (shot || (pos === null && ![3, 4].includes(mode))) {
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
        im = tmp.getContext("2d").getImageData(0, 0, tmp.width, tmp.height);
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
$("#coverMode").onchange = redrawCovers;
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
    $("#undoBatch").hidden = !lastBatch.length;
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
      $("#undoBatch").hidden = true;
      touchProject();
      showGallery();
    },
    "undoBatch",
  ),
);
$("#undoBatch").hidden = true;
const toneTools = document.createElement("details");
toneTools.id = "toneTools";
toneTools.innerHTML =
  '<summary>IMAGE PRESETS</summary><input placeholder="Preset name" maxlength="48"><select id="toneList"></select><select id="toneScope"><option>Current volume</option><option>Selected volumes</option><option>Entire session</option></select><label><input type="checkbox" id="toneRelative"> Auto percentiles per volume</label><div class="line"></div>';
$("#viewImage").after(toneTools);
let tonePresets = {};
try {
  tonePresets =
    JSON.parse(localStorage.getItem("tomospace.image81") || "{}") || {};
} catch {}
function toneList() {
  $("#toneList").replaceChildren(
    new Option("Current settings", ""),
    ...Object.keys(tonePresets).map((k) => new Option(k, k)),
  );
}
toneList();
toneTools.lastChild.append(
  deskButton("Save", () => {
    const key = toneTools.querySelector("input").value.trim();
    if (!key || key === "__proto__") return;
    tonePresets[key] = structuredClone(reviewTone());
    toneList();
    $("#toneList").value = key;
    try {
      localStorage.setItem("tomospace.image81", JSON.stringify(tonePresets));
    } catch {
      $("#rvStatus").textContent = "Preset available for this session only";
    }
  }),
  deskButton("Apply", () => {
    const scope = $("#toneScope").selectedIndex,
      source = tonePresets[$("#toneList").value] || reviewTone();
    for (const t of tomos)
      if (scope === 2 || (scope === 1 ? t.selected : t === tomos[browsing])) {
        const v = (reviewOf(t).image = structuredClone(source));
        delete v.relative;
        if ($("#toneRelative").checked) {
          v.black = 0;
          v.white = 255;
          v.relative = true;
        }
      }
    touchProject();
    initReviewImage();
    queueView();
  }),
);
const liveScale = document.createElement("span");
liveScale.id = "liveScale";
$("#reviewStage").append(liveScale);
function reviewScale() {
  liveScale.hidden = true;
  if (
    !gallery.open ||
    browsing < 0 ||
    !$("#summaryWorkspace").hidden ||
    viewMode === 3 ||
    !$("#rvScale").checked ||
    !tomos[browsing]?.stack ||
    !viewXY.width ||
    !viewXY.clientWidth ||
    (viewMode === 4 && !rvFrame)
  )
    return;
  const m = rvState(tomos[browsing]),
    total = m.unitsPerPixel * viewXY.width;
  if (!(total > 0)) return;
  const size = 10 ** Math.floor(Math.log10(total * 0.2)),
    length =
      +$("#rvLength").value ||
      [5, 2, 1].find((x) => x * size <= total * 0.2) * size;
  if (length >= total * 0.9) return;
  liveScale.textContent = +length.toPrecision(4) + " " + m.unit;
  liveScale.style.width = (length / total) * viewXY.clientWidth + "px";
  liveScale.hidden = false;
}
setInterval(reviewScale, 400);
