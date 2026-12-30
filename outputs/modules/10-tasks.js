const deskTasks = [],
  desk = document.createElement("section");
let lastStream = null;
function deskButton(label, fn, id) {
  const b = document.createElement("button");
  b.textContent = label;
  b.onclick = fn;
  if (id) b.id = id;
  return b;
}
function deskTask(name) {
  const j = {
    name,
    state: "Queued",
    finish(state = "Complete", error = false) {
      Object.assign(j, { state, error, done: true });
      const completed = deskTasks.filter((x) => x.done);
      if (completed.length > 24)
        deskTasks.splice(deskTasks.indexOf(completed[0]), 1);
    },
  };
  deskTasks.unshift(j);
  return j;
}
async function monitorRun(name, fn) {
  const task = deskTask(name);
  task.state = "Running";
  try {
    const result = await fn();
    task.finish();
    return result;
  } catch (e) {
    task.finish(e.message, true);
    throw e;
  }
}
desk.id = "taskDesk";
desk.innerHTML =
  '<span></span><div><button id="taskToggle" aria-expanded="false"></button><section id="jobPopover"><div class="line"><strong>Background tasks</strong><button id="pauseJobs">Pause queue</button><button id="clearJobs">Clear finished</button></div><small></small><div id="taskRows"></div></section></div>';
