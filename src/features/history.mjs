import { appendRevision } from "../app/history.mjs";
// Live dependencies: $, activeLayer, copyDisplay, currentImage, drag, draw, drawStack, exporting, historyGesture, historyROI, imageStack, items, logbook, managerUndo, measureUndo, measuring, movePreview, paintUndo, painting, pending, provenance, refreshHistory, removed, render, rewinding, ruler, segActive, sequence, switching, useImage
export function createHistory(ctx) {
  function latestUndo() {
    if (ctx.movePreview) return { type: "preview" };
    if (ctx.measuring && ctx.ruler?.waiting) return { type: "point" };
    if (ctx.pending)
      return { type: ctx.historyROI.length ? "draftEdit" : "draft" };
    let latest = { stamp: 0 };
    function consider(type, stamp, item) {
      if (stamp > latest.stamp) latest = { type, stamp, item };
    }
    consider("manager", ctx.managerUndo.at(-1)?.stamp);
    if (ctx.logbook?.pos > 0)
      consider("history", ctx.logbook.entries[ctx.logbook.pos].stamp);
    consider("spatial", ctx.paintUndo.at(-1)?.stamp);
    consider("measure", ctx.measureUndo.at(-1)?.stamp);
    consider("deleted", ctx.removed.at(-1)?.stamp);
    for (const m of ctx.items) {
      consider("create", m.created, m);
      consider("geometry", m.history.at(-1)?.stamp, m);
    }
    return latest;
  }
  function jump7(i) {
    const h = ctx.logbook,
      entry = h?.entries[i];
    if (
      !entry ||
      ctx.drag ||
      ctx.pending ||
      ctx.draw ||
      ctx.exporting ||
      ctx.switching ||
      i === h.pos
    )
      return;
    ctx.rewinding = true;
    const keep = ctx.painting,
      manual = ctx.segActive;
    try {
      h.pos = i;
      ctx.imageStack = entry.rows.map(snapshot7);
      const row = ctx.imageStack.find((r) => r.uid === entry.uid);
      ctx.drawStack();
      ctx.useImage(row, false);
      ctx.painting = keep && !!ctx.activeLayer;
      ctx.segActive = manual && ctx.painting;
      ctx.refreshHistory();
      ctx.render();
    } finally {
      ctx.rewinding = false;
    }
  }
  function snapshot7(row) {
    return {
      uid: row.uid,
      name: row.name,
      locked: row.locked,
      base: row.base,
      trace: row.trace,
      ancestors: row.ancestors,
      state: ctx.copyDisplay(row.state),
    };
  }
  function record7(title, row, group = "", detail = "") {
    if (!ctx.logbook || ctx.rewinding || !ctx.currentImage) return;
    const h = ctx.logbook,
      previous = h.entries[h.pos],
      now = Date.now();
    const combine = !!(
      group &&
      previous?.group === group &&
      previous.uid === row?.uid &&
      previous.gesture === ctx.historyGesture &&
      h.pos === h.entries.length - 1 &&
      now - previous.time < 1200
    );
    if (combine && title.includes(" → "))
      title =
        previous.title.split(" → ")[0] + " → " + title.split(" → ").at(-1);
    if (row && !row.locked) {
      const prev = combine ? row.trace?.prev : row.trace;
      row.trace = {
        title: title + (detail ? " · " + detail : ""),
        prev,
        count: (prev?.count || 0) + 1,
      };
    }
    const rows = ctx.imageStack.map((r) => {
      const old = previous?.rows.find((o) => o.uid === r.uid);
      return old && r !== row && old.name === r.name ? old : snapshot7(r);
    });
    const entry = {
      title,
      detail,
      time: now,
      rows,
      uid: ctx.currentImage.uid,
      name: ctx.currentImage.name,
      group,
      gesture: ctx.historyGesture,
      stamp: previous ? ++ctx.sequence : 0,
    };
    appendRevision(h, entry, combine);
    if (h.pos > 0) ctx.$("#undo").disabled = false;
    ctx.refreshHistory();
    for (const el of ctx.$("#imageRows").children)
      if (el.querySelector("details")?.open)
        ctx.provenance(el.layer, el.querySelector(".traceBody"));
  }
  return { latestUndo, jump7, snapshot7, record7 };
}
