// Workspace catalog. The SQLite index stores review summaries, not density or image buffers.
const libraryDialog = $("#library"),
  libraryDesktop = !!(local && !local.remote);
const catalogRoots = new WeakMap(),
  recordQueue = new Map();
let pendingRecordSave = Promise.resolve(),
  recordTimer, catalogRetry,
  libraryError = "";
function catalogCall(action, data) {
  const run=()=>postLocal("/library/" + action, JSON.stringify(data)).then(JSON.parse);return ["spacing","restore","relink","register"].includes(action)?monitorRun("Library · "+action+(data.index!=null?" · "+(tomos.find(t=>t.index===data.index)?.name||data.index):""),run):run();
}
function libraryNotice(text, error = false) {
  $("#libNote").textContent = text;
  $("#libNote").classList.toggle("bad", error);
}
function attachRecord(t, r) {
  t.library = { id: r.id, project: r.project, date: r.date };
  catalogRoots.set(t, directoryKey);
}
async function registerSources(entries, assignment = {}, restore = false) {
  if (!libraryDesktop) return;
  const rows = entries.filter(
    (t) => t.index != null && catalogRoots.get(t) !== directoryKey,
  );
  if (!rows.length) return;
  try {
    const result = await catalogCall("register", {
      items: rows.map((t) => ({
        index: t.index,
        ...assignment,
        hint: t.library,
      })),
    });
    rows.forEach((t, i) => {
      const r = result[i];
      attachRecord(t, r);
      if (assignment.project)
        for (const live of tomos)
          if (
            live.library?.id === r.id &&
            catalogRoots.get(live) === directoryKey
          )
            attachRecord(live, r);
      if (!restore && !t.review && r.review)
        t.review = { marks: [], shots: [], ...r.review };
      t.tags ??= r.tags || [];
      if (!restore && r.alias && t.name === t.originalName) t.name = r.alias;
    });
  } catch (err) {
    libraryError = "Library: " + err.message;
    $("#status").textContent = libraryError;
    if (assignment.project) throw err;
  }
}
function syncRecord(t) {
  if (!t?.library || catalogRoots.get(t) !== directoryKey) return;
  const { grade, quality, ice, decision, thicknessRating, note, slab, done } =
    t.review || {};
  recordQueue.set(t.library.id, {
    id: t.library.id,
    alias: t.name,
    tags: t.tags || [],
    review: {
      pixelZ:startSpacing(sourceGrid(t))?.[2],grade,
      quality,
      ice,
      decision,
      thicknessRating,
      note,
      slab:t.variant?t.originalGrid.review?.slab:slab,
      done,
    },
  });
  clearTimeout(recordTimer);
  recordTimer = setTimeout(
    () => flushRecords().catch((e) => ($("#rvStatus").textContent = e.message)),
    250,
  );
}
async function flushRecords() {
  clearTimeout(recordTimer);
  if (recordQueue.size) {
    const batch = [...recordQueue.values()],
      key = directoryKey;
    recordQueue.clear();
    pendingRecordSave = pendingRecordSave
      .catch(() => {})
      .then(async () => {
        if (key !== directoryKey)
          throw Error("Workspace changed before library sync");
        try {
          await catalogCall("update", { items: batch });
          if(offline){offline=false;setDestination()}
          if(libraryError==="QC pending · retrying connection"){
            libraryError="";
            $("#rvStatus").textContent="Library synced";
          }
        } catch (err) {
          for (const item of batch)
            if (!recordQueue.has(item.id)) recordQueue.set(item.id, item);
          if(offline && key===directoryKey){
            libraryError="QC pending · retrying connection";
            clearTimeout(catalogRetry);
            catalogRetry=setTimeout(()=>{
              if(key===directoryKey && recordQueue.size)
                flushRecords().catch(()=>{$("#rvStatus").textContent=libraryError});
            },5000);
          }
          throw err;
        }
      });
  }
  await pendingRecordSave;
}
$("#rvTags").oninput = (e) => {
  const t = tomos[browsing];
  if (!t) return;
  t.tags = Runtime.parseTags(e.target.value);
  touchProject();
  syncRecord(t);
};
$("#rvTags").onkeydown = (e) => {
  e.stopPropagation();
  if (e.key === "Enter") e.target.blur();
};
const libQ = [...qcChoices, ["grade", "Grade", ["Good", "Medium", "Bad"]]];
for (const [key, title, options] of libQ) {
  const select = document.createElement("select");
  select.dataset.q = key;
  select.ariaLabel = title;
  select.title = title;
  select.add(new Option(title + " · All", ""));
  for (const name of options) select.add(new Option(name, name));
  select.add(new Option("Unrated", "—"));
  select.onchange = drawLibrary;
  $("#libQC").append(select);
}
let folderNames=[],importTarget=null;
let libRows = [],
  libShown = [],
  libProject = "",
  libDate = "",
  libSelection = new Set();