document.body.append(desk);
$("#pauseJobs").onclick = (e) => {
  queuePaused = !queuePaused;
  e.target.textContent = queuePaused ? "Resume queue" : "Pause queue";
  if (!queuePaused){pumpOriginals();Motion3D.resume()}
  paintDesk();
};
$("#taskToggle").onclick = () => {
  $("#taskToggle").setAttribute(
    "aria-expanded",
    desk.classList.toggle("pinned"),
  );
  paintDesk();
};
$("#clearJobs").onclick = () => {
  for (let i = deskTasks.length - 1; i >= 0; i--)
    if (deskTasks[i].done) deskTasks.splice(i, 1);
  paintDesk();
};
let deskOnline = true;
async function deskHeartbeat() {
  if (!local || !tomos.length || document.hidden) return;
  try {
    const r = await fetch("/status/ping", {
      method: "POST",
      headers: { "X-TomoSpace": local.key, "X-Directory": directoryKey },
      signal: AbortSignal.timeout(5000),
    });
    deskOnline = r.ok;
    if (r.ok && offline) {
      offline = false;
      setDestination();
    }
  } catch {
    deskOnline = false;
  }
}
setInterval(deskHeartbeat, 15000);
const gigabytes = (n) => (n / 2 ** 30).toFixed(2) + " GiB";
const deskSourceRows = new WeakMap();
function deskSourceRow(t) {
  if (!deskSourceRows.has(t)) deskSourceRows.set(t, {});
  return deskSourceRows.get(t);
}
function paintDesk() {
  const parent =
    document.querySelector(
      "dialog:modal:is(#lamella,#fastNav,#compare81,#particles81)",
    ) ||
    (libraryDialog.open
      ? libraryDialog
      : gallery.open
        ? gallery
        : document.body);
  if (desk.parentNode !== parent) parent.append(desk);
  desk.hidden = !tomos.length && !importPending && !deskTasks.length;
  const tasks = [...originals.values()];
  const visibleJobs = tomos.filter((t) => !originalJob(t));
  const loaded =
    tasks.filter((j) => j.volume).length +
    visibleJobs.filter((t) => t.stack?.full || (t === currentTomo && volume))
      .length;
  const stream = $("#fastNav[open]")?.session?.();
  const t = stream
    ? tomos[stream.index]
    : gallery.open
      ? tomos[browsing]
      : currentTomo;
  const active =
    tasks.filter((j) => !j.done).length +
    deskTasks.filter((j) => !j.done).length +
    importPending;
  desk.firstChild.textContent = [
    local ? (deskOnline ? "● Connected" : "● Disconnected") : "Local",
    appState.project.name || "Session",
    t && t.name + " · " + gridTitle(t),
    t &&
      (browsing >= 0 && t.stack
        ? "Z " + t.stack.position[2]
        : t === currentTomo
          ? "XYZ " + P.map(Math.round).join(", ")
          : ""),
    t && binInfo(t) ? "Bin " + binInfo(t) + "×" : "",
    projectBusy
      ? "Project busy…"
      : appState.project.dirty
        ? "Unsaved"
        : appState.project.name
          ? "Saved"
          : "",
  ]
    .filter(Boolean)
    .join("   /   ");
  const n =
    tasks.filter((j) => j.error).length +
    deskTasks.filter((j) => j.error).length;
  {
    const _tb = $("#taskToggle");
    const _txt =
      (queuePaused ? "Paused · " : "") +
      loaded +
      "/" +
      (tasks.length + visibleJobs.length) +
      " ready · " +
      active +
      " tasks" +
      (runningOriginal ? " · " + runningOriginal.percent + "%" : "") +
      (n ? " · " + n + " failed" : "");
    const _arrow = desk.classList.contains("pinned") ? "◆" : "▴";
    let _s = _tb.querySelector("#taskSummary"), _a = _tb.querySelector("#taskArrow");
    if (!_s || !_a) {
      _tb.replaceChildren();
      _s = document.createElement("span"); _s.id = "taskSummary";
      _a = document.createElement("span"); _a.id = "taskArrow"; _a.title = "Hover to view background tasks";
      _tb.append(_s, _a);
    }
    _s.textContent = _txt;
    _a.textContent = _arrow;
  }
  if (gallery.open && !gridXY.hidden)
    for (const tile of gridXY.children) {
      const x = tile.entry;
      if (!x?.stack) continue;
      const tag = tile.querySelector(".progress");
      const state =
        x.stack.full || (x === currentTomo && volume && !volume.streaming) || originalJob(x)?.volume
          ? "✓ Ready"
          : originalStatus(x) || "Preview";
      if (tag && tag.textContent !== state) tag.textContent = state;
    }
  if (!desk.matches(".pinned,:hover")) return;
  const total = (k) =>
    tasks.reduce(
      (s, j) => s + (k === "file" ? j.file?.size || 0 : j.volume ? j.bytes : 0),
      0,
    );
  $("#jobPopover small").textContent =
    "Decoded " +
    gigabytes(total("volume")) +
    " / " +
    $("#originalBudget").value +
    " GiB · Files " +
    gigabytes(total("file")) +
    " · Pause affects pending preloads";
  const rows = $("#taskRows"),
    live = new Set();
  function line(key, name, state, action, label) {
    let el = key.deskRow;
    if (!el) {
      el = key.deskRow = document.createElement("div");
      el.innerHTML = "<span></span><b></b><button></button>";
    }
    live.add(el);
    if (!el.isConnected) rows.append(el);
    const [a, b, c] = el.children;
    a.textContent = a.title = name;
    b.textContent = b.title = state;
    b.classList.toggle("bad", !!key.error);
    c.hidden = !action;
    c.onclick = action;
    c.textContent = label || "";
  }
  const stats = appState.performance ??= {};
  const movie = cine || appState.playback;
  const mb=n=>Math.round((n||0)/1048576);
  line(stats, "Slice cache · View / Navigate / local boxes", [streamBytes,volume?._bytes,subvolumeBytes].map(mb).join(" / ")+" MiB");
  if(movie)line(stats.movie??={}, cine?"Playing":"Last playback", (movie.fps||0).toFixed(1)+" fps · p95 "+(movie.p95||0).toFixed(1)+" ms");
  if(local?.streaming && (!stats.last || Date.now()-stats.last>4000) && !stats.busy){
    stats.busy=true;stats.last=Date.now();
    new window.VolumeAPI(local.key,directoryKey).request("/stream/stats",{}).then(r=>r.json()).then(s=>{stats.info=s}).catch(()=>{stats.info=null}).finally(()=>stats.busy=false);
  }
  if(stats.info){
    const s=stats.info;
    line(stats.server??={}, "Server · "+s.engine+" · RAM "+mb(s.rss)+" MiB", s.hits+" hits · "+s.loads+" reads");
  }
  for (const t of visibleJobs) {
    const state =
      t.stack?.full || (t === currentTomo && volume)
        ? "Ready"
        : t.stack
          ? "Preview"
          : t.cover
            ? "Decoding"
            : warming
              ? "Checking header"
              : "Unavailable";
    line(deskSourceRow(t), "Input · " + t.name, state);
  }
  if (importPending) line(desk, "Import batches", String(importPending));
  for (const j of deskTasks) line(j, j.name, j.state);
  for (const j of [
    runningOriginal,
    ...pendingOriginals,
    ...tasks.filter((j) => j.done),
  ].filter(Boolean)) {
    const x = j.t,
      rate =
        j === runningOriginal && x.streamHeader
          ? Math.round(
              (x.streamHeader.size * j.percent) /
                100 /
                1048576 /
                Math.max(0.1, (performance.now() - j.started) / 1000),
            )
          : 0;
    line(
      j,
      "Preload · " + x.name + " · " + gridTitle(x),
      j.error || originalStatus(x) + (rate ? " · " + rate + " MiB/s" : ""),
      j.error || pendingOriginals.includes(j)
        ? () => {
            heldVolumes.delete(x);
            startOriginal(x, false, true);
            paintDesk();
          }
        : null,
      j.error ? "Retry" : "Next",
    );
  }
  for (const row of [...rows.children]) if (!live.has(row)) row.remove();
  $("#taskRows").toggleAttribute("data-empty", !live.size);
}
setInterval(paintDesk, 400);
desk.onmouseenter = paintDesk;
const returnNav = deskButton(
  "↩ Navigate",
  () => {
    if (browsing >= 0) {
      if (tomos[browsing] === currentTomo) {
        rvFlush();
        closeGallery();
      } else navigateXY(browsing);
    } else if (currentTomo) {
      closeGallery();
    } else {
      navigateXY(
        tomos.findIndex((t) => t.stack && t.selected) >= 0
          ? tomos.findIndex((t) => t.stack && t.selected)
          : tomos.findIndex((t) => t.stack),
      );
    }
  },
  "returnNavigate",
);
returnNav.title = "Open full Navigate workspace";
$("#galleryAdd").before(returnNav);
let rapidIndex = -1;
const rapidMode = deskButton(
  "Rapid QC",
  () => {
    rapidMode.classList.toggle("on");
    rapidIndex = -1;
    rapidHighlight();
    syncReviewLock();
    $("#rvStatus").textContent = rapidMode.classList.contains("on")
      ? "1 / 2 prev / next · Tab 5 fields → Done · Z X C rate · Space snapshot · B mark · Ctrl+Z undo"
      : "";
  },
  "rapidQC",
);
$("#qcBody").before(rapidMode);
const rapidPrefs = document.createElement("details");
rapidPrefs.id = "rapidPrefs";
rapidPrefs.innerHTML =
  '<summary>Rapid options</summary><label><input type="checkbox" id="skipRated"> Skip completed</label><label><input type="checkbox" id="requireRatings"> Require all five fields</label><label><input type="checkbox" id="autoNext" checked> Advance on Done</label>';
