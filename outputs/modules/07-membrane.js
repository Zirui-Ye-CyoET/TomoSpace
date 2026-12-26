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
async function fillSections(interpolate) {
  if (!volume || obj.open)
    throw Error("Choose closed XY contours in a loaded volume.");
  const box = viewBox(),
    [w, h] = lengths(box),
    c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d"),
    strokes = [];
  const rows=xyContours(), owner=obj, source=volume, revision=modelRevision;
  if(interpolate){
    Runtime.loftTriangles(rows,false);
    const zCount=1+Math.round(rows.at(-1)[0][2]-rows[0][0][2]);
    if(zCount*w*h>256*1024**2)throw Error("Use a smaller crop for interpolation.");
  }
  let count=0;
  for (const a of interpolate?ModelAnalysis.sections(rows):rows) {
    if(++count%8===0){
      await new Promise(r=>setTimeout(r,0));
      if(obj!==owner||source!==volume||revision!==modelRevision||String(box)!==String(viewBox())||!modOn)throw Error("Loft cancelled: model or view changed.");
    }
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
  newDerivedLayer(obj.name + (interpolate?" loft":" sections"), strokes, { parent: obj.uid,interpolate });
  $("#loftStatus").textContent=strokes.length+" sections in a new label";
}
annRun("annFill",()=>fillSections(false));
annRun("fillLoft",async()=>{
  $("#fillLoft").disabled=true;
  try{await fillSections(true)}finally{$("#fillLoft").disabled=false}
});
annRun("measureLoft",()=>{
  const rows=xyContours(),faces=Runtime.loftTriangles(rows,obj.open);
  const area=ModelAnalysis.surfaceArea(rows,faces,annSpacing());
  $("#loftStatus").textContent=area.toFixed(2)+" nm² · "+faces.length+" triangles";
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
