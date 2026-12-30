/* === v0.8.9b Unified Single Top-Bar Router with Back History === */
(() => {
  const topBar = document.getElementById("tsShellTop");
  const midSlot = document.getElementById("tsShellMid");
  const backBtn = document.getElementById("tsBtnBack");
  if (!topBar || !midSlot) return;

  // Reparent View contextual tools into #tsShellMid (without filename clutter)
  const vtEl = document.getElementById("viewTools");
  if (vtEl) midSlot.append(vtEl);

  // Initialize #taskToggle with dedicated #taskArrow hover target
  const taskToggle = document.getElementById("taskToggle");
  if (taskToggle && !taskToggle.querySelector("#taskArrow")) {
    const prevTxt = taskToggle.textContent.replace(/[▴▲◆]/g, "").trim() || "Tasks";
    taskToggle.replaceChildren();
    const s = document.createElement("span"); s.id = "taskSummary"; s.textContent = prevTxt;
    const a = document.createElement("span"); a.id = "taskArrow"; a.textContent = "▴"; a.title = "Hover to view background tasks";
    taskToggle.append(s, a);
  }

  const historyStack = [];
  let lastRecordedRoute = null;
  let navigatingBack = false;

  function closeOverlays(keep) {
    if (keep !== "project") {
      const pm = document.getElementById("projectMenu");
      if (pm && !pm.hidden && typeof projectMenu === "function") projectMenu(false);
    }
    if (keep !== "compare" && typeof compareDialog !== "undefined" && compareDialog?.open) {
      compareDialog.close();
    }
    if (keep !== "library" && typeof libraryDialog !== "undefined" && libraryDialog?.open) {
      libraryDialog.close();
    }
  }

  function currentRoute() {
    if (typeof compareDialog !== "undefined" && compareDialog?.open) return "compare";
    if (typeof libraryDialog !== "undefined" && libraryDialog?.open) return "library";
    if (typeof gallery !== "undefined" && gallery?.open) {
      const startPage = document.getElementById("startPage");
      const summaryWs = document.getElementById("summaryWorkspace");
      const galleryView = document.getElementById("galleryView");
      if (startPage && !startPage.hidden) return "start";
      if (summaryWs && !summaryWs.hidden) return "summary";
      if (galleryView && !galleryView.hidden) return "view";
      return "gallery";
    }
    return "navigate";
  }

  function syncShellBar() {
    const r = currentRoute();
    if (!navigatingBack && lastRecordedRoute && lastRecordedRoute !== r) {
      if (historyStack[historyStack.length - 1] !== lastRecordedRoute) {
        historyStack.push(lastRecordedRoute);
        if (historyStack.length > 20) historyStack.shift();
      }
    }
    lastRecordedRoute = r;
    if (backBtn) {
      const prev = historyStack[historyStack.length - 1];
      backBtn.disabled = !prev;
      backBtn.title = prev ? `Back to ${prev.charAt(0).toUpperCase() + prev.slice(1)}` : "Return to previous view";
    }

    const pm = document.getElementById("projectMenu");
    const projectOpen = !!(pm && !pm.hidden);
    const sumTab = document.getElementById("summaryTab");
    const tsSum = document.getElementById("tsTabSummary");
    if (sumTab && tsSum) tsSum.disabled = !!sumTab.disabled;
    const viewTab = document.getElementById("viewTab");
    const tsView = document.getElementById("tsTabView");
    if (viewTab && tsView) tsView.disabled = !!viewTab.disabled;

    topBar.querySelectorAll("[data-route]").forEach((btn) => {
      const route = btn.getAttribute("data-route");
      const isActive = route === "project" ? projectOpen : route === r;
      btn.classList.toggle("active", isActive);
      if (isActive) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    });

    const vt = document.getElementById("viewTools");
    if (vt) vt.hidden = r !== "view";
  }

  function go(route, isBack = false) {
    navigatingBack = isBack;
    if (route === "project") {
      const pm = document.getElementById("projectMenu");
      const willOpen = pm ? pm.hidden : true;
      if (typeof projectMenu === "function") projectMenu(willOpen);
      navigatingBack = false;
      syncShellBar();
      return;
    }
    if (route === "library") {
      closeOverlays("library");
      if (typeof libraryDialog !== "undefined" && !libraryDialog.open) {
        document.getElementById("openLibrary")?.click();
      }
      setTimeout(() => { navigatingBack = false; syncShellBar(); }, 0);
      return;
    }
    if (route === "compare") {
      closeOverlays("compare");
      if (typeof openCompare === "function") openCompare();
      setTimeout(() => { navigatingBack = false; syncShellBar(); }, 0);
      return;
    }
    if (route === "navigate") {
      closeOverlays("navigate");
      if (typeof gallery !== "undefined" && gallery.open) {
        if (typeof browsing !== "undefined" && browsing >= 0 && typeof navigateXY === "function") {
          navigateXY(browsing);
        } else if (typeof tomos !== "undefined" && tomos.length && !currentTomo && typeof navigateXY === "function") {
          const idx = Math.max(0, tomos.findIndex((t) => t.selected));
          navigateXY(idx);
        } else if (typeof closeGallery === "function") {
          closeGallery();
        }
      }
      setTimeout(() => { navigatingBack = false; syncShellBar(); }, 0);
      return;
    }
    closeOverlays("gallery");
    if (route === "start") {
      if (typeof gallery !== "undefined" && !gallery.open) {
        document.getElementById("navStart")?.click();
      } else {
        document.getElementById("startTab")?.click();
      }
    } else if (route === "gallery") {
      if (typeof gallery !== "undefined" && !gallery.open) {
        document.getElementById("galleryBtn")?.click();
      } else {
        document.getElementById("galleryTab")?.click();
      }
    } else if (route === "view") {
      if (typeof gallery !== "undefined" && !gallery.open) {
        document.getElementById("navView")?.click();
      } else {
        document.getElementById("viewTab")?.click();
      }
    } else if (route === "summary") {
      if (typeof gallery !== "undefined" && !gallery.open) {
        document.getElementById("navSummary")?.click();
      } else {
        document.getElementById("summaryTab")?.click();
      }
    }
    setTimeout(() => { navigatingBack = false; syncShellBar(); }, 0);
  }

  function back() {
    while (historyStack.length) {
      const prev = historyStack.pop();
      if (prev && prev !== currentRoute()) {
        go(prev, true);
        return;
      }
    }
    syncShellBar();
  }

  topBar.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-route]");
    if (!btn || btn.disabled) return;
    go(btn.getAttribute("data-route"));
  });
  backBtn?.addEventListener("click", back);

  document.getElementById("tsBtnAddTomo")?.addEventListener("click", (e) => {
    closeOverlays();
    if (typeof window.triggerAddTomos === "function") {
      window.triggerAddTomos(e);
    } else {
      document.getElementById("galleryAdd")?.click();
    }
  });

  window.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (typeof compareDialog !== "undefined" && compareDialog?.open) {
      e.preventDefault();
      compareDialog.close();
      syncShellBar();
      return;
    }
    if (typeof libraryDialog !== "undefined" && libraryDialog?.open) {
      e.preventDefault();
      libraryDialog.close();
      syncShellBar();
      return;
    }
  }, true);

  const mo = new MutationObserver(() => syncShellBar());
  for (const el of [
    document.getElementById("gallery"),
    document.getElementById("library"),
    document.getElementById("compare81"),
    document.getElementById("projectMenu"),
    document.getElementById("startPage"),
    document.getElementById("galleryView"),
    document.getElementById("summaryWorkspace"),
    document.getElementById("summaryTab"),
    document.getElementById("viewTab"),
  ]) {
    if (el) mo.observe(el, { attributes: true, attributeFilter: ["open", "hidden", "disabled", "class"] });
  }
  window.TomoSpaceRouter = { go, back, current: currentRoute, sync: syncShellBar, history: historyStack };
  syncShellBar();
})();