const libLoaded = (r) =>
  tomos.find(
    (t) => t.library?.id === r.id && catalogRoots.get(t) === directoryKey,
  ) || r.live;
function libNode(type, text, klass = "") {
  const el = document.createElement(type);
  el.textContent = text;
  el.className = klass;
  return el;
}
function drawGroups() {
  const tree = $("#libGroups"),
    names = $("#libNames");
  tree.replaceChildren();
  names.replaceChildren();
  function button(label, n, project = "", date = "") {
    const b = libNode("button", "", date ? "day" : "");
    b.append(libNode("span", label), libNode("span", n));
    b.classList.toggle("active", project === libProject && date === libDate);
    b.onclick = () => {
      libProject = project;
      libDate = date;
      if (project) $("#libName").value = project;
      $("#libFolderName").value=project;
      if(!date)$("#libDay").value="";
      if (date)
        $("#libDay").value = date.replace(/^(....)(..)(..)$/, "$1-$2-$3");
      drawLibrary();
    };
    tree.append(b);
  }
  button("All projects", libRows.length);
  $("#folderTools").hidden=libSnapshot||!libraryDesktop;
  $("#renameFolder").disabled=$("#folderStart").disabled=!libProject||!folderNames.includes(libProject);
  const dateField=$("#folderDate");
  dateField.hidden=$("#renameDate").hidden=!libDate;
  if(dateField.dataset.day!==libDate){
    dateField.dataset.day=libDate;
    dateField.value=libDate.replace(/^(....)(..)(..)$/, "$1-$2-$3");
  }
  const groups = new Map((libSnapshot?[]:folderNames).map(name=>[name,new Map()]));
  for (const r of libRows) {
    if (!groups.has(r.project)) groups.set(r.project, new Map());
    const dates = groups.get(r.project);
    dates.set(r.date, (dates.get(r.date) || 0) + 1);
  }
  for (const [project, dates] of [...groups].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    names.append(new Option(project, project));
    button(
      project,
      [...dates.values()].reduce((a, b) => a + b, 0),
      project,
    );
    if (!libProject || project === libProject)
      for (const [day, n] of [...dates].sort().reverse())
        button(day, n, project, day);
  }
}
function libControls() {
  const n = libSelection.size;
  $("#libAll").disabled = !libShown.length;
  $("#libAll").checked = !!n && n === libShown.length;
  $("#libAll").indeterminate = n > 0 && n < libShown.length;
  $("#libCount").textContent =
    libShown.length + " of " + libRows.length + " volumes · " + n + " selected";
  for (const id of ["libMove", "libTagAdd", "libTagRemove", "libRepair"])
    $("#" + id).disabled =
      libSnapshot ||
      !n ||
      (!libraryDesktop && ["libMove", "libRepair"].includes(id));
  for (const id of ["libView", "libLoad", "libCsv"])
    $("#" + id).disabled = !libShown.length || (libSnapshot && id !== "libCsv");
}
function drawLibrary() {
  const query = {
    project: libProject,
    date: libDate,
    text: $("#libSearch").value.trim(),
    tags: Runtime.parseTags($("#libFilter").value),
    any: $("#libLogic").value === "some",
    status: $("#libStatus").value,
    qc: Object.fromEntries(
      [...$("#libQC").children].map((s) => [s.dataset.q, s.value]),
    ),
  };
  query.scope = $("#smartScope").value;
  query.exclude=Runtime.parseTags($("#libNot").value)
  query.maxDepth=+$("#libDepth").value
  query.order=$("#libExtraSort").selectedIndex
  smartPredicate = query;
  libShown = filteredLibrary(smartRows(query),query);
  thumbEpoch++;thumbObserver.disconnect();thumbQueue=[];
  renderBatches();
  libSelection = new Set(
    libShown.filter((r) => libSelection.has(r.id)).map((r) => r.id),
  );
  drawGroups();
  const chips = $("#libChips");
  chips.replaceChildren();
  for (const tag of Runtime.parseTags(
    libRows
      .filter((r) => !libProject || r.project === libProject)
      .flatMap((r) => r.tags || [])
      .join(","),
  )) {
    const active = query.tags.some(
      (t) => t.toLowerCase() === tag.toLowerCase(),
    );
    const b = libNode("button", tag, active ? "on" : "");
    b.onclick = () => {
      $("#libFilter").value = (
        active
          ? query.tags.filter((t) => t.toLowerCase() !== tag.toLowerCase())
          : [...query.tags, tag]
      ).join(", ");
      drawLibrary();
    };
    chips.append(b);
  }
  const body = $("#libRows");
  body.replaceChildren();
  for (const r of libShown) {
    const tr = document.createElement("tr"),
      check = document.createElement("input"),
      qc = r.review || {};
    check.type = "checkbox";
    check.checked = libSelection.has(r.id);
    check.ariaLabel = "Select " + r.name;
    tr.dataset.picked = check.checked;
    check.onchange = () => {
      if (check.checked) libSelection.add(r.id);
      else libSelection.delete(r.id);
      tr.dataset.picked = check.checked;
      libControls();
    };
    tr.onclick = (e) => {
      if (e.target !== check) check.click();
    };
    const td = libNode("td", "");
    td.append(check);
    const name = libNode("td", (qc.done ? "✓ " : "") + (r.alias || r.name));
    smartCells(r,td,name);
    name.title = r.label || r.name;
    name.append(libNode("small", r.project));
    const lev=libLoaded(r)?.leveling;
    if(lev){
      const derived=libNode("details","")
      derived.append(libNode("summary","Virtual level · "+lev.files.length+" derived"))
      derived.onclick=e=>e.stopPropagation()
      for(const file of lev.files){
        const item=libNode("small",file.path+" · "+file.transform)
        item.style.cssText="display:block;overflow-wrap:anywhere;white-space:normal;user-select:text"
        derived.append(item)
      }
      name.append(derived)
    }
    tr.append(td, name, libNode("td", r.date));
    for (const [key] of libQ) {
      const v = qc[key] || "—";
      tr.append(
        libNode(
          "td",
          v,
          ["Keep", "Satisfactory", "Good", "Not visible"].includes(v)
            ? "ok"
            : ["Exclude", "Bad", "Severe", "Unsatisfactory"].includes(v)
              ? "warn"
              : "",
        ),
      );
    }
    const tags = libNode("td", (r.tags || []).join(" · ") || "—");
    tags.append(libNode("small", qc.note || ""));
    tags.title = qc.note || "";
    const status = libNode(
      "td",
      r.status === "Ready" ? r.kind : r.status,
      r.status !== "Ready" ? "warn" : "",
    );
    status.title = r.link || r.label || "";
    tr.append(tags, status);
    body.append(tr);
  }
  $("#libBreakdown").textContent = [
    ["Done", (r) => r.review?.done],
    ["Keep", (r) => r.review?.decision === "Keep"],
    ["Revisit", (r) => r.review?.decision === "Revisit"],
    ["Missing", (r) => r.status !== "Ready" && r.status !== "Snapshot"],
  ]
    .map(([s, f]) => s + " " + libShown.filter(f).length)
    .join("   ·   ") + (libShown.length ? " · "+Math.round(100*libShown.filter(r=>r.review?.done).length/libShown.length)+"% complete" : "");
  $("#libEmpty").textContent = libShown.length
    ? ""
    : libRows.length
      ? "No matches. Try clearing filters."
      : "Choose a project and date, then link MRC files. Originals stay in place.";
  libControls();
}
let libSnapshot = false;
function snapshotMode(on) {
  libSnapshot = on;
  $("#libSmart").hidden=$("#libMaintenance").hidden=on||!libraryDesktop;
  if(on)$("#smartScope").value="";
  for (const id of [
    "libAdd",
    "libFolder",
    "libPin",
    "libName",
    "libDay",
    "libTags",
  ])
    $("#" + id).disabled = on || !libraryDesktop;
  $("#libRefresh").textContent = on ? "Back to library" : "Refresh";
}
async function refreshLibrary() {
  snapshotMode(false);
  $("#libRoot").textContent = libraryDesktop
    ? local.path + " / Library"
    : "Session data · use desktop launcher to create links";
  await flushRecords();
  if(libraryDesktop)await loadSmart();
  folderNames=libraryDesktop?await catalogCall("folders",{}):[];
  libRows = libraryDesktop ? await catalogCall("list", {}) : [];
  const byId = new Map(libRows.map((r) => [r.id, r]));
  tomos.forEach((t, i) => {
    const record =
      catalogRoots.get(t) === directoryKey && byId.get(t.library?.id);
    if (record) {
      attachRecord(t,record)
      record.review = t.review || record.review;
      record.tags = t.tags || record.tags;
      record.alias = t.name;
      return;
    }
    libRows.push({
      live: t,
      id: "local-" + i,
      name: t.name,
      date: t.library?.date || "—",
      project: t.library?.project || "Session",
      tags: t.tags,
      review: t.review,
      kind: "Session",
      status: "Ready",
    });
  });
  if (
    !(folderNames.includes(libProject)&&!libDate)&&!libRows.some(
      (r) => r.project === libProject && (!libDate || r.date === libDate),
    )
  )
    libProject = libDate = "";
  drawLibrary();
}
function libRun(fn) {
  return async () => {
    if (libraryDialog.inert) return;
    libraryDialog.inert = true;
    try {
      await fn();
    } catch (err) {
      libraryNotice(err.message, true);
    } finally {
      libraryDialog.inert = false;
    }
  };
}
$("#galleryLibrary").onclick = $("#openLibrary").onclick = libRun(async () => {
  if (switching || projectBusy || applyingStart) return;
  if (gallery.open && browsing >= 0) rvFlush();
  $("#libFolderName").value=libProject;
  libraryDialog.showModal();
  $("#libAdd").disabled = $("#libFolder").disabled = !libraryDesktop;
  $("#libName").value =
    libProject || $("#libName").value || appState.project.name || "Inbox";
  libraryNotice(
    libraryError ||
      "Select rows or review all filtered results. Blank date uses path or file date.",
    !!libraryError,
  );
  await refreshLibrary();
});
$("#libClose").onclick = () => libraryDialog.close();
$("#libRefresh").onclick = libRun(async () => {
  await refreshLibrary();
  libraryNotice("Workspace loaded.");
});
$("#libPin").onclick = libRun(async () => {
  await catalogCall("pin", {});
  libraryNotice("Pinned for next startup · " + local.path);
});
$("#libTsp").onclick = () => {
  if(local?.desktop!==false)return $("#libTspFile").click()
  window.pickServerProject(local,local.path,item=>libRun(async()=>{
    const {source}=await window.openServerProject(local,item)
    await showSnapshotQC(source,item.name)
  })())
};
$("#libTspFile").onchange = libRun(async () => {
  const input = $("#libTspFile"),
    file = input.files[0];
  input.value = "";
  if (!file) return;
  await showSnapshotQC(file,file.name)
});
async function showSnapshotQC(file,filename){
  const { doc, name } = await decodeTsp(file);
  const rows = doc.entries.map((t, i) => ({
    id: "snapshot-" + i,
    name: t.name,
    project: t.library?.project || name,
    date: t.library?.date || "—",
    review: t.review,
    tags: t.tags || [],
    kind: "TSP",
    status: "Snapshot",
  }));
  snapshotMode(true);
  libRows = rows;
  clearLibrary();
  $("#libRoot").textContent = filename + " · QC snapshot";
  libraryNotice(
    "Read only · no MRC reads. Use Project → Open to restore for editing.",
  );
}
$("#libFolder").onclick = libRun(async () => {
  await flushRecords();
  const previous = directoryKey;
  await browse();
  if (previous === directoryKey) return;
  await registerSources(tomos);
  await refreshLibrary();
});
$("#libAll").onchange = (e) => {
  libSelection = new Set(e.target.checked ? libShown.map((r) => r.id) : []);
  drawLibrary();
};
for (const id of ["libFilter", "libSearch", "libLogic", "libStatus"])
  $("#" + id).oninput = drawLibrary;
