import { identify, validateRecords } from "./annotations.mjs";
import * as history from "../app/history.mjs";
// Live dependencies: $, D, analysisBounds, appendInstance, changedModel, clamp, clipCrop, copy, crop, current, currentScale, demoObject, inBounds, inCrop, instance, items, lengths, metric, modAnchor, modChoose, modHistory, modId, modProject, modSelection, obj, objects, roiName, source, toParent, volume, zRange
export function createModel(ctx) {
  function modelStem() {
    return (
      ctx
        .source()
        .replace(/\.[^.]+$/, "")
        .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
        .slice(0, 110) || "Volume"
    );
  }
  function particleCoordinates() {
    const offset = ctx.volume?.offsetXYZ ?? [0, 0, 0];
    const regions = ctx.items.map((roi, index) => {
      const [start, endExclusive] = roi.bounds;
      return {
        name: ctx.roiName(index),
        label: roi.label || "",
        folder: roi.folder,
        start,
        endExclusive,
        parentStartXYZ: ctx.toParent(start),
        parentEndExclusiveXYZ: ctx.toParent(endExclusive),
        shapeXYZ: ctx.lengths(roi.bounds),
        particles: [],
      };
    });
    let row = 0;
    ctx.objects.forEach((o, objectIndex) => {
      if (o.type) return;
      o.items.forEach(([xyz], instanceIndex) => {
        row++;
        const parentXYZ = xyz.map((n, i) => n + offset[i]);
        ctx.items.forEach(({ bounds }, j) => {
          if (!ctx.inBounds(xyz, bounds)) return;
          const roi = regions[j];
          roi.particles.push({
            particleRow: row,
            objectIndex,
            instanceIndex,
            object: o.name,
            instance: ctx.modId(o, instanceIndex),
            parentXYZ,
            volumeXYZ: xyz,
            localXYZ: xyz.map((n, i) => n - roi.start[i]),
          });
        });
      });
    });
    return {
      source: ctx.source(),
      units: "zero-based XYZ voxel centers; start inclusive, end exclusive",
      formula: "parentXYZ = localXYZ + parentStartXYZ",
      volumeOffsetXYZ: offset,
      voxelSizeAngstrom: ctx.metric(),
      activeROI: ctx.crop ? regions[ctx.current]?.name : null,
      analysis: ctx.analysisBounds(),
      regions,
    };
  }
  function nativeModel(includeCoordinates = true) {
    return JSON.stringify({
      ...(includeCoordinates && ctx.items.length
        ? { roiCoordinates: particleCoordinates() }
        : {}),
      format: "TomoSpace.Model",
      version: 2,
      source: ctx.source(),
      dimensions: ctx.D,
      spacing: ctx.metric(),
      offset: ctx.volume?.offsetXYZ ?? null,
      coordinates: "XYZ voxel centers",
      active: ctx.objects.indexOf(ctx.obj),
      instance: ctx.instance,
      objects: ctx.objects.map(identify),
    });
  }
  function validateModel(data) {
    if (
      data?.format !== "TomoSpace.Model" ||
      ![1,2].includes(data.version) ||
      !Array.isArray(data.objects)
    )
      throw Error("Invalid model format");
    if (JSON.stringify(data.dimensions) !== JSON.stringify(ctx.D))
      throw Error("Volume dimensions differ");
    const ids=new Set();
    for (const o of data.objects) {
      if (
        !o ||
        ![0, 1, 2].includes(o.type) ||
        !["name", "base", "color"].every((k) => typeof o[k] === "string") ||
        (o.highlight !== undefined && !/^#[\da-f]{6}$/i.test(o.highlight)) ||
        !/^#[\da-f]{6}$/i.test(o.color) ||
        ![o.size, o.width].every((n) => Number.isFinite(n) && n > 0) ||
        !["shown", "locked", "expanded"].every(
          (k) => typeof o[k] === "boolean",
        ) ||
        !Number.isSafeInteger(o.next) ||
        o.next < 1 ||
        o.next > 1e12 ||
        !Array.isArray(o.items) ||
        !Array.isArray(o.names) ||
        o.names.length !== o.items.length ||
        o.names.some((n) => typeof n !== "string")
      )
        throw Error("Invalid object");
      for (const a of o.items)
        if (
          !Array.isArray(a) ||
          !a.length ||
          (!o.type && a.length !== 1) ||
          a.some(
            (p) =>
              !Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite),
          )
        )
          throw Error("Invalid geometry");
      validateRecords(o,ids);
    }
    return data;
  }
  function encodeMod(models=ctx.objects) {
    const enc = new TextEncoder(),
      parts = [];
    function block(n) {
      const bytes = new Uint8Array(n),
        dv = new DataView(bytes.buffer);
      parts.push(bytes);
      return {
        str: (i, len, t) => enc.encodeInto(t, bytes.subarray(i, i + len)),
        int: (i, v) => dv.setInt32(i, v),
        flt: (i, v) => dv.setFloat32(i, v),
        bytes,
      };
    }
    const h = block(240),
      [sx, , sz] = ctx.metric();
    h.str(0, 8, "IMODV1.2");
    h.str(8, 127, ctx.source());
    ctx.D.forEach((n, i) => h.int(136 + i * 4, n));
    h.int(148, models.length);
    h.int(152, 0x3e00);
    h.int(156, 1);
    h.int(160, 1);
    h.int(168, 255);
    h.flt(184, 1);
    h.flt(188, 1);
    h.flt(192, sx > 0 && sz > 0 ? sz / sx : 1);
    h.int(196, models.length ? 0 : -1);
    h.int(200, -1);
    h.int(204, -1);
    h.int(208, 3);
    h.int(212, 128);
    h.flt(216, sx > 0 ? sx : 1);
    h.int(220, sx > 0 ? -10 : 0);
    for (const o of models) {
      const b = block(180);
      b.str(0, 4, "OBJT");
      b.str(4, 63, o.name);
      b.int(132, o.items.length);
      b.int(136, [536, 24, 0][o.type] | (o.shown ? 0 : 2));
      for (let j = 0; j < 3; j++)
        b.flt(
          148 + 4 * j,
          parseInt(o.color.slice(1 + 2 * j, 3 + 2 * j), 16) / 255,
        );
      b.int(160, o.type ? 0 : Math.round(o.size));
      b.bytes[164] = 1;
      b.bytes[165] = 3;
      b.bytes[166] = b.bytes[167] = ctx.clamp(Math.round(o.width), 1, 255);
      o.items.forEach((pts, i) => {
        const c = block(20 + 12 * pts.length);
        c.str(0, 4, "CONT");
        c.int(4, pts.length);
        if (pts.some((p) => p[2] !== pts[0][2])) c.int(8, 16);
        pts.forEach((p, j) =>
          p.forEach((n, k) =>
            c.flt(20 + j * 12 + k * 4, n + (k === 2 ? 0 : 0.5)),
          ),
        );
        const label = enc.encode(o.names[i]),
          len = Math.ceil((label.length + 1) / 4) * 4,
          l = block(16 + len);
        l.str(0, 4, "LABL");
        l.int(4, len + 8);
        l.int(12, len);
        l.bytes.set(label, 16);
      });
    }
    block(4).str(0, 4, "IEOF");
    return new Blob(parts, { type: "application/octet-stream" });
  }
  function decodeMod(buffer) {
    const d = new DataView(buffer),
      dec = new TextDecoder(),
      list = [],
      notes = new Set();
    let pos = 0,
      o,
      remaining = 0,
      last = [],
      ended = false;
    function take(n) {
      if (n < 0 || pos + n > d.byteLength) throw Error("Truncated IMOD file");
      pos += n;
      return pos - n;
    }
    const int = () => d.getInt32(take(4)),
      flt = () => d.getFloat32(take(4));
    const str = (n) =>
      dec.decode(new Uint8Array(buffer, take(n), n)).split("\0")[0];
    if (!/^IMODV1\.[12]$/.test(str(8))) throw Error("Unsupported IMOD version");
    take(128);
    const dimensions = [int(), int(), int()],
      count = int(),
      flags = int();
    if (!(flags & 1024)) notes.add("Legacy Z");
    take(84);
    while (pos < buffer.byteLength) {
      const tag = str(4);
      if (tag === "IEOF") {
        ended = true;
        break;
      }
      if (tag === "OBJT") {
        if (remaining) throw Error("Missing contours");
        const name = str(64);
        take(64);
        remaining = int();
        const f = int(),
          type = f & 512 ? 0 : f & 8 ? 1 : 2;
        take(8);
        const color =
          "#" +
          [flt(), flt(), flt()]
            .map((n) =>
              ctx
                .clamp(Math.round(n * 255), 0, 255)
                .toString(16)
                .padStart(2, "0"),
            )
            .join("");
        const radius = int();
        take(2);
        const width = d.getUint8(take(1));
        take(13);
        o = ctx.demoObject(
          name || "Object " + (list.length + 1),
          type,
          color,
          ctx.clamp(radius || 5, 1, 100),
        );
        o.width = ctx.clamp(width || 1, 1, 12);
        o.shown = !(f & 2);
        list.push(o);
        last = [];
      } else if (tag === "CONT") {
        if (!o || remaining-- <= 0) throw Error("Unexpected contour");
        const n = int(),
          cf = int();
        take(8);
        if (n < 0 || 12 * n > buffer.byteLength - pos)
          throw Error("Invalid point count");
        if (cf & 8 && o.type === 2) notes.add("Open contour in closed object");
        if (!n) notes.add("Empty contours");
        last = [];
        for (let i = 0; i < n; i++) {
          if (!i || !o.type) last.push(ctx.appendInstance(o, true));
          const p = [
            flt() - 0.5,
            flt() - 0.5,
            flt() - (flags & 1024 ? 0 : 0.5),
          ];
          o.items[last.at(-1)].push(p);
        }
      } else if (tag === "MESH") {
        const verts = int(),
          indices = int();
        if (verts < 0 || indices < 0) throw Error("Invalid mesh");
        take(8 + 12 * verts + 4 * indices);
        notes.add("Mesh skipped");
      } else {
        const len = int(),
          end = pos + len;
        if (len < 0 || end > buffer.byteLength) throw Error("Invalid " + tag);
        if (tag === "LABL" && last.length) {
          const n = int(),
            text = str(int());
          if (text && last.length === 1) o.names[last[0]] = text;
          for (let j = 0; j < n; j++) {
            const i = int(),
              label = str(int());
            if (!o.type && label && last[i] != null) o.names[last[i]] = label;
          }
          if (pos > end) throw Error("Invalid label");
        }
        if (tag === "SIZE") notes.add("Object radius only");
        pos = end;
      }
    }
    if (!ended || remaining || count !== list.length)
      throw Error("Incomplete IMOD model");
    if (notes.has("Mesh skipped") && !list.some((x) => x.items.length))
      throw Error("Mesh-only model");
    return {
      format: "TomoSpace.Model",
      version: 1,
      dimensions,
      objects: list,
      notes: [...notes],
      active: 0,
      instance: -1,
    };
  }
  function starSpacing() {
    const s = ctx.metric();
    if (!s.every((x) => Number.isFinite(x) && x > 0))
      throw Error("Set XYZ voxel size for RELION 5");
    return s;
  }
  function starValue(t) {
    if (!t || /[\r\n]/.test(t)) throw Error("Invalid tomogram name");
    if (!/[\s#'"]|^[_;]/.test(t) && !/^(data_|loop_|stop_)/i.test(t)) return t;
    const quote = t.includes("'") ? '"' : "'";
    if (t.includes(quote)) throw Error("Invalid quotes in tomogram name");
    return quote + t + quote;
  }
  function encodeStar(version) {
    const centered = version === 5,
      spacing = centered ? starSpacing() : null;
    const tomo = starValue(ctx.$("#starTomo").value.trim() || modelStem());
    const cols = [
      centered ? "TomoName" : "MicrographName",
      ...["X", "Y", "Z"].map((axis) =>
        centered ? "CenteredCoordinate" + axis + "Angst" : "Coordinate" + axis,
      ),
      "ClassNumber",
    ];
    const lines = [
      centered ? "data_particles" : "data_",
      "",
      "loop_",
      ...cols.map((c, i) => "_rln" + c + " #" + (i + 1)),
    ];
    const reserved = new Set(
        ctx.objects
          .map((o) => o.starClass)
          .filter((n) => Number.isSafeInteger(n) && n > 0),
      ),
      used = new Set();
    let next = 1;
    for (const o of ctx.objects) {
      if (o.type || !o.items.length) continue;
      while (reserved.has(next) || used.has(next)) next++;
      const cls =
        reserved.has(o.starClass) && !used.has(o.starClass)
          ? o.starClass
          : next;
      used.add(cls);
      for (const [p] of o.items) {
        const xyz = p.map((x, i) =>
          centered ? (x - Math.floor(ctx.D[i] / 2)) * spacing[i] : x,
        );
        lines.push(
          [tomo, ...xyz.map((n) => Number(n.toFixed(8))), cls].join(" "),
        );
      }
    }
    if (!used.size) throw Error("No particles");
    return new Blob([lines.join("\n") + "\n"], { type: "text/plain" });
  }
  function readStar(text) {
    // STAR loops may span lines and include quoted paths, comments and optics blocks.
    const words =
      text
        .match(/#[^\n]*|'[^'\n]*'|"[^"\n]*"|[^\s]+/g)
        ?.filter((t) => t[0] !== "#") || [];
    const unquote = (t) => (/^['"]/.test(t) ? t.slice(1, -1) : t);
    for (let i = 0; i < words.length; i++) {
      if (words[i].toLowerCase() !== "loop_") continue;
      const cols = [];
      while (words[i + 1]?.startsWith("_")) cols.push(words[++i].toLowerCase());
      const index = (name) => cols.indexOf("_rln" + name.toLowerCase());
      const centered = index("CenteredCoordinateXAngst") >= 0;
      const axes = ["X", "Y", "Z"].map((k) =>
        index(centered ? "CenteredCoordinate" + k + "Angst" : "Coordinate" + k),
      );
      if (axes.some((k) => k < 0)) continue;
      const name =
        index("TomoName") >= 0 ? index("TomoName") : index("MicrographName");
      const groups = new Map(),
        cls = index("ClassNumber"),
        id = index("TomoParticleName");
      let j = i + 1;
      while (
        j < words.length &&
        !/^(?:data_|loop_|stop_|save_|_)/i.test(words[j])
      ) {
        if (j + cols.length > words.length) throw Error("Truncated STAR row");
        const row = words.slice(j, j + cols.length).map(unquote);
        j += cols.length;
        const tomo = row[name] ?? modelStem();
        const xyz = axes.map((k) => (row[k].trim() ? Number(row[k]) : NaN));
        if (!xyz.every(Number.isFinite))
          throw Error("Invalid STAR coordinates");
        if (!groups.has(tomo)) groups.set(tomo, []);
        groups.get(tomo).push({ xyz, group: row[cls] || "1", id: row[id] });
      }
      if (groups.size) return { groups, centered };
    }
    throw Error("No RELION XYZ particle loop");
  }
  function starModel(star, tomo) {
    const { groups, centered } = star,
      spacing = centered ? starSpacing() : null;
    const classes = new Map(),
      palette = ["#56eed0", "#ffba67", "#8bb4ff", "#d9a6ff"];
    let outside = 0;
    for (const { xyz, group, id } of groups.get(tomo)) {
      if (!classes.has(group))
        classes.set(
          group,
          ctx.demoObject(
            "Class " + group,
            0,
            palette[classes.size % palette.length],
            10,
          ),
        );
      const o = classes.get(group),
        n = ctx.appendInstance(o, true);
      if (Number.isSafeInteger(+group) && +group > 0) o.starClass = +group;
      const pt = xyz.map((x, k) =>
        centered ? x / spacing[k] + Math.floor(ctx.D[k] / 2) : x,
      );
      if (pt.some((x, k) => x < -0.5 || x > ctx.D[k] - 0.5)) outside++;
      if (id) o.names[n] = id;
      o.items[n].push(pt);
    }
    const notes = ["RELION " + (centered ? 5 : 3), tomo];
    if (outside) notes.push(outside + " outside volume");
    return {
      format: "TomoSpace.Model",
      version: 1,
      dimensions: ctx.D,
      objects: [...classes.values()],
      active: 0,
      instance: -1,
      notes,
    };
  }
  function modelSnapshot() {
    return ctx.copy({
      objects: ctx.objects.map(identify),
      index: ctx.objects.indexOf(ctx.obj),
      instance: ctx.instance,
      modAnchor: ctx.modAnchor,
      modSelection: ctx.modSelection,
    });
  }
  function modRemember() {
    ctx.changedModel();
    history.checkpoint(ctx.modHistory, modelSnapshot());
  }
  function stepModel(redo) {
    const prior = history.stepModel(ctx.modHistory, modelSnapshot, redo);
    if (!prior) return;
    ctx.changedModel();
    ctx.objects = prior.objects;
    ctx.modSelection = prior.modSelection;
    ctx.modAnchor = prior.modAnchor;
    ctx.modChoose(
      ctx.objects[prior.index] ?? null,
      prior.instance,
      false,
      null,
      true,
    );
  }
  function modHit(v, x, y) {
    let hit = null,
      best = Infinity;
    if (ctx.crop || ctx.zRange) {
      const g = v.c.getContext("2d");
      g.save();
      ctx.clipCrop(g, v);
      const inside = g.isPointInPath(x, y);
      g.restore();
      if (!inside) return null;
    }
    for (const o of ctx.objects)
      if (o.shown)
        o.items.forEach((points, n) => {
          for (const point of points) {
            if (!ctx.inCrop(point)) continue;
            const [u, t, z] = ctx.modProject(v, point);
            if (Math.abs(z) > (o.type ? 0.55 : o.size)) continue;
            const r = o.type
              ? 0
              : Math.max(
                  4,
                  Math.sqrt(o.size ** 2 - z * z) * ctx.currentScale(v),
                );
            const dist = Math.hypot(u - x, t - y);
            if (dist <= Math.max(8, r + o.width / 2 + 3) && dist < best) {
              best = dist;
              hit = { o, n, point };
            }
          }
        });
    return hit;
  }
  return {
    modelStem,
    particleCoordinates,
    nativeModel,
    validateModel,
    encodeMod,
    decodeMod,
    starSpacing,
    starValue,
    encodeStar,
    readStar,
    starModel,
    modelSnapshot,
    modRemember,
    stepModel,
    modHit,
  };
}