/* === TomoSpace v0.9.3d: Library Del Removal & Unified Input Router === */
let _libDeleting = false;
async function deleteLibrarySelected() {
  if (_libDeleting || libSnapshot || !libSelection.size) return;
  const picked = libRows.filter(r => libSelection.has(r.id));
  if (!picked.length) return;
  if(!confirm("Remove "+picked.length+" record(s) from the shared project Library and this session? Other sessions may lose catalog access. Original files stay on disk."))return;
  _libDeleting = true;
  try {
    const catalogIds = picked.filter(r => !String(r.id).startsWith("local-")).map(r => r.id);
    let delRes = null;
    if (libraryDesktop && catalogIds.length) {
      delRes = await catalogCall("delete", { ids: catalogIds });
    }
    const idSet = new Set(picked.map(r => r.id));
    let removedSession = 0;
    const removedSessionItems = [];
    const toRemove = new Set();
    for (const t of tomos) {
      if (picked.some(r => r.live === t || (t.library?.id && idSet.has(t.library.id)))) toRemove.add(t);
    }
    if (currentTomo && toRemove.has(currentTomo)) {
      const next = tomos.find(t => !toRemove.has(t));
      if (next) { try { await switchTomo(next); } catch {} }
      else { currentTomo = null; volume = null; }
    }
    for (let i = tomos.length - 1; i >= 0; i--) {
      if (toRemove.has(tomos[i])) {
        removedSessionItems.push({ item: tomos[i], idx: i });
        tomos.splice(i, 1);
        removedSession++;
      }
    }
    appState.project.rememberDeletion(directoryKey, "library", { rows: delRes?.rows || [], sessionItems: removedSessionItems.reverse() });
    for (const id of idSet) libSelection.delete(id);
    if (removedSession) {
      for (const { item } of removedSessionItems) {
        if (typeof changes !== "undefined") changes.delete(item);
        if (typeof startSelection !== "undefined") startSelection.delete(item);
      }
      listTomos();
      if (typeof gridXY !== "undefined" && gridXY) {
        gridXY.replaceChildren();
        if (tomos.length && typeof appendGalleryTile === "function") {
          tomos.forEach((entry, idx) => appendGalleryTile(entry, idx));
          if (typeof filterCards === "function") filterCards();
        }
        if (typeof syncGallerySelection === "function") syncGallerySelection();
      }
      if (typeof gallery !== "undefined" && gallery?.open) {
        if (typeof browsing !== "undefined" && browsing >= 0 && !tomos[browsing]) {
          if (tomos.length && typeof showGallery === "function") showGallery();
          else if (typeof openStart === "function") openStart();
        } else if (!$("#startPage")?.hidden && typeof refreshStart === "function") {
          refreshStart();
        }
      }
      if (typeof appState !== "undefined" && appState.project) appState.project.revision++;
    }
    await refreshLibrary();
    const note = $("#libNote");
    if (note) note.textContent = "Removed " + picked.length + " from Library (Ctrl+Z to undo · original files untouched)";
  } catch (err) {
    const note = $("#libNote");
    if (note) note.textContent = "Remove failed · " + (err?.message || err);
  } finally {
    _libDeleting = false;
  }
}
if ($("#libDelete")) $("#libDelete").onclick = () => deleteLibrarySelected();