function clearLibrary() {
  $("#libNot").value=$("#libDepth").value=""
  $("#libExtraSort").selectedIndex=0
  $("#smartScope").value=$("#smartName").value="";
  libProject = libDate = "";
  for (const id of ["libFilter", "libSearch", "libStatus"])
    $("#" + id).value = "";
  for (const s of $("#libQC").children) s.value = "";
  libSelection.clear();
  drawLibrary();
}
$("#libClear").onclick = clearLibrary;
function assignment() {
  const project = $("#libName").value.trim(),
    date = VolumeAPI.isoDate($("#libDay").value).replaceAll("-", "");
  if (!project) throw Error("Enter a project name");
  return { project, date };
}
$("#libAdd").onclick = libRun(async () => {
  const target = assignment(),
    files = JSON.parse(await postLocal("/pick/volumes", ""));
  if (!files.length) return;
  await registerSources(files, target);
  clearLibrary();
  libProject = target.project;
  libDate = target.date;
  libSelection = new Set(files.map((t) => t.library.id));
  await refreshLibrary();
  libraryNotice(
    "Indexed " + files.length + " sources. Select Review to load densities.",
  );
});
function targets(all = false) {
  const rows = libShown.filter(
    (r) => libSelection.has(r.id) || (all && !libSelection.size),
  );
  if (!rows.length) throw Error("Select at least one row");
  return rows;
}
for (const [id, action] of [
  ["libMove", "move"],
  ["libRepair", "repair"],
])
  $("#" + id).onclick = libRun(async () => {
    const rows = targets(),
      group = action === "move" ? assignment() : {};
    if (rows.some((r) => r.live))
      throw Error("Use desktop Open MRC for persistent links");
    const result = await catalogCall(action, {
      items: rows.map((r) => ({ id: r.id, ...group })),
    });
    result.forEach((r, i) => {
      const t = libLoaded(rows[i]);
      if (t) attachRecord(t, r);
    });
    if (action === "move") {
      libProject = group.project;
      libDate = group.date;
    }
    touchProject();
    await refreshLibrary();
    libraryNotice("Updated " + rows.length + " links.");
  });