rapidMode.after(rapidPrefs);
rapidPrefs.onchange = () => syncReviewLock();
function rapidNext(delta) {
  const sequence = chosenViews();
  for (
    let i = sequence.indexOf(browsing) + delta;
    i >= 0 && i < sequence.length;
    i += delta
  ) {
    const idx = sequence[i];
    if (!$("#skipRated").checked || !tomos[idx].review?.done) {
      showXY(idx);
      return;
    }
  }
  $("#rvStatus").textContent = "No more matching volumes";
}
function rapidRows() {
  const rows = Array.from($("#qcFields").children);
  const gradeRow = $("#qcGradeRow");
  if (gradeRow) rows.push(gradeRow);
  return rows;
}
function rapidHighlight() {
  rapidRows().forEach((el, i) =>
    el.classList.toggle(
      "rapidActive",
      rapidMode.classList.contains("on") && i === rapidIndex,
    ),
  );
}
function rapidKey(e) {
  if (
    !rapidMode.classList.contains("on") ||
    browsing < 0 ||
    !$("#summaryWorkspace").hidden ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    e.target.closest(
      "textarea,input:not([type=range]),select,[contenteditable]",
    )
  )
    return false;
  if (
    ![
      "Tab",
      "KeyZ",
      "KeyX",
      "KeyC",
      "Space",
      "KeyB",
      "Digit1",
      "Digit2",
    ].includes(e.code)
  )
    return false;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (e.repeat || rvBusy) return true;
  const rows = rapidRows(),
    total = rows.length;
  if (e.code === "Tab") {
    $("#qcBox").open = true;
    setReviewDock(true);
    if (!e.shiftKey && rapidIndex === total - 1 && reviewNow().grade) {
      if (!$("#rvDone").disabled) {
        $("#rvDone").click();
        return true;
      }
      $("#rvStatus").textContent = "Complete all required fields before Done";
    }
    rapidIndex =
      rapidIndex < 0
        ? e.shiftKey
          ? total - 1
          : 0
        : (rapidIndex + (e.shiftKey ? total - 1 : 1)) % total;
    rapidHighlight();
    rows[rapidIndex]?.scrollIntoView({ block: "nearest" });
  } else if (e.code === "Space") $("#rvShot").click();
  else if (e.code === "KeyB") $("#rvBookmark").click();
  else if (e.code.startsWith("Digit")) rapidNext(e.code === "Digit1" ? -1 : 1);
  else if (lockedReview())
    $("#rvStatus").textContent = "Review locked · Double-click Quality to edit";
  else {
    if (rapidIndex < 0) rapidIndex = 0;
    rapidHighlight();
    const idx = ["KeyZ", "KeyX", "KeyC"].indexOf(e.code);
    if (rapidIndex < qcChoices.length) {
      const [key, , options] = qcChoices[rapidIndex];
      if (reviewNow()[key] !== options[idx])
        rows[rapidIndex].querySelectorAll("button")[idx].click();
    } else {
      const grades = ["Bad", "Medium", "Good"];
      if (reviewNow().grade !== grades[idx])
        $("#gradeBar").querySelectorAll("[data-grade]")[idx].click();
    }
  }
  return true;
}
const marksBox = document.createElement("details");
marksBox.id = "navBookmarks";
marksBox.open = true;
marksBox.innerHTML = '<summary>BOOKMARKS <small id="bookmarkTotal">0</small></summary><button type="button" id="navBookmarkAdd" title="Add bookmark (B)">+ Bookmark</button><div id="navMarksList"></div>';
$("#layerGroup").after(marksBox);
function navMark(t, p) {
  const r = reviewOf(t),
    xyz = p.slice(),
    shape = (t.stack?.shape || D).slice(),
    pose = {
      angles: [0, 0, 0],
      pivot: xyz.slice(),
      offset: 0,
      pan: [0, 0],
      zoom: 1,
    };
  r.marks.push({
    name: "Mark " + (r.marks.length + 1),
    meta: {
      xyz,
      cursor: xyz.slice(),
      parentXYZ: xyz.slice(),
      position: xyz[2],
      mode: 0,
      plane: "XY",
      shape,
      zoom: 1,
      pose,
      projection: t.stack?.angles?.slice() || [-20, 24, 0],
      angles: [0, 0, 0],
      tomo: t.name,
      spacing: startSpacing(t)?.slice(),
      created: new Date().toISOString(),
    },
  });
  touchProject();
  if (t === tomos[browsing]) rvList();
}
function showNavMarks() {
  const t = currentTomo,
    r = t ? reviewOf(t) : null,
    marks = r?.marks || [],
    shots = r?.shots || [],
    root = marksBox.querySelector("#navMarksList");
  const totalEl = marksBox.querySelector("#bookmarkTotal");
  if (totalEl) totalEl.textContent = String(marks.length + shots.length);
  const addBtn = marksBox.querySelector("#navBookmarkAdd");
  if (addBtn) {
    addBtn.disabled = !t;
    addBtn.onclick = () => {
      if (!t) return;
      navMark(t, P);
      showNavMarks();
    };
  }
  if (!root) return;
  root.replaceChildren();
  for (const item of [...marks, ...shots]) {
    const row = document.createElement("div");
    row.className = "line";
    const jump = document.createElement("button");
    jump.type = "button";
    const zVal = item.meta?.xyz ? Math.round(item.meta.xyz[2]) : 0;
    jump.textContent = (item.png ? "▣ " : "◆ ") + zVal;
    jump.title = item.meta?.xyz
      ? "Jump to XYZ " + item.meta.xyz.map(Math.round).join(", ")
      : "Jump to bookmark";
    jump.onclick = () => {
      if (!t || !item.meta?.xyz) return;
      P = gridCursor(t, item.meta.xyz);
      promote(0);
      render();
    };
    const name = document.createElement("input");
    name.value = item.name || "";
    name.maxLength = 80;
    name.setAttribute("aria-label", "Bookmark label");
    name.oninput = () => {
      item.name = name.value;
      touchProject();
      if (t === tomos[browsing] && typeof rvList === "function") rvList();
    };
    name.onkeydown = (e) => {
      e.stopPropagation();
      if (e.key === "Enter") name.blur();
    };
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "×";
    remove.title = "Remove bookmark";
    remove.onclick = () => {
      const list = item.png ? r.shots : r.marks;
      const idx = list.indexOf(item);
      if (idx >= 0) list.splice(idx, 1);
      touchProject();
      showNavMarks();
      if (t === tomos[browsing] && typeof rvList === "function") rvList();
      const undo = document.createElement("button");
      undo.type = "button";
      undo.className = "navMarkUndo";
      undo.textContent = "Undo removal";
      undo.onclick = () => {
        list.splice(idx, 0, item);
        touchProject();
        showNavMarks();
        if (t === tomos[browsing] && typeof rvList === "function") rvList();
      };
      root.prepend(undo);
    };
    row.append(jump, name, remove);
    root.append(row);
  }
}
showNavMarks();
marksBox.ontoggle = showNavMarks;

// Score and mask files are references, never additional project volumes.
