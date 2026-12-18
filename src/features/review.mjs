// Live dependencies: browsing, clamp, drawReviewSlab, editReview, lockedReview, reviewNow, reviewZoom, rvFrame, rvRound, startSpacing, syncReviewLock, tomos, touchProject, viewMode, viewPlanes, viewXY, volumeOptions
import { expandSlab } from "./library.mjs";
export function createReview(ctx) {
  function changeReview() {
    const r = ctx.reviewNow();
    if (r.done) {
      r.done = false;
      ctx.editReview = null;
      ctx.syncReviewLock();
    }
    ctx.touchProject();
  }
  function reviewGrade() {
    const grade = ctx.reviewNow().grade;
    for (const b of document.querySelectorAll("#gradeBar [data-grade]"))
      b.setAttribute("aria-pressed", b.textContent === grade);
    ctx.syncReviewLock();
  }
  function galleryQC(tile) {
    tile.querySelector(".qcCheck")?.remove();
    const t = tile.entry,
      r = t.review || {},
      status = document.createElement("span");
    status.className = "qcCheck";
    status.tabIndex = 0;
    const entries = [
      [
        "Thickness",
        r.slab && r.slab.method !== "Check" && ctx.startSpacing(t)?.[2] > 0
          ? slabText(t)
          : "",
      ],
      ["Ice damage", r.ice],
      ["Alignment", r.quality],
    ];
    const full = entries.every(([, v]) => v);
    const flag = document.createElement("b"),
      tip = document.createElement("span");
    flag.textContent = "☷";
    flag.className = full ? "done" : "";
    tip.className = "qcTip";
    if (r.grade) {
      const dot = document.createElement("i");
      dot.dataset.grade = r.grade;
      dot.title = r.grade;
      status.append(dot);
    }
    for (const [label, value] of entries) {
      const line = document.createElement("span"),
        mark = document.createElement("b");
      line.textContent = label + (value ? " · " + value : "");
      mark.textContent = value ? "✓" : "✕";
      mark.style.color = value ? "#60e19e" : "#ff7076";
      line.append(mark);
      tip.append(line);
    }
    if (r.done) {
      const check = document.createElement("em");
      check.textContent = "✓";
      check.title = "Done";
      status.append(check);
    }
    status.append(flag, tip);
    tile.append(status);
  }
  function freshPose(s) {
    return {
      angles: [0, 0, 0],
      pivot: s.position.slice(),
      offset: 0,
      pan: [0, 0],
      zoom: 1,
    };
  }
  function reviewOf(t) {
    const r = (t.review ??= { marks: [], shots: [] });
    if (!r.pose && t.stack) r.pose = freshPose(t.stack);
    return r;
  }
  function autoSlab(t, margin) {
    const p = t.qProfile;
    reviewOf(t).slab = p
      ? { cuts: expandSlab(p, margin), method: p.weak ? "Check" : "Auto" }
      : null;
  }
  function slabText(t) {
    const slab = t.review?.slab;
    if (!slab) return "Unavailable";
    const [a, b] = slab.cuts,
      z = ctx.startSpacing(t)?.[2];
    return slab.method === "Check"
      ? "Weak · set bounds"
      : (z > 0 ? ctx.rvRound(((b - a) * z) / 10) + " nm" : b - a + " vox") +
          " · " +
          slab.method;
  }
  function setReviewCut(i, value) {
    const t = ctx.tomos[ctx.browsing],
      slab = ctx.reviewNow().slab;
    if (ctx.lockedReview() || !slab || !Number.isFinite(value)) {
      ctx.drawReviewSlab();
      return;
    }
    const [a, b] = slab.cuts;
    const next = ctx.clamp(
      Math.round(value),
      i ? a + 1 : 0,
      i ? t.stack.shape[2] : b - 1,
    );
    if (next === slab.cuts[i] && slab.method === "Manual") return;
    slab.cuts[i] = next;
    slab.method = "Manual";
    changeReview();
    ctx.drawReviewSlab();
  }
  function rvState(t) {
    const s = t.stack,
      pose = reviewOf(t).pose,
      mode = ctx.viewMode;
    const angles =
      mode === 4
        ? pose.angles
        : mode === 3
          ? s.angles
          : [
              [0, 0, 0],
              [-90, 0, 0],
              [-90, 0, -90],
            ][mode];
    const xyz =
      mode === 4
        ? ctx.rvFrame.center
        : mode === 3
          ? s.shape.map((n) => (n - 1) / 2)
          : s.position.map((n, i) =>
              i === ctx.viewPlanes[mode][2] ? n : Math.floor(s.shape[i] / 2),
            );
    const axis =
      mode === 4
        ? ctx.rvFrame.u
        : mode === 3
          ? null
          : s.shape.map((_, i) => Number(i === ctx.viewPlanes[mode][0]));
    const spacing = ctx.startSpacing(t) || [],
      step =
        axis &&
        Math.hypot(...axis.map((a, i) => (a ? spacing[i] * a : 0))) / 10;
    const physical = step > 0 && Number.isFinite(step);
    const voxPerPixel =
      mode === 4
        ? ctx.rvFrame.fx
        : mode === 3
          ? null
          : s.shape[ctx.viewPlanes[mode][0]] /
            ctx.viewXY.width /
            ctx.reviewZoom();
    return {
      tomo: t.name,
      source: t.originalName,
      index: ctx.browsing + 1,
      mode,
      plane: ["XY", "XZ", "YZ", "Volume", "Slicer"][mode],
      xyz: xyz.slice(),
      parentXYZ: xyz.map((x, i) => x + (s.offsetXYZ?.[i] || 0)),
      coordinateConvention:
        "XYZ zero-based voxel centers; angles degrees; position voxels; zoom relative to fit",
      angles: angles.slice(),
      position:
        mode === 4
          ? pose.offset
          : mode === 3
            ? null
            : s.position[ctx.viewPlanes[mode][2]],
      zoom: ctx.reviewZoom(),
      volumeSettings: mode === 3 ? structuredClone(ctx.volumeOptions()) : null,
      pose: structuredClone(pose),
      cursor: s.position.slice(),
      projection: s.angles.slice(),
      spacing: spacing.slice(),
      shape: s.shape.slice(),
      sampleGrid:
        mode === 3
          ? [s.projection.w, s.projection.h, s.projection.d]
          : [s.w, s.h, s.shape[2]],
      preview: !s.full || mode === 3,
      unit: physical ? "nm" : "vox",
      unitsPerPixel: mode === 3 ? null : voxPerPixel * (physical ? step : 1),
      imageSize: [ctx.viewXY.width, ctx.viewXY.height],
      created: new Date().toISOString(),
    };
  }
  function rvTitle(m) {
    return (
      m.plane +
      " · XYZ " +
      m.xyz.map(ctx.rvRound).join(", ") +
      (m.parentXYZ?.some((a, i) => a !== m.xyz[i])
        ? " · Parent " + m.parentXYZ.map(ctx.rvRound).join(", ")
        : "") +
      " · Pos " +
      (m.position == null ? "—" : ctx.rvRound(m.position)) +
      " · " +
      ctx.rvRound(m.zoom) +
      "×"
    );
  }
  function rvAngles(m) {
    return (
      "Angles X/Y/Z " +
      m.angles.map(ctx.rvRound).join(" / ") +
      "°" +
      (m.preview ? " · Preview " + m.sampleGrid.join("×") : "")
    );
  }
  function qcText(t) {
    const r = t.review;
    if (!r) return "";
    return [
      r.done ? "Done" : "",
      r.grade,
      r.thicknessRating ? "Thickness rating " + r.thicknessRating : "",
      r.slab ? "Z thickness " + slabText(t) : "",
      r.quality ? "Alignment " + r.quality : "",
      r.ice ? "Ice " + r.ice : "",
      r.decision,
      r.note,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  return {
    changeReview,
    reviewGrade,
    galleryQC,
    freshPose,
    reviewOf,
    autoSlab,
    slabText,
    setReviewCut,
    rvState,
    rvTitle,
    rvAngles,
    qcText,
  };
}
