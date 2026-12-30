// Workspace catalog. The SQLite index stores review summaries, not density or image buffers.
const libraryDialog = $("#library"),
  libraryDesktop = !!(local && !local.remote);
const catalogRoots = new WeakMap(),
  recordQueue = new Map();
let pendingRecordSave = Promise.resolve(),
  recordTimer, catalogRetry,
  libraryError = "";
function catalogCall(action, data) {
  const run=()=>postLocal("/library/" + action, JSON.stringify(data)).then(JSON.parse);return ["spacing","restore","relink","register","sync_mask_spacing"].includes(action)?monitorRun("Library · "+action+(data.index!=null?" · "+(tomos.find(t=>t.index===data.index)?.name||data.index):""),run):run();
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
function commitTags(t,value){
  if(!t||!tomos.includes(t))return
  t.tags=Runtime.parseTags(value);touchProject();syncRecord(t)
}
function collectSessionTags() {
  const out = new Map();
  const add = (tag) => {
    const clean = String(tag || "").trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!out.has(key)) out.set(key, clean);
  };

  for (const t of tomos) for (const tag of t.tags || []) add(tag);
  return [...out.values()];
}
function hideTagSuggestions() {
  const pop = $("#rvTagSuggest");
  if (pop) {
    pop.hidden = true;
    pop.replaceChildren();
  }
}
function renderTagSuggestions() {
  const input = $("#rvTags"), pop = $("#rvTagSuggest");
  if (!input || !pop) return;
  const t = tomos[browsing];
  if (!t) { hideTagSuggestions(); return; }
  const all = collectSessionTags();
  if (!all.length) { hideTagSuggestions(); return; }
  const raw = input.value || "";
  const parts = raw.split(/[,\uFF0C;\uFF1B\u3001\n]/);
  const fragment = (parts.at(-1) || "").trim().toLowerCase();
  const existing = new Set(Runtime.parseTags(parts.slice(0,-1).join(",")).map((x) => x.toLowerCase()));
  const candidates = all.filter((tag) => {
    const low = tag.toLowerCase();
    if (existing.has(low)) return false;
    return !fragment || low.includes(fragment);
  });
  if (!candidates.length) { hideTagSuggestions(); return; }
  pop.replaceChildren();
  for (const tag of candidates.slice(0, 24)) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.setAttribute("role", "option");
    btn.textContent = "+ " + tag;
    btn.onmousedown = (ev) => {
      ev.preventDefault();
      const curParts=Runtime.parseTags(parts.slice(0,-1).join(","))
      if (!curParts.some((x) => x.toLowerCase() === tag.toLowerCase())) curParts.push(tag);
      input.value = curParts.join(", ") + ", ";
      t.tags = Runtime.parseTags(input.value);
      touchProject();
      syncRecord(t);
      renderTagSuggestions();
      input.focus();
    };
    pop.append(btn);
  }
  pop.hidden = false;
}
$("#rvTags").onfocus = () => renderTagSuggestions();
$("#rvTags").onclick = () => renderTagSuggestions();
$("#rvTags").onblur = e => {
  if(e.target.dataset.edited)commitTags(tomos[browsing],e.target.value)
  delete e.target.dataset.edited
  hideTagSuggestions()
};
$("#rvTags").oninput = e => {
  e.target.dataset.edited="1"
  renderTagSuggestions()
};
$("#rvTags").onkeydown = (e) => {
  e.stopPropagation();
  if (e.key === "Escape") { delete e.target.dataset.edited;e.target.value=(tomos[browsing]?.tags||[]).join(", ");hideTagSuggestions(); e.target.blur(); return; }
  if (e.key === "Enter") { hideTagSuggestions(); e.target.blur(); }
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
  libSelectedDates = new Set(),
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
    const dk = date ? (project + "::" + date) : "";
    if (date) {
      const chk = document.createElement("input");
      chk.type = "checkbox";
      chk.className = "libDateChk";
      chk.title = "Check multiple dates to open together";
      chk.checked = libSelectedDates.has(dk);
      chk.onclick = (e) => {
        e.stopPropagation();
        if (chk.checked) {
          libSelectedDates.add(dk);
          for (const r of libRows) if (r.project === project && r.date === date) libSelection.add(r.id);
        } else {
          libSelectedDates.delete(dk);
          for (const r of libRows) if (r.project === project && r.date === date) libSelection.delete(r.id);
        }
        if (libSelectedDates.size === 1) {
          const [p1, d1] = [...libSelectedDates][0].split("::");
          libProject = p1; libDate = d1;
        } else {
          libProject = libDate = "";
        }
        drawLibrary();
      };
      b.append(chk);
    }
    b.append(libNode("span", label), libNode("span", n));
    b.classList.toggle("active", !libSelectedDates.size && project === libProject && date === libDate);
    if (date) b.classList.toggle("multiOn", libSelectedDates.has(dk));
    b.onclick = () => {
      libSelectedDates.clear();
      libProject = project;
      libDate = date;
      if (project) $("#libName").value = project;
      $("#libFolderName").value=project;
      if(!date)$("#libDay").value="";
      if (date)
        $("#libDay").value = date.replace(/^(....)(..)(..)$/, "$1-$2-$3");
      drawLibrary();
    };
    if (project && libraryDesktop && !libSnapshot) {
      b.ondragover = (e) => { e.preventDefault(); b.classList.add("dropOver"); };
      b.ondragleave = () => b.classList.remove("dropOver");
      b.ondrop = (e) => {
        e.preventDefault();
        b.classList.remove("dropOver");
        let ids = [];
        try { ids = JSON.parse(e.dataTransfer.getData("application/x-tomospace-lib") || "[]"); } catch {}
        if (!ids.length) return;
        libRun(async () => {
          const items = ids.map((id) => {
            const row = libRows.find((x) => x.id === id);
            return { id, project, date: date || row?.date || "" };
          });
          await catalogCall("move", { items });
          for (const t of tomos) {
            if (catalogRoots.get(t) === directoryKey && t.library && ids.includes(t.library.id)) {
              t.library.project = project;
              if (date) t.library.date = date;
            }
          }
          await refreshLibrary();
          libraryNotice("Moved " + items.length + " tomogram(s) to " + project + (date ? " / " + date : ""));
        })();
      };
    }
    tree.append(b);
  }
  button("All projects", libRows.length);
  $("#folderTools").hidden=libSnapshot||!libraryDesktop;
  $("#renameFolder").disabled=!libProject;$("#folderStart").disabled=!libProject||!folderNames.includes(libProject);
  const dateField=$("#folderDate");
  dateField.hidden=$("#renameDate").hidden=!libDate;if($("#deleteDate"))$("#deleteDate").hidden=!libDate;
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
  for (const id of ["libMove", "libDelete", "libTagAdd", "libTagRemove", "libRepair"])
    $("#" + id).disabled =
      libSnapshot ||
      !n ||
      (!libraryDesktop && ["libMove", "libRepair"].includes(id));
  for (const id of ["libView", "libLoad", "libCsv"])
    $("#" + id).disabled = !libShown.length || (libSnapshot && id !== "libCsv");
}
function drawLibrary() {
  const query = {
    project: libSelectedDates.size ? "" : libProject,
    date: libSelectedDates.size ? "" : libDate,
    multiDates: libSelectedDates.size ? new Set(libSelectedDates) : null,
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
  query.minDepth=+($("#libMinDepth")?.value||0)
  query.maxDepth=+$("#libDepth").value
  query.order=$("#libExtraSort").selectedIndex
  const scope=$("#activeScope")
  scope.replaceChildren()
  function chip(text,clear){
    const b=libNode("button",text+" ×","")
    b.type="button"
    b.onclick=()=>{clear();drawLibrary()}
    scope.append(b)
  }
  for(const key of libSelectedDates)chip(key.replace("::"," / "),()=>{
    libSelectedDates.delete(key)
    libProject=libDate=""
  })
  if(!libSelectedDates.size&&libProject)chip([libProject,libDate].filter(Boolean).join(" / "),()=>{libProject=libDate=""})
  for(const id of ["libSearch","libFilter","libNot","libStatus","smartScope","libMinDepth","libDepth"]){
    const el=$("#"+id)
    if(el?.value)chip((el.getAttribute("aria-label")||el.placeholder||id)+" · "+(el.selectedOptions?.[0]?.text||el.value),()=>el.value="")
  }
  for(const el of $("#libQC").children)if(el.value)chip(el.selectedOptions[0].text,()=>el.value="")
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
  let libLastIdx = -1;
  libShown.forEach((r, rowIdx) => {
    const tr = document.createElement("tr"),
      check = document.createElement("input"),
      qc = r.review || {};
    check.type = "checkbox";
    check.checked = libSelection.has(r.id);
    check.ariaLabel = "Select " + r.name;
    tr.dataset.picked = check.checked;
    if (libraryDesktop && !libSnapshot) {
      tr.draggable = true;
      tr.ondragstart = (e) => {
        const ids = libSelection.has(r.id) ? [...libSelection] : [r.id];
        e.dataTransfer.setData("application/x-tomospace-lib", JSON.stringify(ids));
        e.dataTransfer.effectAllowed = "move";
      };
    }
    const applyPick = (want, shift) => {
      if (shift && libLastIdx >= 0 && libLastIdx < libShown.length) {
        const lo = Math.min(libLastIdx, rowIdx), hi = Math.max(libLastIdx, rowIdx);
        for (let k = lo; k <= hi; k++) {
          const item = libShown[k];
          if (want) libSelection.add(item.id);
          else libSelection.delete(item.id);
          const rowEl = body.children[k];
          if (rowEl) {
            rowEl.dataset.picked = String(want);
            const cb = rowEl.querySelector("input[type=checkbox]");
            if (cb) cb.checked = want;
          }
        }
      } else {
        if (want) libSelection.add(r.id);
        else libSelection.delete(r.id);
        tr.dataset.picked = String(want);
        check.checked = want;
      }
      libLastIdx = rowIdx;
      libControls();
    };
    check.onclick = (e) => {
      e.stopPropagation();
      applyPick(check.checked, e.shiftKey);
    };
    tr.onclick = (e) => {
      if (e.target.closest("button,a,details,summary,input")) return;
      if (e.shiftKey) window.getSelection?.()?.removeAllRanges?.();
      applyPick(!check.checked, e.shiftKey);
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
      if (key === "thicknessRating") {
        const nm = recordThicknessNm(r);
        tr.append(libNode("td", nm != null ? nm + " nm" : "—"));
      }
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
  });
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
    if (t.inGallery === false) return;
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
  if (switching || appState.project.busy || applyingStart) return;
  if (gallery.open && browsing >= 0) rvFlush();
  $("#libFolderName").value=libProject;
  if(!libraryDialog.open)libraryDialog.show();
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
  await registerSources(tomos.filter((t) => t.inGallery !== false));
  await refreshLibrary();
});
$("#libAll").onchange = (e) => {
  libSelection = new Set(e.target.checked ? libShown.map((r) => r.id) : []);
  drawLibrary();
};
for (const id of ["libFilter", "libSearch", "libLogic", "libStatus"])
  $("#" + id).oninput = drawLibrary;
function clearLibrary() {
  libSelectedDates.clear()
  $("#libLogic").value="every"
  $("#libNot").value=$("#libDepth").value="";if($("#libMinDepth"))$("#libMinDepth").value=""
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
      ...libQ.flatMap((x) => x[0] === "thicknessRating" ? [x[1], "Estimated Thickness (nm)"] : [x[1]]),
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
      ...libQ.flatMap(([key]) => key === "thicknessRating" ? [r.review?.[key], recordThicknessNm(r) ?? ""] : [r.review?.[key]]),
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
  if (!selected.length || applyingStart || appState.project.busy) return;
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
  const edits=selected.slice(0,5).map(t=>t.name+" · current "+(startSpacing(t)?.join(" × ")||"unknown")+" Å/px")
  if(!confirm([restore?"Restore original MRC headers?":"Write original MRC headers?",
    selected.length+" selected · "+(restore?"restore saved spacing":"new spacing "+spacing.join(" × ")+" Å/px"),
    ...edits,selected.length>5?"… and "+(selected.length-5)+" more":""].join("\n")))return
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
    await registerSources(selected.filter(t=>t.inGallery!==false));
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
if($('#deleteDate'))$('#deleteDate').onclick=libRun(async()=>{
 if(!libProject||!libDate)return
 if(!confirm('Delete date folder “'+libProject+' / '+libDate+'” and remove its Library links? Original MRC files stay untouched on disk.'))return
 const res=await catalogCall('deleteDate',{project:libProject,date:libDate})
 const idSet=new Set(res.deleted||[])
 for(let i=tomos.length-1;i>=0;i--)if(tomos[i].library?.id&&idSet.has(tomos[i].library.id))tomos.splice(i,1)
 libDate='';$('#libDay').value=''
 await refreshLibrary()
 libraryNotice('Deleted date folder · '+(res.count||0)+' links removed')
})
async function renameGroup(byDate){
 let name=$('#libFolderName').value.trim(),old=libProject
 const topName=$('#libName').value.trim()
 if(!byDate&&old&&(!name||name===old)&&topName&&topName!==old)name=topName
 const date=libDate,newDate=byDate?VolumeAPI.isoDate($('#folderDate').value).replaceAll('-',''):''
 if(byDate&&(!date||!/^\d{8}$/.test(newDate)||date===newDate))throw Error('Enter a different date in YYYY-MM-DD format.')
 if(!byDate&&old&&(!name||name===old)){
  const asked=prompt('Rename project & Linux folder:',old)
  if(!asked||!asked.trim()||asked.trim()===old)return
  name=asked.trim()
 }
 if(!byDate&&(!name||!old||name===old))throw Error('Select a project on the left and enter a new name.')
 if(appState.project.busy||applyingStart||warming||rvBusy||$('#rvExport').disabled||appState.project.pending)throw Error('Finish current operations before renaming.')
 appState.project.busy=true
 try{
  await flushRecords()
  const activeFile=appState.project.disk
  const result=byDate?await catalogCall('renameDate',{old,date,newDate,activeFile}):await catalogCall('renameFolder',{old,name,activeFile})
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
   libProject=$('#libName').value=$('#libFolderName').value=name
  }
  if(activeFile?.directory===directoryKey&&result.revision){
   appState.project.disk={directory:directoryKey,file:result.file,token:result.revision}
  }
  touchProject()
  updateStartTarget()
  await refreshLibrary()
  if(!projectPanel.hidden)await recentProjects()
  libraryNotice('Renamed “'+old+'” → “'+(byDate?newDate:name)+'” · '+result.volumes+' tomograms · '+result.files+' files updated')
 }finally{appState.project.busy=false}
}

// Keep the full analysis model alive while the user is browsing other records.
window.analysisSession = {
  async setup(ws) {
    if(local){local.path=ws.path;local.directory=directoryKey=ws.key}
    chosen=ws.handle||null
    pathReady=!!(local||chosen)
    setDestination()
    if(ws.title){
      const cleanProj=(ws.sessionName||String(ws.title).replace(/_\d{8}_\d{4}$/,'').split(' · ')[0]||ws.title).trim()
      const cleanDay=(ws.sessionDate||'').replaceAll('-','')
      projectField.value=ws.title
      $('#libName').value=cleanProj
      if(libraryDesktop)importTarget={project:cleanProj,date:cleanDay}
    }
    if(ws.initial){
      const {uid,name,revision}=ws.initial
      appState.project.activate(uid,ws.title,{file:name,token:revision,directory:directoryKey})
    }
    if(ws.source)void readProject(()=>ws.source,true)
    else if(ws.importing)projectMenu(true)
    else if(ws.title)startWorkspace()
    else if(local?.inputCount)await loadInitialVolumes()
  },
  async launch(records){
    for(const r of records){
      const t={name:r.alias||r.name,originalName:r.name,index:r.index,label:r.label,tags:r.tags||[]}
      if(r.review)t.review={marks:[],shots:[],...r.review}
      attachRecord(t,r);tomos.push(t)
    }
    listTomos()
    if(!records.length)return
    if(records.length>1)$("#tomoPanel").open=true
    showGallery()
    if(records.length===1){
      const first=tomos[0]
      first.selected=true
      try{
        if(!first.stack&&(await inspectInput(first))?.large)await compactCover(first,new AbortController().signal)
        else if(!first.stack)await warmTask
      }catch{}
      syncGallerySelection()
      if(gallery.open&&first.stack&&browsing<0)showXY(0)
    }
  },
  addRecords(records){
    return enqueueImport(async()=>{
    const result=typeof records==='function'?await records():records
    const fresh=[]
    for(const r of result){
      if(tomos.some(t=>t.library?.id===r.id&&catalogRoots.get(t)===directoryKey))continue
      const t={name:r.alias||r.name,originalName:r.name,index:r.index,label:r.label,tags:r.tags||[]}
      if(r.review)t.review={marks:[],shots:[],...r.review}
      attachRecord(t,r);fresh.push(t)
    }
    if(!fresh.length)startMessage.textContent='Already added'
    return fresh
    })
  },
  async open(r, xyz, progress) {
    if (!r){
      if(window!==window.top&&!gallery.open&&!tomos.length&&projectPanel.hidden&&!appState.project.pending)startWorkspace()
      return
    }
    if (directoryKey !== local.directory)
      throw Error("Workspace changed. Save the project and refresh.");
    let entry = tomos.find((t) => t.library?.id === r.id);
    const fresh = !entry;
    if (fresh) {
      entry = {
        name: r.alias || r.name,
        originalName: r.name,
        index: r.index,
        label: r.label,
      };
      attachRecord(entry, r);
      tomos.push(entry);
    }
    entry.tags = r.tags || [];
    if (r.review)
      entry.review = { marks: [], shots: [], ...entry.review, ...r.review };

    if (currentTomo !== entry) {
      if (gallery.open) closeGallery();
      if (!(await switchTomo(entry, true, progress))) {
        if (fresh) tomos.splice(tomos.indexOf(entry), 1);
        listTomos();
        throw Error(tomoNote.textContent || "Finish the active edit before switching volumes.");
      }
    }
    if (xyz?.length === 3 && !crop && !zRange) {
      for (let k = 0; k < 3; k++) P[k] = clamp(xyz[k], 0, D[k] - 1);
      render();
    }
    listTomos();
  },
  async leave() {
    if (switching || applyingStart || writing || warming)
      throw Error("Wait for the current task to finish.");
    await flushRecords();
    return {
      directory:directoryKey,path:local.path,id: currentTomo?.library?.id,
      xyz: currentTomo ? P.slice() : null,
    };
  },
};

function editWorkspace(nav){
 if(exporting||writing||capturing||applyingStart||appState.project.busy)return
 if(!local||offline){browse();return}
 const field=$(nav?'#navPath':'#startPath')
 if(nav){
  $('#destination').hidden=true
  $('#navPath').hidden=false
  $('#browse').hidden=false
  $('#browse').textContent='Browse…'
  $('#browse').classList.remove('on')
  $('#outputSettings').classList.remove('lockedPath')
 }else{
  $('#startCheck').hidden=true
  $('#startBrowse').disabled=false
 }
 field.value=startDirectory()
 field.readOnly=false;field.focus();field.select()
}
for(const nav of [false,true]){
 const label=$(nav?'#destination':'#startPath'),field=$(nav?'#navPath':'#startPath')
 label.ondblclick=()=>editWorkspace(nav)
 if(nav)label.onkeydown=e=>{if(e.key==='Enter')editWorkspace(true)}
 field.addEventListener('keydown',async e=>{
  if(e.key==='F2'){editWorkspace(nav);return}
  if(!['Enter','Escape'].includes(e.key))return
  e.stopPropagation();e.preventDefault()
  const status=nav?$('#pathNote'):startMessage
  if(e.key==='Escape'){setDestination();status.textContent='';return}
  if(field.readOnly)return
  $('#startPath').value=field.value
  try{await applyDirectory();setDestination();status.textContent='✓ '+startDirectory()}
  catch(err){status.textContent=err.message;if(nav)$('#startPath').value=startDirectory()}
 })
}
if(window===window.top)window.welcomeProject(local,ws=>window.analysisSession.setup(ws))

function setReviewDock(show){
 $('#galleryView').classList.toggle('hideDock',!show)
 $('#toggleDock').setAttribute('aria-pressed',show)
 $('#toggleDock').textContent=show?'QC · Ctrl+T':'Show QC · Ctrl+T'
 queueView()
}
$('#toggleDock').onclick=()=>{
 const show=$('#galleryView').classList.contains('hideDock')
 $('#galleryView').classList.toggle('hideReviewLabels',!show)
 setReviewDock(show)
}
$('#toggleGuides').onclick=()=>{
 const off=document.documentElement.classList.toggle('noGuides')
 $('#toggleGuides').setAttribute('aria-pressed',!off)
 $('#toggleGuides').title=(off?'Show':'Hide')+' navigation guides (Ctrl+T) · Hold H to peek at the raw slice'
 render()
}
function workbenchKey(e){
 if(e.altKey||e.shiftKey||e.metaKey||e.isComposing||e.target.closest('textarea,input:not([type=range]),[contenteditable],select')||!projectPanel.hidden||libraryDialog.open)return false
 const view=gallery.open&&browsing>=0
 if(gallery.open?!view:!currentTomo)return false
 const labels=e.ctrlKey&&e.code==='KeyT'
 const left=!e.ctrlKey&&e.code==='Semicolon',right=!e.ctrlKey&&e.code==='Quote'
 if(!labels&&!left&&!right)return false
 e.preventDefault();e.stopImmediatePropagation()
 if(e.repeat)return true
 if(labels){
  if(view)$('#toggleDock').click()
  else $('#toggleGuides').click()
 }else if(view){
  if(left)setReviewDock($('#galleryView').classList.contains('hideDock'))
  else {
   const panel=$('#galleryView')
   if(panel.classList.contains('viewFocus')){
    panel.classList.remove('viewFocus','hideTools');$('#viewFocus').textContent='Focus'
   }else panel.classList.toggle('hideTools')
   queueView()
  }
 }else $(left?'#leftBtn':'#rightBtn').click()
 return true
}
$('#galleryProject').onclick=()=>projectMenu(projectPanel.hidden)
gallery.addEventListener('close',()=>{
 if(gallery.open)return
 if(gallery.contains(projectPanel)){projectPanel.hidden=true;document.body.append(projectPanel)}
})
$('#navStart').onclick=()=>{
 if(tomos.length)showGallery()
 startWorkspace()
}
async function fromNavigate(tab){
 if(!tomos.length)return startWorkspace()
 showGallery()
 await warmTask
 if(!gallery.open||!tomos.some(t=>t.stack))return
 if(tab==='summary')return $('#summaryTab').click()
 const i=tomos.indexOf(currentTomo)
 if(!chosenViews().length){
  const target=tomos[i]?.stack?i:tomos.findIndex(t=>t.stack)
  tomos[target].selected=true;syncGallerySelection()
 }
 showXY(chosenViews().includes(i)?i:chosenViews()[0])
}
$('#navView').onclick=()=>fromNavigate('view')
$('#navSummary').onclick=()=>fromNavigate('summary')
for(const button of $('#libraryTop nav').children)button.onclick=()=>{
 const tab=button.textContent
 if(tab==='Library')return
 if(tab==='Start'&&libProject&&!$('#folderStart').disabled&&!libSnapshot){
  $('#folderStart').click();return
 }
 libraryDialog.close()
 if(tab==='Project'){projectMenu(true);return}
 if(tab==='Start')return $('#navStart').click()
 if(tab==='Gallery')return tomos.length?showGallery():startWorkspace()
 if(gallery.open){
  const next=$(tab==='View'?'#viewTab':'#summaryTab')
  if(!next.disabled)return next.click()
 }
 fromNavigate(tab.toLowerCase())
}

// Review intensities are in the stack's display coordinates, before clamping.
function reviewCurve(a,b,c,d){return .5*d*((c-a)+d*(a+c-2*b))}
function saveReceipt(folder,file){
 const root=startDirectory(),sep=root.includes('\\')?'\\':'/'
 return 'Saved · '+[root.replace(/[\\/]+$/,''),folder,file].join(sep)
}
function defaultReviewImage(){
 return {black:0,white:255,gamma:1,bright:0,invert:false,high:true,filter:null}
}
function reviewTone(){
 const r=reviewNow()
 if(typeof viewMode!=='undefined'&&viewMode===3){
  if(!r.image3d)r.image3d=defaultReviewImage()
  return r.image3d
 }
 if(!r.image){
  r.image=defaultReviewImage()
  const gain=r.imageContrast||1
  r.image.black=127.5-127.5/gain;r.image.white=127.5+127.5/gain
 }
 return r.image
}
const imageCtl=id=>$('#vi'+id)
let viewBins,viewHistDrag,viewRaw
// Share the exact Navigate controls without sharing the current volume's state.
for(let source=$('#hist');source&&source.id!=='levelNote';source=source.nextElementSibling){
 const el=source.cloneNode(true)
 for(const node of [el,...el.querySelectorAll('[id]')])if(node.id)node.id='vi'+node.id
 for(const label of el.querySelectorAll('label[for]'))label.htmlFor='vi'+label.htmlFor
 $('#viewImage').append(el)
}
function initReviewImage(){
 const t=reviewTone()
 if(t.filter){
  const fields=Object.hasOwn(filterFields,t.filter.mode)?filterFields[t.filter.mode]:null
  if(t.filter.angstrom&&['low','high','band'].includes(t.filter.mode)){
   if(!(t.filter.a>0)||(t.filter.mode==='band'&&!(t.filter.a>t.filter.b)))t.filter=null
  }else if(!fields||fields.some(([,value,min,max],i)=>{
   const n=t.filter[i?'b':'a']
   return !Number.isFinite(n)||n<min||n>max
  }))t.filter=null
  else t.filter.angstrom=false
 }
 viewHistDrag=null
 imageCtl('filterMode').value=t.filter?.mode||'low'
 imageCtl('filterUnit').value=t.filter&&['low','high','band'].includes(t.filter.mode)&&!t.filter.angstrom?'px':'A'
 reviewFilterFields(t.filter)
 imageCtl('filterState').textContent=filterCaption(t.filter)
 imageCtl('pngNote').textContent=''
 syncReviewInputs(0,255)
}
function syncReviewInputs(lo,hi){
 const t=reviewTone()
 for(const k of ['black','white','gamma','bright']){
  const slider=imageCtl(k),number=imageCtl(k+'Read')
  if(k==='black'||k==='white'){slider.min=Math.min(0,lo,t.black);slider.max=Math.max(255,hi,t.white)}
  slider.value=t[k]
  if(document.activeElement!==number)number.value=Number(t[k].toPrecision(7))
 }
 imageCtl('invert').checked=t.invert
 imageCtl('pseudoHR').classList.toggle('on',t.high)
 imageCtl('pseudoHR').setAttribute('aria-pressed',t.high)
 imageCtl('pseudoHR').disabled=viewMode===3
 viewXY.style.imageRendering=t.high?'auto':'pixelated'
}
function setReviewTone(patch){
 Object.assign(reviewTone(),patch);globalThis.Studio98?.link();touchProject();queueView()
}
function limitReviewValue(k,v){
 const t=reviewTone()
 if(!Number.isFinite(v))return
 if(k==='black')v=Math.min(t.white-.000001,v)
 else if(k==='white')v=Math.max(t.black+.000001,v)
 else v=clamp(v,+imageCtl(k).min,+imageCtl(k).max)
 setReviewTone({[k]:v})
}
for(const k of ['black','white','gamma','bright']){
 const number=imageCtl(k+'Read')
 imageCtl(k).oninput=e=>limitReviewValue(k,e.target.valueAsNumber)
 number.onchange=()=>{limitReviewValue(k,number.valueAsNumber);number.value=reviewTone()[k]}
 number.onkeydown=e=>{if(e.key==='Enter')number.blur()}
}
imageCtl('invert').onchange=e=>setReviewTone({invert:e.target.checked})
imageCtl('pseudoHR').onclick=()=>setReviewTone({high:!reviewTone().high})
imageCtl('resetLevels').onclick=()=>setReviewTone({...defaultReviewImage(),filter:reviewTone().filter})
function reviewQuantile(f){
 const {bins,count,min,max}=viewBins
 let sum=0
 for(let i=0;i<256;i++)if((sum+=bins[i])>=f*count)return min+(max-min)*i/255
 return max
}
imageCtl('autoLevels').onclick=()=>{
 const a=reviewQuantile(.005),b=reviewQuantile(.995)
 if(b>a)setReviewTone({black:a,white:b,gamma:1,bright:0})
}
const viewHist=imageCtl('hist')
function slideReviewMarker(e){
 const {lo,hi}=viewHistDrag||viewBins
 const x=(e.clientX-viewHist.getBoundingClientRect().left)/viewHist.clientWidth
 const v=lo+(hi-lo)*clamp((x*448-12)/424,0,1)
 if(!viewHistDrag){
  const t=reviewTone()
  viewHistDrag={lo,hi,k:Math.abs(v-t.black)<Math.abs(v-t.white)?'black':'white'}
  viewHist.setPointerCapture(e.pointerId)
 }
 limitReviewValue(viewHistDrag.k,v)
}
viewHist.onpointerdown=slideReviewMarker
viewHist.onpointermove=e=>{if(viewHistDrag)slideReviewMarker(e)}
viewHist.onlostpointercapture=()=>{viewHistDrag=null;queueView()}
function reviewPixels(raw,im){
 const t=reviewTone(),w=im.width,h=im.height
 viewRaw=raw
 densityHistogram(raw)
 let values=raw
 if(t.filter){
  const f=t.filter
  const steps=f.angstrom?reviewSteps(w,h):null
  if(f.angstrom&&!steps)imageCtl('filterState').textContent='Paused · requires calibrated XY/XZ/YZ'
  else{
   if(f.angstrom&&imageCtl('filterState').textContent.startsWith('Paused'))imageCtl('filterState').textContent=filterCaption(f)
   values=filterPlane(raw,w,h,steps?{mode:f.mode,a:steps.map(s=>s/f.a),b:f.mode==='band'?steps.map(s=>s/f.b):undefined}:f)
  if(['high','band'].includes(t.filter.mode))for(let i=0;i<values.length;i++)values[i]+=127.5
  }
 }
 let min=Infinity,max=-Infinity,count=0
 for(let i=0;i<values.length;i++){
  const v=values[i]
  if(!Number.isFinite(v)||!Number.isFinite(raw[i]))continue
  if(v<min)min=v
  if(v>max)max=v
  count++
 }
 if(!count){min=0;max=255}
 const lo=viewHistDrag?.lo??Math.min(min,t.black),hi=viewHistDrag?.hi??Math.max(max,t.white)
 const bins=new Uint32Array(256),scale=255/(max-min||1)
 viewBins={bins,lo,hi,min,max,count}
 const pixels=im.data,span=t.white-t.black,power=1/t.gamma
 const map=v=>SharedImageUI.mapGray(v,t.black,t.white,t.gamma,t.bright,t.invert)
 for(let i=0,p=0;i<values.length;i++,p+=4){
  const v=values[i],valid=Number.isFinite(v)&&Number.isFinite(raw[i])
  if(valid)bins[Math.round((v-min)*scale)]++
  pixels[p]=pixels[p+1]=pixels[p+2]=valid?map(v):0
  pixels[p+3]=255
 }
 if(t.relative&&count&&max>min){delete t.relative;const a=reviewQuantile(.005),b=reviewQuantile(.995);if(b>a){t.black=a;t.white=b;return reviewPixels(raw,im)}}
 viewXY.getContext('2d',{willReadFrequently:true}).putImageData(im,0,0)
 syncReviewInputs(lo,hi)
 SharedImageUI.drawHistogramCanvas(viewHist,{bins,min,max,lo,hi,black:t.black,white:t.white,mapFn:map})
 imageCtl('histAxis').firstChild.textContent=+lo.toPrecision(5)
 imageCtl('histAxis').lastChild.textContent=+hi.toPrecision(5)
 imageCtl('autoLevels').disabled=!count||max===min
 viewHist.title='View display intensity · '+count+' pixels · drag black / white'
}
function reviewSteps(w,h){
 const t=tomos[browsing]
 if(!t?.stack||viewMode>2)return null
 const sp=startSpacing(t)
 if(!sp?.every(Science.validSpacing))return null
 return viewPlanes[viewMode].slice(0,2).map((axis,i)=>sp[axis]*(w?t.stack.shape[axis]/(i?h:w):1))
}
function reviewFilterFields(config){
 filterEditor(imageCtl,reviewSteps(),config)
}
imageCtl('filterMode').onchange=imageCtl('filterUnit').onchange=()=>{
 reviewFilterFields()
 filterPending(imageCtl,reviewTone().filter)
}
imageCtl('filterParams').oninput=()=>filterPending(imageCtl,reviewTone().filter)
imageCtl('clearFilter').onclick=()=>{imageCtl('filterState').textContent='';setReviewTone({filter:null})}
imageCtl('runFilter').onclick=()=>{
 const mode=imageCtl('filterMode'),inputs=[...imageCtl('filterParams').querySelectorAll('input')]
 if(inputs.some(el=>!Number.isFinite(el.valueAsNumber)||!el.validity.valid))return imageCtl('filterError').textContent='Check filter range and step.'
 const [a,b]=inputs.map(el=>el.valueAsNumber)
 const angstrom=!imageCtl('filterUnit').hidden&&imageCtl('filterUnit').value==='A'&&!!reviewSteps()
 if(mode.value==='band'&&(angstrom?a<=b:a>=b))return imageCtl('filterError').textContent=angstrom?'High-pass Å > Low-pass Å':'Low must be below high.'
 imageCtl('filterState').textContent=filterCaption({mode:mode.value,a,b,angstrom})
 imageCtl('filterError').textContent=''
 setReviewTone({filter:{mode:mode.value,a,b,angstrom}})
}
imageCtl('autoFilter').onclick=()=>{
 const span=reviewQuantile(.95)-reviewQuantile(.05)||1,diffs=[]
 for(let i=1;i<viewRaw.length;i+=Math.max(1,Math.ceil(viewRaw.length/60000))){
  const d=Math.abs(viewRaw[i]-viewRaw[i-1]);if(Number.isFinite(d))diffs.push(d)
 }
 diffs.sort((a,b)=>a-b)
 const noise=clamp((diffs[diffs.length>>1]||0)*3.5/span,0,1)
 const low=.34-.2*noise,high=.025+.035*noise
 const values={low:[low],high:[high],band:[high,low],gaussian:[.4+.9*noise],wiener:[3+2*Math.round(3*noise),25+5*Math.round(13*noise)]}[imageCtl('filterMode').value]
 const unit=imageCtl('filterUnit')
 fillEstimate(imageCtl,values,!unit.hidden&&unit.value==='A'?reviewSteps(viewXY.width,viewXY.height):null)
}
if(imageCtl('snapRow')){
 const bmLab=document.createElement('label')
 bmLab.className='autoBmOpt'
 bmLab.innerHTML='<input type="checkbox" id="viAutoBm" checked> Auto-bookmark'
 imageCtl('snapRow').after(bmLab)
}
function viewBarSpec(t){
 if(!imageCtl('barOn')?.checked||viewMode===3||!t?.stack)return {}
 const m=rvState(t)
 let spacingA=NaN
 if(m.unit==='nm'&&Number.isFinite(m.unitsPerPixel)&&m.unitsPerPixel>0)spacingA=m.unitsPerPixel*10
 else if(m.unit==='µm'&&Number.isFinite(m.unitsPerPixel)&&m.unitsPerPixel>0)spacingA=m.unitsPerPixel*10000
 else if(m.unit==='Å'&&Number.isFinite(m.unitsPerPixel)&&m.unitsPerPixel>0)spacingA=m.unitsPerPixel
 else {
  const cal=t.calibration||t.stack?.spacing
  if(cal&&Number.isFinite(cal[0])&&cal[0]>0)spacingA=cal[0]
 }
 const widthPx=viewXY.width||t.stack.shape[0]
 return SharedScaleBar.computeSpec({
  on:true,
  size:imageCtl('barSize').valueAsNumber,
  unitKey:imageCtl('barUnit').value,
  spacingA,
  maxWidthPx:widthPx*Math.max(1,reviewZoom()),
  axisLabel:'voxel',
 })
}
function drawViewScaleBar(g,w,h,t,screen=true){
 const {pixels,label}=viewBarSpec(t)
 if(!pixels||!w||!h)return null
 const zoom=(w/Math.max(1,viewXY.width))*(viewMode===4?1:reviewZoom())
 return SharedScaleBar.renderOnCanvas(g,{
  pixels,label,left:0,bottom:h,w,h,zoom,screen,
  outline:imageCtl('barStyle').value==='outline',
  showText:imageCtl('barText').checked,
 })
}
function refreshViewScaleUI(){
 if(!imageCtl('barOn'))return
 imageCtl('scalePanel').hidden=viewMode===3
 imageCtl('pseudoHR').hidden=viewMode===3
 imageCtl('filters').hidden=viewMode===3&&!!tomos[browsing]?.stack?.remote
 const t=browsing>=0?tomos[browsing]:null
 const spec=t?viewBarSpec(t):{}
 SharedScaleBar.syncPanelControls(imageCtl,spec.error||'')
 if(imageCtl('png'))imageCtl('png').disabled=rvBusy||!!spec.error
}
if(imageCtl('barOn')){
 imageCtl('barOn').checked=false
 imageCtl('barStyle').onchange=imageCtl('barText').onchange=imageCtl('barOn').onchange=imageCtl('barSize').oninput=()=>{refreshViewScaleUI();if(browsing>=0)queueView()}
 imageCtl('barUnit').onchange=()=>{imageCtl('barOn').checked=true;refreshViewScaleUI();if(browsing>=0)queueView()}
 refreshViewScaleUI()
}
imageCtl('png').onclick=async()=>{
 if(rvBusy)return
 const note=imageCtl('pngNote'),fmt=imageCtl('snapFormat').value
 const t=tomos[browsing],r=reviewOf(t)
 rvFlush()
 if((viewFrame&&t.stack.remote)||(viewMode===3&&t.stack.remote&&!serverRay?.value)||!localDensity(t)&&viewMode!==3&&(t.stack.remote?!detailJob?.value:quality()==='Original')){
  note.textContent='Wait for source detail before saving a snapshot.'
  return
 }
 rvBusy=imageCtl('png').disabled=$('#rvDone').disabled=true
 try{
  const meta=rvState(t),c=rvCapture(meta)
  note.textContent='Encoding '+fmt+'…'
  const blob=fmt==='PNG'?await pngWithMeta(c,meta):fmt==='TIFF'?snapshotTIFF(c):await new Promise(resolve=>c.toBlob(resolve,'image/'+fmt.toLowerCase(),.96))
  if(!blob||blob.type!=='image/'+fmt.toLowerCase())throw Error('Format unavailable')
  await saveSnapshot(blob,note,fmt)
  const fname=note.textContent.split('/').at(-1).replace('Downloaded · ','')
  r.shots.push({meta,name:fname,include:true,png:new Uint8Array(await (fmt==="PNG"?blob:await pngBlob(c)).arrayBuffer())})
  if(!$('#viAutoBm')||$('#viAutoBm').checked)r.marks.push({name:'Snap '+(r.marks.length+1),meta:structuredClone(meta)})
  if(t===tomos[browsing]){rvList();$('#rvStatus').textContent=note.textContent}
  touchProject()
 }catch(err){note.textContent=err.message}
 finally{rvBusy=imageCtl('png').disabled=false;if(browsing>=0)syncReviewLock()}
}

// Workspace filters store predicates. Membership is evaluated against the current catalog.
let savedFilters=[], smartPredicate='', thumbEpoch=0, thumbQueue=[], thumbBusy=false
function smartMatch(r,scope,counts){
 switch(scope){
  case 'favorites':return r.favorite
  case 'recent':return !!r.visited
  case 'todo':return !r.review?.done
  case 'revisit':return r.review?.decision==='Revisit'
  case 'duplicates':return !!r.sample && counts.get(r.sample)>1
  default:return true
 }
}
function visitVolume(t){
 if(libraryDesktop&&t?.library?.id&&catalogRoots.get(t)===directoryKey)
  catalogCall('update',{items:[{id:t.library.id,visit:true}]}).catch(e=>libraryNotice(e.message,true))
}
function smartRows(query){
 const counts=new Map()
 for(const r of libRows)if(r.sample)counts.set(r.sample,(counts.get(r.sample)||0)+1)
 const result=libRows.filter(r=>(!query.multiDates||query.multiDates.has(r.project+'::'+r.date))&&Runtime.matchRecord(r,query)&&smartMatch(r,query.scope,counts))
 if(query.scope==='recent')result.sort((a,b)=>b.visited.localeCompare(a.visited))
 if(query.scope==='duplicates')result.sort((a,b)=>a.sample.localeCompare(b.sample))
 return result
}
function renderBatches(){
 const groups=new Map(),box=$('#batchRows')
 box.replaceChildren()
 for(const r of libShown){
  const k=r.project+' / '+r.date
  if(!groups.has(k))groups.set(k,{total:0,done:0,keep:0})
  const b=groups.get(k)
  b.total++
  if(r.review?.done)b.done++
  if(r.review?.decision==='Keep')b.keep++
 }
 for(const [key,b] of groups){
  const bar=document.createElement('progress')
  bar.max=b.total;bar.value=b.done
  bar.setAttribute('aria-label',key)
  box.append(libNode('div',key),bar,libNode('div',b.done+' / '+b.total+' done · '+b.keep+' keep'))
 }
}
function setFilters(rows){
 savedFilters=rows
 const list=$('#smartList')
 list.replaceChildren(new Option('Saved filters…',''))
 for(const row of rows)list.add(new Option(row.name,row.name))
}
$('#smartList').onchange=e=>{
 const item=savedFilters.find(x=>x.name===e.target.value)
 if(!item)return
 const q=item.query
 libSelectedDates.clear()
 if(Array.isArray(q.multiDates))for(const dk of q.multiDates)if(typeof dk==='string')libSelectedDates.add(dk)
 $('#smartName').value=item.name
 libProject=q.project||'';libDate=q.date||''
 $('#libFolderName').value=libProject
 $('#libNot').value=(q.exclude||[]).join(', ')
  if($('#libMinDepth'))$('#libMinDepth').value=q.minDepth||'';$('#libDepth').value=q.maxDepth||''
 $('#libExtraSort').selectedIndex=q.order||0
 $('#libSearch').value=q.text||''
 $('#libFilter').value=(q.tags||[]).join(', ')
 $('#libLogic').value=q.any?'some':'every'
 $('#libStatus').value=q.status||''
 $('#smartScope').value=q.scope||''
 for(const el of $('#libQC').children)el.value=q.qc?.[el.dataset.q]||''
 libSelection.clear();drawLibrary()
 e.target.value=''
}
$('#smartScope').onchange=drawLibrary
$('#smartSave').onclick=libRun(async()=>{
 const name=$('#smartName').value.trim()
 if(savedFilters.some(x=>x.name===name)&&!confirm('Replace filter “'+name+'”?'))return
 setFilters(await catalogCall('saveFilter',{name,query:{...smartPredicate,multiDates:[...libSelectedDates]}}))
 libraryNotice('Saved dynamic filter · '+name)
})
$('#smartDelete').onclick=libRun(async()=>{
 const name=$('#smartName').value.trim()
 if(!savedFilters.some(x=>x.name===name))throw Error('Load a saved filter first.')
 if(!confirm('Delete filter “'+name+'”? Volumes will stay in place.'))return
 setFilters(await catalogCall('dropFilter',{name}))
 $('#smartName').value=''
 libraryNotice('Filter removed.')
})
$('#scanSources').onclick=libRun(async()=>{
 let failed=0,done=0
 for(const r of libRows.filter(r=>!r.live&&r.status==='Ready')){
  libraryNotice('Checking source samples · '+(++done))
  try{r.sample=await catalogCall('scan',{id:r.id})}catch{failed++}
 }
 clearLibrary();$('#smartScope').value='duplicates';drawLibrary()
 libraryNotice('Sample matches only. Verify full files before removal. '+failed+' changed or unreadable.',!!failed)
})
$('#relinkFiles').onclick=libRun(async()=>{
 const rows=targets()
 if(rows.some(r=>r.status!=='Offline'||libLoaded(r)))throw Error('Select only offline entries. Close loaded volumes first.')
 if(new Set(rows.map(r=>r.name)).size!==rows.length)throw Error('Relink identical filenames separately.')
 const root=$('#relinkRoot').value,folder=$('#relinkFolder').value.trim().replaceAll('\\','/').replace(/\/+$/,'')
 let items,where
 if(root!==''){
  items=rows.map(r=>({id:r.id,root:Number(root),file:(folder?folder+'/':'')+r.name}))
  where=$('#relinkRoot').selectedOptions[0].text+'/'+folder
 }else{
  const files=JSON.parse(await postLocal('/pick/volumes',''))
  if(!files.length)return
  items=rows.map(r=>{
   const candidates=files.filter(f=>f.name===r.name)
   if(candidates.length!==1)throw Error('Choose exactly one match per name.')
   return {id:r.id,index:candidates[0].index}
  })
  where=files.map(f=>f.label).join('\n')
 }
 if(!confirm('Relink '+items.length+' offline sources using filenames and sampled data? Verify originals first. Saved TSP files stay unchanged.\n'+where))return
 const count=await catalogCall('relink',{items})
 await refreshLibrary();libraryNotice('Reconnected '+count+' sources.')
})
async function loadSmart(){
 setFilters(await catalogCall('collections',{}))
 const roots=$('#relinkRoot')
 roots.replaceChildren(new Option('Choose local files…',''))
 try{
  const paths=local?.streaming?JSON.parse(await postLocal('/stream/roots','{}')):[]
  paths.forEach((p,i)=>roots.add(new Option(p,String(i))))
  if(paths.length&&window.parent!==window&&!local.desktop)roots.selectedIndex=1
 }catch{/* Classic desktop uses the native picker. */}
 roots.onchange=()=>$('#relinkFolder').hidden=roots.value===''
 roots.onchange()
}
async function paintThumbs(){
 if(thumbBusy)return
 thumbBusy=true
 try{
  while(thumbQueue.length&&libraryDialog.open){
   const {canvas,id,epoch}=thumbQueue.shift()
   if(!canvas.isConnected||epoch!==thumbEpoch)continue
   try{
    const image=await catalogCall('thumbnail',{id})
    if(!image||epoch!==thumbEpoch||!canvas.isConnected)continue
    canvas.width=image.w;canvas.height=image.h
    const ctx=canvas.getContext('2d'),im=ctx.createImageData(image.w,image.h),bytes=atob(image.data)
    for(let i=0;i<bytes.length;i++){
     const j=i*4
     im.data[j]=im.data[j+1]=im.data[j+2]=bytes.charCodeAt(i);im.data[j+3]=255
    }
    ctx.putImageData(im,0,0);canvas.hidden=false
   }catch{/* Missing previews must not prevent catalog access. */}
  }
 }finally{thumbBusy=false}
}
const thumbObserver=new IntersectionObserver(entries=>{
 for(const e of entries)if(e.isIntersecting&&e.target.isConnected&&e.target.querySelector("canvas.libThumb")){
  thumbObserver.unobserve(e.target)
  thumbQueue.push({canvas:e.target.querySelector("canvas.libThumb"),id:e.target.dataset.id,epoch:thumbEpoch})
 }
 paintThumbs()
},{root:$('.libScroll'),rootMargin:'100px'})
function smartCells(r,td,name){
 if(!libraryDesktop||libSnapshot||r.live)return
 const star=libNode('button',r.favorite?'★':'☆','libStar')
 star.title=r.favorite?'Remove favorite':'Add favorite'
 star.setAttribute('aria-pressed',!!r.favorite)
 const toggle=libRun(async()=>{
  await catalogCall('update',{items:[{id:r.id,favorite:!r.favorite}]})
  r.favorite=!r.favorite;drawLibrary()
 })
 star.onclick=e=>{e.stopPropagation();toggle()}
 td.append(star)
 if(r.status==='Ready'&&$('#thumbSwitch').checked){
  const canvas=document.createElement('canvas')
  canvas.className='libThumb';canvas.hidden=true;canvas.dataset.id=r.id
  name.prepend(canvas)
  thumbObserver.observe(name)
  name.dataset.id=r.id
 }
 if(smartPredicate.scope==='duplicates')name.append(libNode('small','Group '+r.sample.slice(0,8)))
}
$('#thumbSwitch').onchange=drawLibrary
libraryDialog.addEventListener('close',()=>{thumbObserver.disconnect();thumbEpoch++;thumbQueue=[]})

// Optional TSP2 fields. Only known, passive form controls can be restored.
const projectFields='rollSeed relVersion relOut peetBin motlSubtract modHalf peetOffsets reviewStatus overlayOpacity maskTint maskStyle maskXY maskXZ maskYZ mask3D skipRated requireRatings autoNext coverMode gridSort paintMode qualityMode qualityAhead qualityLimit originalBudget sumSource sumQC sumTitle sumDate sumNotes sumMeta sumUnits sumLength sumPos sumStyle sumLabel sumLayout sumOrder setupBase setupFrom nameMode nameFind nameText barOn barUnit barSize rayOpacity rayPolarity previewBand invert3D'.split(' ')
function projectUI(){
 const panel=$('#galleryView')
 const fast=$('#fastNav[open]')?.session?.()
 const {page}=appState.snapshot()
 return {page,fast,quickDecision,rapid:rapidMode.classList.contains("on"),painting,summaryPage:sumPageIndex,scroll:gridXY.scrollTop,startScroll:$('#startTable').scrollTop,hideLeft:document.body.classList.contains('hideLeft'),hideRight:document.body.classList.contains('hideRight'),labels:!panel.classList.contains('hideReviewLabels'),mode:viewMode,focus:panel.classList.contains('viewFocus'),dock:!panel.classList.contains('hideDock'),
  tools:!panel.classList.contains('hideTools'),guides:!guidesHidden(),rotate:rvRotateOn,
  selected:tomos.map(t=>startSelection.has(t)),drafts:tomos.map(t=>changes.get(t)||null),
  importTarget,mdocPath,mdocs,sectionVersion:2,fields:Object.fromEntries(projectFields.map(id=>{
   const el=$('#'+id);return [id,el.type==='checkbox'?el.checked:el.value]
  })),sections:[...document.querySelectorAll('#startTools details,#summaryTools details,#reviewDock details,#reviewPanel details')].map(d=>d.open)}
}
function restoreProjectUI(ui,entries){
 changes.clear();startSelection.clear();binEdited=false
 mdocs=Array.isArray(ui?.mdocs)?ui.mdocs:[]
 mdocPath=$('#mdocPath').value=ui?.mdocPath||''
 importTarget=ui?.importTarget||null;updateStartTarget()
 entries.forEach((t,i)=>{
  if(ui?.selected?.[i]||!ui&&t.selected)startSelection.add(t)
  const draft=ui?.drafts?.[i]
  if(!draft)return
  if(draft.restore){if(t.previous)changes.set(t,{restore:true});return}
  if(draft.name&&!validTomoName(draft.name))return
  if(draft.spacing&&(!Array.isArray(draft.spacing)||draft.spacing.length!==3||!draft.spacing.every(Science.validSpacing)))return
  if(draft.input!=null&&(!Number.isSafeInteger(draft.input)||draft.input<1))return
  if(draft.target&&(!draft.input||!Number.isSafeInteger(draft.target)||draft.target<=draft.input||draft.target%draft.input))return
  changes.set(t,draft)
 })
 rapidMode.classList.toggle("on",!!ui?.rapid)
 if(!ui)return
 quickDecision=['All','Unreviewed','Keep','Revisit','Exclude'].includes(ui.quickDecision)?ui.quickDecision:'All'
 for(const key of ['hideLeft','hideRight'])if(typeof ui[key]==='boolean')document.body.classList.toggle(key,ui[key])
 for(const id of projectFields){

  const el=$('#'+id),value=ui.fields?.[id]??({barOn:ui.fields?.rvScale,barSize:ui.fields?.rvLength})[id]
  if(typeof value==='boolean'&&el.type==='checkbox')el.checked=value
  else if(id==='coverMode'&&['Auto best slice','XZ Ice Thickness'].includes(value))el.selectedIndex=value==='Auto best slice'?2:8
  else if(typeof value==='string'&&(!el.options||[...el.options].some(o=>o.value===value)))el.value=value
 }
 trimPlanes()
 syncSummaryOptions()
 document.querySelectorAll('#startTools details,#summaryTools details,#reviewDock details,#reviewPanel details').forEach((d,i)=>{
  const extras=ui.fields?.coverMode?[]:[$('#rapidPrefs'),$('#toneTools')]
  if(extras.includes(d))return
  const slot=i+(!ui.sectionVersion&&i>=3?1:0)-(ui.fields?.originalBudget===undefined?1:0)-extras.filter(el=>el.compareDocumentPosition(d)&Node.DOCUMENT_POSITION_FOLLOWING).length
  if(typeof ui.sections?.[slot]==='boolean')d.open=ui.sections[slot]
 })
 $('#galleryView').classList.toggle('viewFocus',!!ui.focus)
 $('#viewFocus').textContent=ui.focus?'Panels':'Focus'
 $('#galleryView').classList.toggle('hideTools',ui.tools===false)
 $('#galleryView').classList.toggle('hideReviewLabels',ui.labels===false)
 setReviewDock(ui.dock!==false)
 if(guidesHidden()!==(ui.guides===false))$('#toggleGuides').click()
}

function placeReviewPoint(point){
 const r=reviewNow(),s=tomos[browsing].stack
 if(!point.every((v,i)=>v>=-.5&&v<s.shape[i]-.5))return
 point=point.map((v,i)=>clamp(v,0,s.shape[i]-1))
 r.cursorXYZ=point
 if(viewMode===4&&r.pin){
  Object.assign(r.pose,{pivot:point.slice(),pan:[0,0],offset:0})
 }
 if(viewMode<3)s.position=point.map(Math.round)
 queueView()
}
$('#rvPin').onclick=()=>{
 const r=reviewNow()
 r.pin=!r.pin
 if(r.pin&&rvFrame)placeReviewPoint(r.cursorXYZ||rvFrame.center.map((n,i)=>clamp(n,0,tomos[browsing].stack.shape[i]-1)))
 queueView()
}
let reviewPress=null
viewXY.addEventListener('pointerdown',e=>{
 reviewPress=e.button===0&&!e.ctrlKey&&!e.metaKey&&!pointFit&&!e.shiftKey?[e.clientX,e.clientY]:null
},true)
viewXY.addEventListener('pointerup',e=>{
 const start=reviewPress;reviewPress=null
 if(!start||Math.hypot(e.clientX-start[0],e.clientY-start[1])>3||browsing<0||viewMode===3)return
 const rect=viewXY.getBoundingClientRect(),x=(e.clientX-rect.left)/rect.width,y=(e.clientY-rect.top)/rect.height
 if(viewMode===4&&rvFrame)return placeReviewPoint(rvFrame.point(x*rvFrame.W-.5,y*rvFrame.H-.5))
 if(viewMode>=3)return
 const [i,j]=viewPlanes[viewMode],s=tomos[browsing].stack,p=s.position.slice()
 p[i]=Math.floor(((x-.5)/reviewZoom()+.5)*s.shape[i])
 p[j]=s.shape[j]-1-Math.floor(((y-.5)/reviewZoom()+.5)*s.shape[j])
 placeReviewPoint(p)
})
function reviewMarker(){
 const marker=$('#rvCursor'),stack=tomos[browsing].stack,p=viewMode===4?(reviewNow().cursorXYZ||rvFrame?.center):stack.position
 marker.hidden=true
 if(!p||viewMode===3)return
 let x,y
 if(viewMode===4){
  const {center,u,v,fx,fy,cx,cy,W,H}=rvFrame
  const delta=qminus(p,center)
  x=(cx+.5+qdot(delta,u)/fx)/W
  y=(cy+.5-qdot(delta,v)/fy)/H
 }else{
  const [i,j]=viewPlanes[viewMode],s=tomos[browsing].stack
  x=.5+((p[i]+.5)/s.shape[i]-.5)*reviewZoom()
  y=.5-((p[j]+.5)/s.shape[j]-.5)*reviewZoom()
 }
 if(x<0||x>1||y<0||y>1)return
 const box=$('#reviewStage').getBoundingClientRect(),area=viewXY.getBoundingClientRect()
 Object.assign(marker.style,{left:area.left-box.left+'px',top:area.top-box.top+'px',width:area.width+'px',height:area.height+'px'})
 const d=window.devicePixelRatio||1,[i,j]=viewPlanes[viewMode]||[0,1]
 marker.style.setProperty('--x',(Math.round(x*area.width*d)/d)+'px')
 marker.style.setProperty('--y',(Math.round(y*area.height*d)/d)+'px')
 marker.style.setProperty('--horizontal',SliceHUD.axes[i]+'6B')
 marker.style.setProperty('--vertical',SliceHUD.axes[j]+'6B')
 marker.hidden=false
}

async function projectVolumeRef(t){
 if(!local)return null
 if(t.index!=null)return postLocal('/project/ref',String(t.index))
 if(t.saved?.key===directoryKey)return postLocal('/project/ref','saved:'+t.saved.saved)
 return null
}
async function previousVolumes(t){
 const list=[]
 for(let v=t.previous;v&&list.length<32;v=v.previous){
  if(v.pendingSource){list.push(...v.pendingSource);break}
  const ref=await projectVolumeRef(v)
  if(!ref)break
  list.push({ref,hash:await fingerprint(v),name:v.name,originalName:v.originalName,lane:v.lane||'active',factor:v.factor,
    leveling:v.leveling,relGrid:v.relGrid,annotationObjects:v.state?.model?.objects||v.annotationObjects,annotationLabels:v.state?.layers||v.annotationLabels,calibration:v.calibration,library:v.library,tags:v.tags,binRecipe:v.binRecipe,review:v.review})
 }
 return list
}
function previousStub(list){
 return Array.isArray(list)&&list.length&&typeof list[0]?.name==='string'?{name:list[0].name,pendingSource:list}:null
}
async function restorePrevious(t){
 if(!t.previous?.pendingSource)return t.previous
 const [item,...rest]=t.previous.pendingSource
 const source=JSON.parse(await postLocal('/project/resolve',item.ref))
 if(!source||await fingerprint(source)!==item.hash)throw Error('Previous volume missing or changed · '+item.name)
 const prior={...source,name:item.name,originalName:item.originalName,lane:item.lane||'active',factor:item.factor,calibration:item.calibration,
   leveling:item.leveling,relGrid:item.relGrid,annotationObjects:item.annotationObjects,annotationLabels:item.annotationLabels,tags:item.tags,library:item.library,binRecipe:item.binRecipe,review:item.review,previous:previousStub(rest)}
 await registerSources([prior],{},true)
 return prior
}

let streamLevel;
// Keep particles in the original grid. A virtual view is a reslice, never a new RELION input.
(() => {
  const box = document.createElement("dialog");
  box.id = "lamella";
  box.setAttribute("aria-label", "Lamella Leveling");
  box.innerHTML = `
<div class="lvTop"><strong>Lamella Leveling</strong><span id="lvName"></span><b id="lvState"></b><button id="lvClose">Close</button></div>
<div id="lvPlanes"><figure><canvas></canvas><figcaption></figcaption></figure><figure><canvas></canvas><figcaption></figcaption></figure><figure><canvas></canvas><figcaption></figcaption></figure></div>
<div id="lvTools">
<output role="status" id="lvStatus"></output><b>01 · Orientation</b>
<div class="lvPair"><button id="lvAuto">Auto Level</button><button id="lvLines">Draw slopes</button></div>
<div id="lvAngles"></div>
<label><input type="checkbox" id="lvFit">Fit Z to estimated band</label>
<div class="lvPair"><label>Lower<input type="number" step="any" id="lvLow"></label><label>Upper<input type="number" step="any" id="lvHigh"></label></div>
<label>Margin per side (%)<input id="lvMargin" type="number" min="0" max="100" value="15"></label>
<p id="lvConfidence"></p><output id="lvInfo"></output>
<div class="lvPair"><button id="lvReset">Reset</button><button id="lvApply" class="on">Apply to View</button></div>
<hr><b>02 · Virtual view</b>
<div class="lvPair"><select id="lvZoom" aria-label="Zoom around cursor"><option value="1">Fit · 1×</option><option value="2">Zoom · 2×</option><option value="4">Zoom · 4×</option><option value="8">Zoom · 8×</option></select><button id="lvGuides" class="on">Guides</button></div>
<label>Contrast<input type="range" min="0.4" max="3" step=".05" value="1" id="lvContrast"></label>
<select id="lvMode" aria-label="Picking mode"><option value="0">Navigate</option><option value="1">Particle · center</option><option value="2">Particle · tail → head</option><option value="3">Particle · tail → head → side</option></select>
<p id="lvHint"></p><button id="lvUndo">Undo last point</button>
<hr><b>03 · Derived volume</b>
<button id="lvGenerate">Generate Leveled Tomogram</button>
<p id="lvFiles"></p></div>`;
  document.body.append(box);
  const q = (id) => box.querySelector("#lv" + id),
    axes = [
      [0, 1, 2],
      [0, 2, 1],
      [1, 2, 0],
    ],
    canvases = [...box.querySelectorAll("canvas")];
  const message = (s) => (q("Status").textContent = s);
  const transform = (m, p) =>
    m.slice(0, 3).map((r) => r[3] + p.reduce((s, x, i) => s + r[i] * x, 0));
  let t,
    dims,
    spacing,
    version,
    g,
    seq = 0,
    timer,
    ready,
    applied,
    writing = false,
    lines,
    points,
    dragLine,
    undo,
    session;
  const slopes = ["XZ", "YZ"].map((label, i) => {
    const el = document.createElement("label");
    el.innerHTML =
      label +
      '° <input type="range" min="-75" max="75" step=".01"><input type="number" min="-75" max="75" step=".01" aria-label="' +
      label +
      ' slope">';
    q("Angles").append(el);
    const [slider, number] = el.children;
    slider.oninput = () => {
      number.value = slider.value;
      edit(true);
    };
    number.oninput = () => {
      slider.value = number.value;
      edit(true);
    };
    return number;
  });
  function putAngles(a) {
    slopes.forEach((el, i) => {
      el.value = +a[i].toFixed(6);
      el.previousElementSibling.value = el.value;
    });
  }
  function settings() {
    const angles = slopes.map((s) => s.valueAsNumber),
      margin = q("Margin").valueAsNumber;
    const band = q("Fit").checked
      ? [q("Low").valueAsNumber, q("High").valueAsNumber]
      : null;
    if (
      !angles.every((n) => Math.abs(n) <= 75) ||
      !(margin >= 0 && margin <= 100) ||
      (band && !(band[0] < band[1]))
    )
      throw Error("Check slopes, margin and Z limits.");
    return { angles, margin, band };
  }
  function load(s) {
    putAngles(s?.angles || [0, 0]);
    q("Fit").checked = !!s?.band;
    q("Margin").value = s?.margin ?? 15;
    q("Low").value = s?.band?.[0] ?? -Math.floor((dims[2] - 1) / 2);
    q("High").value = s?.band?.[1] ?? Math.floor((dims[2] - 1) / 2);
    q("Confidence").textContent =
      "Limits are signed voxels from the rotated center. Full XY coverage.";
  }
  function sync() {
    q("State").textContent = lines
      ? "Draw slopes"
      : applied
        ? "Virtual · original coordinates"
        : "Preview";
    q("Zoom").disabled = !ready || writing || !!lines;
    q("Apply").disabled = !ready || lines || writing;
    q("Mode").disabled = !ready || !applied || writing;
    q("Generate").disabled = q("Mode").disabled;
    q("Undo").disabled = writing || !(points.length || undo.length);
    q("Hint").textContent = lines
      ? "Drag along the lamella in XZ and YZ. Click Finish to preview."
      : !applied
        ? "Scroll to slice. Click to recenter. Apply before picking."
        : (+q("Mode").value
            ? "Click to pick " +
              (["center", "tail", "tail"][+q("Mode").value - 1] || "") +
              ". "
            : "Click to recenter. ") +
          "Scroll to slice · Shift-click to navigate. " +
          (points.length === 1
            ? "Next: head."
            : points.length === 2
              ? "Next: side."
              : "");
    q("Lines").textContent = lines ? "Finish" : "Draw slopes";
    q("Files").textContent = (t.leveling?.files || [])
      .map((f) => f.path)
      .join("\n");
  }
  function call(action, opts = {}) {
    return postLocal(
      "/level",
      JSON.stringify({
        index: t.index,
        dims,
        spacing,
        version,
        action,
        ...opts,
      }),
    ).then(JSON.parse);
  }
  const models = () =>
    t === currentTomo
      ? modSource === volume
        ? objects
        : []
      : t.state?.model?.objects || t.annotationObjects || [];
  function paint() {
    if (!g) return;
    canvases.forEach((canvas, a) => {
      const [i, j, k] = axes[a],
        [w, h, raw] = g.frames[a],
        ctx = canvas.getContext("2d");
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      const rect = canvas.parentNode.getBoundingClientRect(),
        scale = Math.min(
          (rect.width - 4) / g.shape[i],
          (rect.height - 4) / g.shape[j],
        );
      canvas.style.width = g.shape[i] * scale + "px";
      canvas.style.height = g.shape[j] * scale + "px";
      const im = ctx.createImageData(w, h),
        data = atob(raw),
        c = +q("Contrast").value;
      for (let n = 0; n < data.length; n++) {
        const v = 128 + (data.charCodeAt(n) - 128) * c;
        im.data[4 * n] = im.data[4 * n + 1] = im.data[4 * n + 2] = v;
        im.data[4 * n + 3] = 255;
      }
      ctx.putImageData(im, 0, 0);
      canvas.nextElementSibling.textContent =
        ["XY · Z ", "XZ · Y ", "YZ · X "][a] +
        +g.pos[k].toFixed(1) +
        " / " +
        (g.shape[k] - 1);
      const xy = (p) => [
        0.5 + ((p[i] - g.starts[i]) * (w - 1)) / g.spans[i],
        0.5 + (1 - (p[j] - g.starts[j]) / g.spans[j]) * (h - 1),
      ];
      function stroke(u, v, color) {
        ctx.strokeStyle = color;
        ctx.beginPath();
        ctx.moveTo(...u);
        ctx.lineTo(...v);
        ctx.stroke();
      }
      if (q("Guides").classList.contains("on")) {
        const [x, y] = xy(g.pos);
        stroke([0, y], [w, y], "#68e5f073");
        stroke([x, 0], [x, h], "#68e5f073");
      }
      const mark = (p, color) => {
        const u = transform(g.forward, p);
        if (Math.abs(u[k] - g.pos[k]) > 1.5) return;
        ctx.strokeStyle = color;
        ctx.beginPath();
        ctx.arc(...xy(u), 4, 0, Math.PI * 2);
        ctx.stroke();
      };
      ctx.lineWidth = 1.5;
      for (const o of models())
        if (!o.type && o.shown)
          o.items.forEach(([p], n) => {
            mark(p, o.color);
            const r = o.records?.[n];
            if (r?.tail && Math.abs(transform(g.forward, p)[k] - g.pos[k]) <= 2)
              stroke(
                xy(transform(g.forward, r.tail)),
                xy(transform(g.forward, r.head)),
                o.color,
              );
          });
      points.forEach((p) => mark(p, "#ffbf66"));
      if (lines && a && lines[a]) stroke(...lines[a].map(xy), "#ffbf66");
    });
  }
  new ResizeObserver(() => {
    if (box.open) paint();
  }).observe(q("Planes"));
  function refresh(pos = null, auto = false, delay = 0) {
    const id = ++seq;
    clearTimeout(timer);
    ready = false;
    sync();
    message(auto ? "Estimating local profiles…" : "Reslicing…");
    timer = setTimeout(async () => {
      try {
        if (auto) {
          const result = await monitorRun("Auto level · "+t.name,()=>call("auto"));
          if (id !== seq) return;
          version = result.version;
          load({ ...result, margin: +q("Margin").value });
          q("Confidence").textContent =
            result.confidence +
            " confidence · " +
            result.tiles +
            "/64 tiles. Inspect both planes. Limits relative to center.";
        }
        const result = await call("preview", {
          ...settings(),
          pos,
          zoom: +q("Zoom").value,
        });
        if (id !== seq) return;
        g = result;
        version = g.version;
        ready = true;
        q("Info").textContent =
          dims.join(" × ") +
          " → " +
          g.shape.join(" × ") +
          "\nFloat32 · " +
          (g.shape.reduce((n, d) => n * d, 4) / 1048576).toFixed(1) +
          " MiB";
        paint();
        message("");
      } catch (e) {
        if (id === seq) message(e.message);
      }
      if (id === seq) sync();
    }, delay);
  }
  function edit(manual) {
    if (writing) return;
    lines = null;
    points = [];
    applied = false;
    q("Mode").value = "0";
    if (manual)
      q("Confidence").textContent =
        "Manual · Check Z limits relative to center.";
    refresh(null, false, 150);
  }
  for (const id of ["Margin", "Low", "High", "Fit"])
    q(id).oninput = () => {
      if (id === "Low" || id === "High") q("Fit").checked = true;
      edit(false);
    };
  q("Auto").onclick = () => {
    lines = null;
    points = [];
    applied = false;
    q("Mode").value = "0";
    q("Zoom").value = 1;
    refresh(null, true);
  };
  q("Lines").onclick = () => {
    if (lines) {
      const angles = slopes.map((s, i) => {
        const pair = lines[i + 1];
        if (!pair) return 0;
        const [a, b] = pair;
        return (Math.atan((b[2] - a[2]) / (b[i] - a[i])) * 180) / Math.PI;
      });
      if (!angles.every((a) => Math.abs(a) <= 75))
        return message("Draw a shallower line.");
      putAngles(angles);
      edit(true);
    } else {
      q("Zoom").value = 1;
      load(null);
      edit(true);
      lines = {};
      sync();
    }
  };
  q("Reset").onclick = () => {
    q("Zoom").value = 1;
    load(null);
    edit(false);
  };
  q("Zoom").onchange = () => refresh(g?.pos);
  q("Guides").onclick = () => {
    q("Guides").classList.toggle("on");
    paint();
  };
  q("Contrast").oninput = paint;
  q("Mode").onchange = () => {
    points = [];
    paint();
    sync();
  };
  function remember() {
    t.leveling = {
      ...settings(),
      pos: g.pos,
      zoom: +q("Zoom").value,
      files: t.leveling?.files || [],
      forward: g.forward,
      inverse: g.inverse,
      shape: g.shape,
    };
    touchProject();
  }
  q("Apply").onclick = () => {
    remember();
    applied = true;
    sync();
    message("Virtual view saved to session. Save Project to retain it.");
  };
  q("Generate").onclick = async () => {
    const owner=t,dir=directoryKey, files=t.leveling.files
    const payload=JSON.stringify({index:t.index,dims,spacing,version,action:"generate",...settings(),
      relGrid:t.relGrid||null,tomoName:t.relGrid?.name||Runtime.relStem(t.originalName||t.name)})
    const task=deskTask("Level · "+t.name)
    message("Queued · Work can continue. Keep the session open.")
    levelTail=levelTail.then(async()=>{
      task.state="Generating"
      try{
        const result=JSON.parse(await postLocal("/level",payload,dir))
        if(directoryKey===dir && listedGrid(owner)){
          files.push(result)
          const row=tomos.find(x=>sourceGrid(x)===owner)
          if(row){const tile=gridXY.children[tomos.indexOf(row)];if(tile?.entry===row)versionPicker(tile,row)}
          if(switching)appState.project.touch();else touchProject()
          if(t===owner&&box.open){sync();message("Saved transform: "+result.transform)}
        }
        task.finish("Saved · "+result.path)
        if(directoryKey===dir&&listedGrid(owner))$('#batchNote').textContent='Leveled ready · '+owner.name+' · Save project'
      }catch(e){task.finish(e.message,true);if(t===owner&&box.open)message(e.message)}
    })
  }
  let levelTail=Promise.resolve()
  function pick(p) {
    const n = +q("Mode").value;
    let original = transform(g.inverse, p);
    if (original.some((x, i) => x < -0.000001 || x > dims[i] - 1 + 0.000001))
      throw Error("Outside original volume.");
    original = original.map((x, i) => clamp(x, 0, dims[i] - 1));
    const [tail, head, side] = [...points, original];
    if (head) Runtime.direction(tail, head);
    if (side) Runtime.relFrame({ tail, head, side }, spacing);
    if (points.length + 1 < n) {
      points.push(original);
      return;
    }
    const active = t === currentTomo;
    if (active && modSource !== volume) {
      modSource = volume;
      objects = demoModels();
      obj = objects[0];
      instance = -1;
      modHistory = [];
      singleInstance();
    }
    const target = active
      ? objects
      : t.state?.model?.objects || (t.annotationObjects ??= []);
    if (active) modRemember();
    let o = target.find((item) => item.uid === session[n] && !item.locked);
    if (!o) {
      o = Runtime.identify(
        demoObject(
          ["", "Leveled centers", "Leveled axes", "Leveled frames"][n],
          0,
          typeColors[0],
          10,
        ),
      );
      o.paired = n > 1;
      o.full = n === 3;
      target.push(o);
      session[n] = o.uid;
    }
    const i = appendInstance(o);
    o.items[i].push(head ? Runtime.midpoint(tail, head) : tail);
    const r = Runtime.identify(o).records[i];
    if (head) Object.assign(r, { tail, head, side: side || null });
    undo.push({ o, i });
    points = [];
    touchProject();
    if (active) modChoose(o, i, false);
    message("Stored in original Model · " + o.names[i]);
  }
  q("Undo").onclick = () => {
    if (points.length) points.pop();
    else if (undo.length) {
      const { o, i } = undo.pop();
      if (t === currentTomo) modRemember();
      o.items.splice(i, 1);
      o.names.splice(i, 1);
      o.records.splice(i, 1);
      if (t === currentTomo) modChoose(o, -1, false);
      touchProject();
    }
    sync();
    paint();
  };
  canvases.forEach((canvas, a) => {
    const [i, j, k] = axes[a];
    const at = (e) => {
      const r = canvas.getBoundingClientRect(),
        p = g.pos.slice();
      for (const [d, f, n] of [
        [i, (e.clientX - r.left) / r.width, canvas.width],
        [j, 1 - (e.clientY - r.top) / r.height, canvas.height],
      ])
        p[d] = g.starts[d] + clamp((f * n - 0.5) / (n - 1), 0, 1) * g.spans[d];
      return p;
    };
    canvas.onpointerdown = (e) => {
      if (!ready || writing || e.button) return;
      const p = at(e);
      if (lines) {
        if (a) {
          dragLine = a;
          lines[a] = [p, p];
          canvas.setPointerCapture(e.pointerId);
        }
        return;
      }
      if (applied && +q("Mode").value && !e.shiftKey) {
        try {
          pick(p);
        } catch (err) {
          message(err.message);
        }
        paint();
        sync();
      } else refresh(p);
    };
    canvas.onpointermove = (e) => {
      if (lines && dragLine === a) {
        lines[a][1] = at(e);
        paint();
      }
    };
    canvas.onpointerup = canvas.onpointercancel = () => {
      dragLine = null;
    };
    canvas.onwheel = (e) => {
      e.preventDefault();
      if (!g || !ready || writing || lines) return;
      const p = g.pos.slice();
      p[k] = clamp(
        p[k] + Math.sign(e.deltaY) * (e.shiftKey ? 5 : 1),
        0,
        g.shape[k] - 1,
      );
      refresh(p);
    };
  });
  function open(tomo) {
    t = tomo;
    version = null;
    g = null;
    ready = false;
    points = [];
    undo = [];
    lines = null;
    session = {};
    applied = !!t?.leveling;
    q("Mode").value = "0";
    q("Contrast").value = 1;
    q("Zoom").value = t?.leveling?.zoom || 1;
    q("Info").textContent = "";
    q("Files").textContent = "";
    q("Name").textContent = t?.name || "No input";
    box.showModal();
    dims = t === currentTomo && volume ? D : t?.cover?.shape || t?.stack?.shape;
    spacing = t && startSpacing(t);
    q("Tools").scrollTop = 0;
    const reason = t?.variant ? "Select Original on the Gallery card to create another leveled version." : resampledGrid(t)
      ? "This volume was resampled. Open the original grid to level it."
      : !local || t?.index == null || chosen
        ? "Open the original MRC and project folder through the TomoSpace launcher."
        : !dims || !spacing
          ? "Missing dimensions or voxel size. Check the MRC header in Start."
          : "";
    if (reason) {
      q("State").textContent = "Unavailable";
      q("Hint").textContent = q("Confidence").textContent = "";
      message(reason);
      q("Tools")
        .querySelectorAll("button,input,select")
        .forEach((el) => (el.disabled = true));
      return;
    }
    q("Tools")
      .querySelectorAll("button,input,select")
      .forEach((el) => (el.disabled = false));
    load(t.leveling);
    refresh(t.leveling?.pos);
  }
  q("Close").onclick = () => box.close();
  box.oncancel = (e) => {
    if (writing) e.preventDefault();
  };
  box.onkeydown = (e) => {
    e.stopPropagation();
    if (e.ctrlKey && e.code === "KeyT") {
      e.preventDefault();
      q("Guides").click();
    }
  };
  box.onclose = () => {
    seq++;
    clearTimeout(timer);
    if (applied && ready && g) {
      t.leveling.pos = g.pos;
      t.leveling.zoom = +q("Zoom").value;
      touchProject();
    }
    g = null;
    canvases.forEach((c) => (c.width = 1));
  };
  streamLevel=open;
  $("#levelNav").onclick = () => open(currentTomo);
  $("#levelView").onclick = () => open(tomos[browsing]);
})();

// Header reads are independent of the gallery's density queue.

function recordThicknessNm(r){
 const s=r?.review?.slab,live=typeof libLoaded==='function'?libLoaded(r):null
 const z=(live&&typeof startSpacing==='function'&&startSpacing(live)?.[2])||r?.review?.pixelZ
 if(!s||s.method==='Check'||!(z>0))return null
 return Math.round(((s.cuts[1]-s.cuts[0])*z)/10)
}