for (const [id, remove] of [
  ["libTagAdd", false],
  ["libTagRemove", true],
])
  $("#" + id).onclick = libRun(async () => {
    const rows = targets(),
      tags = Runtime.parseTags($("#libTags").value);
    if (!tags.length) throw Error("Enter tags first");
    const drop = new Set(tags.map((t) => t.toLowerCase()));
    const edits = rows.map((r) => ({
      id: r.id,
      tags: remove
        ? (r.tags || []).filter((x) => !drop.has(x.toLowerCase()))
        : Runtime.parseTags([...(r.tags || []), ...tags].join(",")),
    }));
    const saved = edits.filter((_, i) => !rows[i].live);
    if (saved.length) await catalogCall("update", { items: saved });
    rows.forEach((r, i) => {
      r.tags = edits[i].tags;
      const t = libLoaded(r);
      if (t) t.tags = r.tags;
    });
    if (browsing >= 0)
      $("#rvTags").value = (tomos[browsing].tags || []).join(", ");
    touchProject();
    drawLibrary();
    libraryNotice("Tagged " + rows.length + " volumes.");
  });
async function loadLibrary(review) {
  const fromStart=gallery.open&&!$("#startPage").hidden;
  const rows = targets(true);
  if (rows.some((r) => r.status !== "Ready"))
    throw Error(
      "Offline or missing link. Reconnect the drive or repair first.",
    );
  if (applyingStart || changes.size || binEdited)
    throw Error("Confirm or reset Start edits first.");
  const missing = rows.filter((r) => !libLoaded(r));
  const open = missing.length
    ? await catalogCall("open", { items: missing.map((r) => ({ id: r.id })) })
    : [];
  if (warming) {
    warmAbort.abort();
    await warmTask;
  }
  for (const r of open) {
    const t = {
      name: r.alias || r.name,
      originalName: r.name,
      index: r.index,
      label: r.label,
      tags: r.tags || [],
      review: { marks: [], shots: [], ...r.review },
    };
    attachRecord(t, r);
    tomos.push(t);
  }
  const selected = new Set(rows.map(libLoaded));
  if(libraryDesktop)await catalogCall("update",{items:rows.filter(r=>!r.live).map(r=>({id:r.id,visit:true}))});
  tomos.forEach((t) => (t.selected = selected.has(t)));
  listTomos();
  touchProject();
  libraryDialog.close();
  showGallery();
  if(fromStart&&!review)openStart();
  syncGallerySelection();
  if (review) {
    await warmTask;
    if (gallery.open && browsing < 0 && chosenViews().length)
      showXY(chosenViews()[0]);
  }
}
$("#libLoad").onclick = libRun(() => loadLibrary(false));
$("#libView").onclick = libRun(() => loadLibrary(true));
$("#libCsv").onclick = libRun(() => {
  const rows = targets(true);
  const csv = [
    [
      "Project",
      "Date",
      "Tomogram",
      ...libQ.map((x) => x[1]),
      "Done",
      "Tags",
      "Notes",
      "Path",
      "Link",
      "Status",
    ],
    ...rows.map((r) => [
      r.project,
      r.date,
      r.alias || r.name,
      ...libQ.map(([key]) => r.review?.[key]),
      !!r.review?.done,
      (r.tags || []).join("; "),
      r.review?.note,
      r.label,
      r.link,
      r.status,
    ]),
  ];
  downloadBlob(
    "TomoSpace-QC.csv",
    new Blob(["\uFEFF", csv.map(Runtime.csvRecord).join("\r\n")], {
      type: "text/csv;charset=utf-8",
    }),
  );
});

