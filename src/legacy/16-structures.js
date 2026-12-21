function annRun(id, fn) {
  $("#" + id).onclick = async () => {
    try {
      await fn();
    } catch (e) {
      modelStatus.textContent = e.message;
    }
  };
}
function annSpacing() {
  const s = metric();
  if (!s.every((x) => x > 0)) throw Error("Set voxel spacing first.");
  return s.map((x) => x / 10);
}
function annPath(o, i) {
  return Runtime.tracePath(o.items[i], annSpacing(), o.type === 1 && o.smooth);
}
function curvePanel() {
  const a = obj?.items[instance];
  $("#annCurve").hidden = !obj?.type;
  if (!obj?.type) return;
  $("#annFiber").hidden = obj.type !== 1;
  $("#annSurface").hidden = obj.type !== 2;
  $("#annSmooth").checked = !!obj.smooth;
  $("#annOpen").checked = !!obj.open;
  for (const b of $("#annCurve").querySelectorAll("button"))
    b.disabled = obj.locked || !obj.shown;
  const label = $("#annLength");
  label.textContent = "Select a trace";
  if (a?.length > 1)
    try {
      const path = annPath(obj, instance),
        s = annSpacing();
      const length = path
        .slice(1)
        .reduce((n, p, i) => n + Runtime.physicalDistance(path[i], p, s), 0);
      label.textContent = length.toFixed(2) + " nm · " + a.length + " points";
    } catch (e) {
      label.textContent = e.message;
    }
}
function activeTrace() {
  const a = obj.items[instance];
  if (!a || obj.locked || !obj.type) throw Error("Select an editable trace.");
  return a;
}
for (const [id, key] of [
  ["annSmooth", "smooth"],
  ["annOpen", "open"],
])
  $("#" + id).onchange = (e) => {
    modRemember();
    obj[key] = e.target.checked;
    modUpdate();
  };
