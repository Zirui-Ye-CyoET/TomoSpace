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
  syncRelation();
  annNormalTools();
}
function syncRelation(){
  const ref=$("#annRef").value[0],menu=$("#annRelation");
  const type=ref==="f"?2:ref==="m"?3:0;
  for(const [i,op] of [...menu.options].entries())op.disabled=type?i!==type:i>=2;
  if(menu.selectedOptions[0]?.disabled)menu.selectedIndex=type;
  $("#annRange").closest("label").hidden=!type;
  $("#annMatch").disabled=!ref;
}
$("#annRef").addEventListener("change",syncRelation);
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
    if(!Number.isFinite(limit)||limit<0)throw Error("Enter a non-negative distance in nm.");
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