function useDiskHeader(t, info) {
  const cached = originalJob(t);
  t.stamp = info.stamp;
  if(t.streamHeader)t.streamHeader.spacing=info.spacing.slice();
  delete t.digest;
  delete t.digestStamp;
  delete t.contentHash;
  delete t.calibration;
  if (t.state) t.state.spacing = info.spacing.slice();
  if (t.cover) t.cover.spacing = info.spacing.slice();
  const bytes = Uint8Array.from(info.header.match(/../g), (s) =>
    parseInt(s, 16),
  );
  if (cached) {
    (cached.previousStamps ??= new Set()).add(cached.stamp);
    cached.stamp=info.stamp;
    cached.header={stamp:info.stamp,spacing:info.spacing,bytes};
    if(cached.file)cached.file=calibratedFile(cached.file,cached.header);
  }
  for (const v of new Set([cached?.volume,t.stack?.full, t === currentTomo ? volume : null])) {
    if (!v) continue;
    v.spacing = info.spacing.slice();
    v.disk = info.spacing.slice();
    v.sessionCalibration = false;
    v.header = new DataView(bytes.buffer);
    if (v.file instanceof Blob)
      v.file = new File([bytes, v.file.slice(1024)], v.file.name, {
        lastModified: +info.stamp.split(",")[1],
      });
  }
  const draft = changes.get(t);
  if (draft) {
    delete draft.spacing;
    delete draft.disk;
  }
  if (mdocs.length) t.mdoc = matchMdoc(t);
  if (t.mdoc) delete t.mdoc.spacing;
  if (t === currentTomo) {
    showVoxel();
    $("#status").textContent = "Mode " + volume.mode + " · File header";
    render();
  }
}
async function commitHeader(restore) {
  const note = $("#diskNote"),
    selected = [...startSelection];
  if (!selected.length || applyingStart || projectBusy) return;
  if(selected.some(t=>t.variant)){note.textContent="Select Original in Gallery before editing the source header.";return}
  const spacing = setupAxes.map(
    (input) => ($("#setupLink").checked ? setupAxes[0] : input).valueAsNumber,
  );
  note.classList.remove("bad");
  if (
    !restore &&
    !spacing.every((x) => Number.isFinite(x) && x > 0 && x < 1e9)
  ) {
    note.textContent = "Enter positive values in Å.";
    note.classList.add("bad");
    return;
  }
  if (!libraryDesktop || selected.some((t) => t.index == null)) {
    note.textContent =
      "Write unavailable. Reopen files via desktop Open MRC or choose Session only.";
    note.classList.add("bad");
    return;
  }
  applyingStart = true;
  // Keep the status and list scrollable. No global wait for unrelated volumes.
  $("#galleryTop").inert = $("#startTools").inert = $("#startFooter").inert = true;
  note.textContent = "Checking selected headers…";
  const errors = [];
  let count = 0;
  try {
    if(local?.streaming){
      for(let i=0;i<selected.length;i+=4)await Promise.all(selected.slice(i,i+4).map(t=>inspectInput(t).catch(()=>null)))
    }
    if(warming && selected.some(t=>!t.streamHeader?.large))await warmTask
    await applyDirectory();
    await registerSources(selected);
    const done = new Set();
    for (const t of selected) {
      const key = t.label || t.index;
      if (done.has(key)) continue;
      done.add(key);
      try {
        note.textContent="Verifying "+done.size+" / "+selected.length+" · "+t.name
        if (!t.stamp || (!t.cover&&!t.streamHeader?.large)) throw Error("Wait for a valid preview");
        const info = await (t.writingHeader=catalogCall(restore ? "restore" : "spacing", {
          index: t.index,
          stamp: t.stamp,
          spacing,
        }));
        for (const other of tomos)
          if (other.index === t.index || (t.label && other.label === t.label))
            useDiskHeader(other, info);
        count++;
        note.title = info.backup;
        touchProject();
      } catch (e) {
        errors.push(t.name + " · " + e.message);
      }finally{delete t.writingHeader}
    }
    refreshStart();
  } catch (e) {
    errors.push(e.message);
  } finally {
    applyingStart = false;
    $("#galleryTop").inert =
      $("#startTools").inert =
      $("#startFooter").inert =
        false;
    note.classList.toggle("bad", !!errors.length);
    note.textContent =
      count +
      " headers verified · " +
      (errors.length
        ? errors.join(" / ")
        : "Backup in HeaderBackups. Save .tsp again.");
  }
}
$("#setVoxel").onclick = () => commitHeader(false);
$("#restoreVoxel").onclick = () => commitHeader(true);