annRun("annReverse", () => {
  const a = activeTrace();
  modRemember();
  a.reverse();
  modUpdate();
});
annRun("annExtend", () => {
  activeTrace();
  adding = drawingModel = true;
  modUpdate();
});
annRun("annInsert", () => {
  const a = activeTrace(),
    i = a.indexOf(modVertex);
  if (i < 0 || !a[i + 1]) throw Error("Select a point before the end.");
  modRemember();
  modVertex = Runtime.midpoint(a[i], a[i + 1]);
  a.splice(i + 1, 0, modVertex);
  modUpdate();
});
annRun("annSplit", () => {
  const a = activeTrace(),
    i = a.indexOf(modVertex);
  if (i < 1 || i === a.length - 1) throw Error("Select an interior vertex.");
  modRemember();
  const j = appendInstance(obj);
  obj.items[j] = [a[i].slice(), ...a.splice(i + 1)];
  modChoose(obj, j, false);
});
annRun("annJoin", () => {
  const a = selectedEntries();
  if (a.length !== 2 || a.some((r) => r.o !== obj))
    throw Error("Select two traces in the same object.");
  if (a[0].a.length + a[1].a.length > 100000) throw Error("Trace too large.");
  modRemember();
  a[0].o.items[a[0].i] = a[0].a.concat(a[1].a);
  removeEntries([a[1]]);
  modChoose(obj, a[0].i, false);
});
annRun("annSample", () => {
  activeTrace();
  const { samples } = Runtime.resample(
    annPath(obj, instance),
    annSpacing(),
    $("#annStep").valueAsNumber,
  );
  const o = Runtime.identify(
    demoObject(
      obj.name + " samples",
      0,
      obj.color,
      3,
      samples.map((s) => [s.point]),
    ),
  );
  o.records.forEach((r, i) =>
    Object.assign(r, {
      parent: obj.records[instance].uid,
      tangent: samples[i].tangent,
    }),
  );
  modRemember();
  objects.push(o);
  modChoose(o, 0);
});
annRun("annTubeMask", () => {
  activeTrace();
  const spacing = annSpacing(),
    radius = $("#annTube").valueAsNumber;
  if (!volume || !(radius >= 1))
    throw Error("Set a valid radius and load a volume.");
  const path = annPath(obj, instance),
    { samples } = Runtime.resample(
      path,
      spacing,
      Math.min(...spacing) * Math.max(0.5, radius / 3),
    );
  const pts = [...samples.map((r) => r.point), path.at(-1)];
  newDerivedLayer(
    obj.name + " tube",
    sphereStrokes(pts, radius, false, "Tube"),
    { parent: obj.records[instance].uid, radius },
  );
});
function xyContours(o = obj) {
  if (!o.items.length) throw Error("Draw XY contours first.");
  return o.items
    .map((a) => {
      if (
        a.length < (o.open ? 2 : 3) ||
        a.some((p) => Math.abs(p[2] - Math.round(a[0][2])) > 0.01)
      )
        throw Error("Use planar XY contours.");
      return a;
    })
    .sort((a, b) => a[0][2] - b[0][2]);
}
annRun("annFill", () => {
  if (!volume || obj.open)
    throw Error("Choose closed XY contours in a loaded volume.");
  const box = viewBox(),
    [w, h] = lengths(box),
    c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d"),
    strokes = [];
  for (const a of xyContours()) {
    const z = Math.round(a[0][2]);
    if (z < box[0][2] || z >= box[1][2]) continue;
    g.clearRect(0, 0, w, h);
    g.beginPath();
    a.forEach(([x, y]) => g.lineTo(x + 0.5 - box[0][0], y + 0.5 - box[0][1]));
    g.closePath();
    g.fill();
    const raw = g.getImageData(0, 0, w, h).data,
      mask = Uint8Array.from({ length: w * h }, (_, i) =>
        Number(raw[i * 4 + 3] > 127),
      );
    const s = planeStroke(mask, [0, 1, 2], z, box, "Membrane outline");
    if (s) strokes.push(s);
  }
  newDerivedLayer(obj.name + " sections", strokes, { parent: obj.uid });
});
annRun("annMesh", async () => {
  const rows = xyContours(),
    faces = Runtime.loftTriangles(rows, obj.open);
  const spacing = annSpacing(),
    lines = ["# TomoSpace XYZ nm. Corresponding vertex order. Uncapped loft."];
  for (const p of rows.flat())
    lines.push("v " + p.map((x, k) => x * spacing[k]).join(" "));
  for (const face of faces) lines.push("f " + face.map((i) => i + 1).join(" "));
  const archive = roiArchive("Model/");
  await archive.add("loft.obj", new Blob([lines.join("\n")]));
  const name = modelStem() + "_loft.zip";
  if (chosen || serverActive())
    modelStatus.textContent =
      "Saved · Model/" + (await saveLocal(name, archive.finish(), "Model"));
  else downloadBlob(name, archive.finish());
});
function syncSpatial() {
  const el = $("#annRef"),
    prev = el.value;
  el.replaceChildren(
    ...layers.map((m, i) => new Option(m.name, "l" + i)),
    ...objects.flatMap((o, i) =>
      o.type ? [new Option(o.name, (o.type === 2 ? "m" : "f") + i)] : [],
    ),
  );
  if ([...el.options].some((o) => o.value === prev)) el.value = prev;
  annNormalTools();
}
annRun("annMatch", () => {
  const ref = $("#annRef").value,
    i = Number(ref.slice(1)),
    op = $("#annRelation").value;
  if (
    !ref ||
    ref[0] !== ({ "Near curve": "f", "Near surface": "m" }[op] || "l")
  )
    throw Error("Choose the matching reference type.");
  let match;
  if (ref[0] === "l") {
    const layer = layers[i];
    match = (p) => {
      const lo = p.map(Math.round);
      return (
        inBounds(lo, [[0, 0, 0], D]) &&
        !!selectionGrid(
          lo,
          lo.map((x) => x + 1),
          [1, 1, 1],
          layer,
        )[0] ===
          (op === "Inside label")
      );
    };
  } else {
    const s = annSpacing(),
      limit = $("#annRange").valueAsNumber;
    if (ref[0] === "m") {
      const o = objects[i],
        rows = xyContours(o),
        faces = Runtime.loftTriangles(rows, o.open),
        vertices = rows.flat();
      if (faces.length * obj.items.length > 2000000)
        throw Error("Select a smaller reference mesh.");
      match = (p) =>
        Runtime.nearestSurface(p, vertices, faces, s).distance <= limit;
    } else {
      const paths = objects[i].items.map((_, j) => annPath(objects[i], j));
      match = (p) =>
        paths.some((path) =>
          path.some((b, j) => {
            if (!j) return Runtime.physicalDistance(p, b, s) <= limit;
            const a = path[j - 1],
              d = b.map((x, k) => (x - a[k]) * s[k]);
            const u = clamp(
              d.reduce((n, x, k) => n + x * (p[k] - a[k]) * s[k], 0) /
                (d.reduce((n, x) => n + x * x, 0) || 1),
              0,
              1,
            );
            return (
              Runtime.physicalDistance(
                p,
                b.map((x, k) => a[k] + (x - a[k]) * u),
                s,
              ) <= limit
            );
          }),
        );
    }
  }
  modSelection = new Set(obj.items.filter((a) => inCrop(a[0]) && match(a[0])));
  instance = obj.items.findIndex((a) => modSelection.has(a));
  objectSelected = false;
  modAnchor = obj.items[instance];
  modUpdate();
  modelStatus.textContent = modSelection.size + " matching particles";
});
annRun("annGroup", () => {
  const entries = selectedEntries().filter((e) => e.o === obj);
  if (!entries.length) throw Error("Select particles first.");
  const o = Runtime.identify(
    demoObject(
      obj.name + " subset",
      0,
      obj.color,
      obj.size,
      entries.map((e) => copy(e.a)),
    ),
  );
  o.records = entries.map(({ i }) => ({
    ...copy(obj.records[i]),
    parent: obj.records[i].uid,
    uid: Runtime.annotationId(),
  }));
  modRemember();
  objects.push(o);
  modChoose(o, 0);
});
let annSuggestion = null;
function annNormalTools() {
  const ref = $("#annRef").value;
  $("#annNormalTools").hidden = ref[0] !== "m";
  const r = obj?.records?.[instance];
  if (
    annSuggestion &&
    (annSuggestion.record !== r ||
      annSuggestion.ref !== ref ||
      obj.locked ||
      !obj.shown ||
      annSuggestion.rev !== modelRevision)
  )
    annSuggestion = null;
  $("#annNormal").disabled =
    !r || !!r.tail || obj.locked || !obj.shown || !!annDraft;
  $("#annUseNormal").hidden = $("#annDropNormal").hidden = !annSuggestion;
  $("#annNormalInfo").textContent = annSuggestion
    ? "Derived endpoints · " +
      annSuggestion.distance.toFixed(2) +
      " nm from surface"
    : "";
}
$("#annRef").onchange =
  $("#annSpan").oninput =
  $("#annDropNormal").onclick =
    () => {
      annSuggestion = null;
      annNormalTools();
      modPaint();
    };
