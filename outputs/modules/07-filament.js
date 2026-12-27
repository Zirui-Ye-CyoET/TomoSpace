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
function _sampleFilamentsToParticles(indices, draft=false) {
  const spacing = annSpacing();
  const stepNm = $("#annStep").valueAsNumber;
  if (!(Number.isFinite(stepNm) && stepNm > 0))
    throw Error("Set a positive resampling interval (nm).");
  const avgSp = (spacing[0] + spacing[1] + spacing[2]) / 3 || 1;
  const halfLenVox = Math.max(1.5, Math.min(8, (stepNm / avgSp) * 0.45));
  const halfLengthNm = halfLenVox * avgSp; // Physical tangent, endpoints in voxel coordinates.
  const allPts = [], allMeta = [];
  let tubeNum = 0;
  for (const idx of indices) {
    const path = annPath(obj, idx);
    if (!path || path.length < 2) continue;
    tubeNum++;
    const { samples } = Runtime.resample(path, spacing, stepNm);
    const parentUid = Runtime.identify(obj).records[idx]?.uid;
    for (const s of samples) {
      allPts.push([s.point]);
      const u = s.tangent || [0, 0, 1];
      allMeta.push({
        parent: parentUid,
        tangent: u,
        tail: s.point.map((c, k) => c - u[k] * halfLengthNm / spacing[k]),
        head: s.point.map((c, k) => c + u[k] * halfLengthNm / spacing[k]),
        tubeId: tubeNum,
        trackLength: +(Number(s.dist || 0) * 10).toFixed(2),
      });
    }
  }
  if (!allPts.length) throw Error("No valid filaments with at least 2 points.");
  const o = Runtime.identify(
    demoObject(
      obj.name + (indices.length > 1 ? " · all samples" : " · samples"),
      0,
      obj.color,
      Math.max(3, Math.round(halfLenVox)),
      allPts,
    ),
  );
  o.paired = true;
  o.records.forEach((r, i) => Object.assign(r, allMeta[i]));
  if(draft)return o;
  $("#annAxis").checked = true;
  $("#relTangent").checked = true;
  modRemember();
  objects.push(o);
  modChoose(o, 0);
  modelStatus.textContent =
    "Sampled " + allPts.length + " particles across " + tubeNum + " filament(s) · Tube IDs & polarity ready for RELION-5";
}
annRun("annSample", () => {
  activeTrace();
  _sampleFilamentsToParticles([instance]);
});
annRun("annSampleAll", () => {
  if (!obj || obj.type !== 1 || !obj.items.length)
    throw Error("Select a Filament object with at least one trace.");
  _sampleFilamentsToParticles(obj.items.map((_, i) => i));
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