function updateStartTarget(){
 const button=$('#startTarget')
 button.hidden=!importTarget
 button.textContent=importTarget?'Library / '+importTarget.project+(importTarget.date?' / '+importTarget.date:''):''
}
$('#startTarget').onclick=()=>$('#galleryLibrary').click()
$('#newFolder').onclick=libRun(async()=>{
 const name=$('#libFolderName').value.trim()
 if(!name)throw Error('Enter a folder name first.')
 await catalogCall('createFolder',{name})
 clearLibrary()
 libProject=$('#libName').value=name
 $('#libDay').value=''
 await refreshLibrary()
 libraryNotice('Created '+name+' · Open in Start to add tomograms.')
})
$('#folderStart').onclick=()=>{
 if(!libProject||libSnapshot||switching||applyingStart)return
 importTarget={project:libProject,date:libDate}
 libraryDialog.close()
 if(!gallery.open&&tomos.length)showGallery()
 startWorkspace()
}
$('#renameFolder').onclick=libRun(()=>renameGroup(false))
$('#renameDate').onclick=libRun(()=>renameGroup(true))
async function renameGroup(byDate){
 const name=$('#libFolderName').value.trim(),old=libProject
 const date=libDate,newDate=VolumeAPI.isoDate($('#folderDate').value).replaceAll('-','')
 if(byDate&&(!date||!/^\d{8}$/.test(newDate)||date===newDate))throw Error('Enter a different date in YYYY-MM-DD format.')
 if(!byDate&&(!name||!old||name===old))throw Error('Edit the selected project name first.')
 if(projectBusy||applyingStart||warming||rvBusy||$('#rvExport').disabled||appState.project.pending)throw Error('Finish current operations before renaming.')
 if(!confirm('Rename “'+(byDate?old+' / '+date:old)+'” to “'+(byDate?newDate:name)+'”? Update Library links, saved projects, recovery copies and QC JSON in this workspace. Original volumes stay in place.'))return
 projectBusy=true
 try{
  await flushRecords()
  const result=byDate?await catalogCall('renameDate',{old,date,newDate}):await catalogCall('renameFolder',{old,name})
  if(byDate){
   for(const t of tomos)if(catalogRoots.get(t)===directoryKey&&t.library?.project===old&&t.library.date===date)t.library.date=newDate
   if(importTarget?.project===old&&importTarget.date===date)importTarget.date=newDate
   libDate=newDate
   $('#libDay').value=newDate.replace(/^(....)(..)(..)$/, '$1-$2-$3')
  }else{
  for(const t of tomos)if(catalogRoots.get(t)===directoryKey&&t.library?.project===old)t.library.project=name
  if(importTarget?.project===old)importTarget.project=name
  if(projectField.value===old)projectField.value=name
  if(appState.project.name===old)appState.project.name=name
  if(window!==window.top)window.parent.workspaceRenamed?.(old,name)
  $('#projectReceipt').textContent=''
  $('#rvStatus').textContent=''
  libProject=$('#libName').value=name
  }
  updateStartTarget()
  await refreshLibrary()
  if(!projectPanel.hidden)await recentProjects()
  libraryNotice('Renamed · '+result.volumes+' tomograms · '+result.files+' files updated')
 }finally{projectBusy=false}
}