function tsActivePage() {
  if (typeof library !== "undefined" && library?.open) return "library";
  if (typeof gallery !== "undefined" && gallery?.open) {
    if (!$("#startPage")?.hidden) return "start";
    if (!$("#summaryWorkspace")?.hidden) return "summary";
    if (typeof browsing !== "undefined" && browsing >= 0) return "view";
    return "gallery";
  }
  return "navigate";
}
window.addEventListener("keydown", (e) => {
  if (e.defaultPrevented || e.repeat) return;
  if (e.target && e.target.closest && e.target.closest("input,textarea,select,[contenteditable=true]")) return;
  const page = tsActivePage();
  if((page==='start'||page==='gallery')&&(e.ctrlKey||e.metaKey)&&!e.altKey&&
     ((e.shiftKey&&e.code==='KeyZ')||e.code==='KeyY')){
    e.preventDefault();e.stopImmediatePropagation();sessionHistory(true);return
  }
  if (page === "navigate" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && e.code === "KeyB") {
    const bmBtn = document.getElementById("navBookmarkAdd");
    if (bmBtn && !bmBtn.disabled) {
      e.preventDefault();
      e.stopImmediatePropagation();
      bmBtn.click();
      return;
    }
  }
  if (e.key === "Delete" && page === "library") {
    if (typeof libSelection !== "undefined" && libSelection.size > 0) {
      e.preventDefault();
      e.stopImmediatePropagation();
      deleteLibrarySelected();
    }
  }
  if (e.key === "Delete" && page === "gallery") {
    if (typeof removeGallerySelected === "function" && tomos.some((t) => t.selected)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      removeGallerySelected();
    }
  }
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.code === "KeyZ" || e.key.toLowerCase() === "z")) {
    if (page === "gallery" || page === "start") {
      e.preventDefault();e.stopImmediatePropagation();sessionHistory(false);return;
    }
    if (page !== "library" || _libDeleting) return;
    const history = appState.project.deletionHistory(directoryKey);
    if (history.library.length) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const batch = history.library.pop();
      _libDeleting = true;
      (async () => {
        try {
          if (libraryDesktop && batch.rows?.length) {
            await catalogCall("restore_deleted", { rows: batch.rows });
          }
          if (history !== appState.project.deletionHistory(directoryKey)) return;
          for (const { item, idx } of (batch.sessionItems || [])) {
            if (!tomos.includes(item)) tomos.splice(Math.min(idx, tomos.length), 0, item);
          }
          if (batch.sessionItems?.length && typeof listTomos === "function") {
            listTomos();
            if (typeof gridXY !== "undefined" && gridXY) {
              gridXY.replaceChildren();
              if (typeof appendGalleryTile === "function") tomos.forEach((entry, idx) => appendGalleryTile(entry, idx));
              if (typeof filterCards === "function") filterCards();
              if (typeof syncGallerySelection === "function") syncGallerySelection();
            }
            if (!$("#startPage")?.hidden && typeof refreshStart === "function") refreshStart();
          }
          await refreshLibrary();
          const note = $("#libNote");
          if (note) note.textContent = "Restored " + Math.max(batch.rows?.length || 0, batch.sessionItems?.length || 0) + " item(s) to Library";
        } catch (err) {
          const note = $("#libNote");
          if (note) note.textContent = "Undo failed · " + (err?.message || err);
        } finally {
          _libDeleting = false;
        }
      })();
    }
  }
}, true);