annRun("annNormal", () => {
  const ref = $("#annRef").value,
    o = objects[+ref.slice(1)],
    rows = xyContours(o);
  const p = obj.items[instance][0],
    s = annSpacing(),
    span = $("#annSpan").valueAsNumber;
  const { unit, distance } = Runtime.nearestSurface(
    p,
    rows.flat(),
    Runtime.loftTriangles(rows, o.open),
    s,
  );
  const end = (sign) =>
    p.map((x, k) => x + (sign * span * 0.5 * unit[k]) / s[k]);
  const tail = end(-1),
    head = end(1);
  if (
    !(span > 0) ||
    [tail, head].some((q) => q.some((x, k) => x < 0 || x > D[k] - 1))
  )
    throw Error("Check axis length and volume bounds.");
  annSuggestion = {
    tail,
    head,
    ref,
    distance,
    record: obj.records[instance],
    uid: o.uid,
    rev: modelRevision,
  };
  annNormalTools();
  modPaint();
});
annRun("annUseNormal", () => {
  annNormalTools();
  if (!annSuggestion) return;
  const { record, tail, head, uid, distance } = annSuggestion;
  modRemember();
  Object.assign(record, {
    tail,
    head,
    axisSource: "loft normal",
    parent: uid,
    distanceNm: distance,
  });
  annSuggestion = null;
  modUpdate();
});
