// The file picker grants access only to explicitly selected files.
let relRows = [],
  relOwner = null,
  relRolls = new Map(),
  relCatalog = [],
  relSets = [];
const relMsg = (s) => ($("#relStatus").textContent = s);
const relTargets = () =>
  ["one", "object"].includes($("#relScope").value)
    ? [currentTomo]
    : tomos.filter((t) => $("#relScope").value === "all" || t.selected);
const relModels = (t) =>
  t === currentTomo
    ? objects
    : t.state?.model?.objects || t.annotationObjects || [];
function relInfo(t) {
  if (!t) throw Error("Open a tomogram first");
  const dims = t.variant?.originalShape || (t === currentTomo ? D : t.cover?.shape || t.stack?.shape),
    spacing = startSpacing(t)?.map(x=>x/(t.variant?.scale||1));
  if (!dims || !spacing) throw Error("Wait for the Start list to load");
  const bin = +binInfo(sourceGrid(t)) || 1;
  return {
    bin,
    name: Runtime.relStem(t.name),
    size: dims.map((n) => n * bin),
    pixel: spacing[0] / bin,
    offset: [0, 0, 0],
    sign: [1, 1, 1],
    ...t.relGrid,
    // Loaded volume dimensions and sampling always win over saved hints.
    dims, spacing,
  };
}
function peetGrid(t){
  const info=relInfo(t);
  return Runtime.relGrid({...info,out:$('#peetBin').value===''?info.bin:$('#peetBin').valueAsNumber,allowOutside:true});
}
function relGet(t) {
  return Runtime.relGrid({ ...relInfo(t), allowOutside:true, out: $("#relOut").valueAsNumber });
}
function relMaps() {
  const list = $("#relMaps");
  list.replaceChildren();
  for (const t of relTargets()) {
    const info = relInfo(t),
      card = document.createElement("details"),
      title = document.createElement("summary");
    const update = () => {
      let warning = "";
      try {
        relGet(t);
      } catch {
        warning = "⚠ ";
      }
      title.textContent = warning + t.name + " → " + relInfo(t).name;
    };
    update();
    card.append(title);
    const original = document.createElement("small");
    original.textContent =
      info.dims.join(" × ") +
      " · " +
      info.spacing.map((x) => +x.toFixed(4)).join(" / ") +
      " Å";
    card.append(original);
    for (const [key, label] of Object.entries({
      name: "STAR name",
      pixel: "Bin-1 Å/px",
      bin: "Picking bin",
      size: "Bin-1 XYZ",
      offset: "Offset px",
      sign: "Signs ±1",
      confirmed: "Confirm crop mapping",
    })) {
      const el = document.createElement("label"),
        input = document.createElement("input");
      el.textContent = label;
      input.type = key === "confirmed" ? "checkbox" : "text";
      input.dataset.key = key;
      input.value = Array.isArray(info[key]) ? info[key].join(" ") : info[key];
      input.checked = !!info[key];
      input.onchange = () => {
        const val = input.value.trim();
        let value =
          input.type === "checkbox"
            ? input.checked
            : key === "name"
              ? val
              : Array.isArray(info[key])
                ? val.split(/[ ,]+/).map(Number)
                : Number(val);
        if (
          Array.isArray(value) &&
          (value.length !== 3 || !value.every(Number.isFinite))
        ) {
          relMsg("Enter three XYZ values");
          input.value = relInfo(t)[key].join(" ");
          return;
        }
        t.relGrid = { ...t.relGrid, [key]: value };
        if (key !== "confirmed") {
          t.relGrid.confirmed = false;
          card.querySelector("[data-key=confirmed]").checked = false;
        }
        update();
        touchProject();
        relClear();
        relInspect();
      };
      el.append(input);
      card.append(el);
    }
    list.append(card);
  }
}
function relClear() {
  $("#relText").hidden = true;
  relMsg("");
}
async function relGuard(fn) {
  try {
    await fn();
  } catch (e) {
    relMsg(e.message);
  }
}
function relScopeChange() {
  relClear();
  relGuard(relMaps);
}
$("#relScope").onchange = relScopeChange;
$("#relPanel").ontoggle = () => {
  if ($("#relPanel").open) {
    relScopeChange();
    relInspect();
  }
  modPaint();
};
$("#relFiles").onclick = () => $("#relInput").click();
$("#relFolder").onclick = () => $("#relDir").click();
const relPath = (f) => (f.webkitRelativePath || f.name).replaceAll("\\", "/");
async function relRead(files) {
  const owner = currentTomo;
  $("#relImport").disabled = true;
  relRows = [];
  const meta = [],
    rows = [],
    refs = [];
  for (const f of files) {
    if (f.size > 128 * 1024 * 1024)
      throw Error("STAR exceeds 128 MiB: " + f.name);
    const result = Runtime.relParse(await f.text());
    for (const m of result.meta) meta.push(m);
    const doc={id:Runtime.annotationId(),text:result.text};
    for (const row of result.rows) {row.doc=doc;rows.push(row)}
    refs.push(...result.refs);
  }
  if (owner !== currentTomo) throw Error("Tomogram changed. Retry.");
  if (refs.length && !rows.length && !meta.length)
    throw Error("Select the referenced STAR files too: " + refs.join(", "));
  if (!rows.length && !meta.length) throw Error("No supported STAR tables");
  const names = [...new Set(rows.map((r) => r.name))];
  if (new Set(rows.map((r) => r.centered)).size > 1)
    throw Error("Load one STAR coordinate convention at a time");
  if (rows.length) {
    $("#relVersion").value = rows[0].centered ? "5" : "3";
    if(rows[0].centered && rows[0].pixel && currentTomo)$("#relOut").value=+binInfo(currentTomo)||1;
  }
  const candidates = meta.concat(
    names
      .filter((name) => !meta.some((m) => m.name === name))
      .map((name) => ({ name })),
  );
  const matches = [];
  let r3bin=null;
  const conflicts=[];
  for (const t of tomos) {
    const m = Runtime.relMatch(t.name, candidates);
    if (!m) continue;
    const patch = { name: m.name };
    if(rows.length)patch.displayPixel=false;
    const pixels=[...new Set(rows.filter(r=>r.name===m.name&&r.pixel>0).map(r=>r.pixel))];
    if(pixels.length>1)throw Error(m.name+': conflicting STAR pixel sizes');
    if(rows[0]?.centered&&pixels.length){
      const first=rows.find(r=>r.name===m.name);
      const base=m.pixel??first.opticsPixel??t.relGrid?.pixel;
      if(base&&Math.abs(pixels[0]/base-1)>.005){
        const info=relInfo(t),bin=m.bin||info.bin;
        ScientificIO.checkSampling(m.name,pixels[0],base*bin);
        ScientificIO.checkSampling(m.name,pixels[0],info.spacing[0]);
        patch.displayPixel=true;
        patch.pixel=base;
        conflicts.push(m.name+' · '+base+' vs '+pixels[0]+' Å/px');
      }
    }
    if(pixels.length&&!rows[0].centered){
      const base=m.pixel??relInfo(t).pixel;
      const ratio=pixels[0]/base;
      if(r3bin!==null)ScientificIO.checkSampling(m.name,pixels[0],base*r3bin);
      else r3bin=ratio;
    }else if(!m.size&&pixels.length){
      patch.pixel??=pixels[0];
      patch.confirmed=false;
    }
    if (m.size)
      Object.assign(patch, {
        size: m.size,
        pixel: m.pixel,
        bin: m.bin || +binInfo(t) || startSpacing(t)[0] / m.pixel,
        confirmed: false,
      });
    if(m.size){
      const info=relInfo(t);
      const rounded=ScientificIO.binnedDims(m.size,patch.bin);
      if(rounded.every((n,i)=>n===info.dims[i])&&!info.offset.some(Boolean))patch.confirmed=true;
    }
    matches.push([t, patch]);
  }
  if(conflicts.length&&!confirm('Different bin-1 and particle pixel sizes. Use tomogram/optics bin-1 sampling and preserve particle values as display metadata?\n'+conflicts.join('\n')))
    throw Error('Import cancelled. Check the reference grid.');
  if(r3bin!==null)$("#relOut").value=r3bin;
  for (const [t, patch] of matches) t.relGrid = { ...t.relGrid, ...patch };
  if (matches.length) touchProject();
  relRows = rows;
  relOwner = tomos.slice();
  $("#relImport").disabled = !rows.length;
  $("#relSummary").textContent =
    matches.length +
    " matched · " +
    rows.length +
    " particles · " +
    meta.length +
    " grids\n" +
    names.slice(0, 6).join(", ") +
    (refs.length ? "\n" + refs.join("\n") : "");
  if (names.length > 1 || meta.length > 1) $("#relScope").value = "all";
  $("#relMapping").open = true;
  relScopeChange();
  relMsg("Review grid matches before appending. Existing picks are kept.");
}
function relOpenSet() {
  return relGuard(async () => {
    $("#relImport").disabled = true;
    relRows = [];
    const set = relSets[$("#relSet").value];
    if (!set) return;
    const refs = Runtime.relParse(await set.text()).refs;
    const linked = refs.map((ref) => {
      const path = ref.replaceAll("\\", "/").replace(/^\.\//, "");
      let candidates = relCatalog.filter(
        (f) => relPath(f).endsWith("/" + path) || relPath(f) === path,
      );
      if (candidates.length !== 1)
        candidates = relCatalog.filter((f) => f.name === path.split("/").pop());
      if (candidates.length !== 1)
        throw Error("Missing or ambiguous project file: " + ref);
      return candidates[0];
    });
    if (!linked.length) throw Error("No supported links in optimisation set");
    await relRead(linked);
  });
}
$("#relSet").onchange = relOpenSet;
for (const id of ["#relInput", "#relDir"])
  $(id).onchange = (e) =>
    relGuard(async () => {
      relCatalog = Array.from(e.target.files).filter((f) =>
        /\.star$/i.test(f.name),
      );
      e.target.value = "";
      relSets = relCatalog.filter((f) =>
        /optimisation_set\.star$/i.test(f.name),
      );
      $("#relSet").hidden = true;
      $("#relImport").disabled = true;
      relRows = [];
      if (id === "#relInput") return relRead(relCatalog);
      if (relSets.length) {
        $("#relSet").replaceChildren(
          new Option("Choose optimisation set", ""),
          ...relSets.map((f, i) => new Option(relPath(f), String(i))),
        );
        $("#relSet").hidden = false;
        if (relSets.length === 1) {
          $("#relSet").value = "0";
          await relOpenSet();
        } else relMsg("Choose a job's optimisation set");
      } else {
        const picks = relCatalog.filter((f) =>
          /^(particles|tomograms)\.star$/i.test(f.name),
        );
        if (
          !picks.length ||
          new Set(picks.map((f) => f.name)).size !== picks.length
        )
          throw Error("Select the specific STAR files for one job");
        await relRead(picks);
      }
    });
function relGrids() {
  const map = new Map();
  for (const t of relTargets()) {
    const grid = relGet(t);
    if (map.has(grid.name)) throw Error("Duplicate mapping: " + grid.name);
    map.set(grid.name, { grid, t });
  }
  if (!map.size) throw Error("No tomograms selected");
  return map;
}
$("#relImport").onclick = () =>
  relGuard(() => {
    if (
      !relOwner ||
      !relOwner.includes(currentTomo) ||
      relOwner.some((t) => !tomos.includes(t))
    )
      throw Error("Reload STAR files for this project");
    const map = relGrids(),
      groups = new Map();
    let count = 0, outside=0;
    for (const row of relRows) {
      const match = map.get(row.name);
      if (!match) {
        if ($("#relScope").value === "all")
          throw Error("Unmatched: " + row.name);
        continue;
      }
      const { grid, t } = match,
        { center, r } = ScientificIO.importStar(grid,row);
      if(r.outsideGrid)outside++;
      if(row.centered)r.displayPixel=!!t.relGrid?.displayPixel;
      if (!groups.has(t)) groups.set(t, new Map());
      const classes = groups.get(t);
      const key=row.doc.id+"/"+row.cls;
      if (!classes.has(key)) {
        const o = demoObject("RELION · " + row.cls, 0, typeColors[0], 10);
        o.starClass = row.cls;
        o.records = [];
        o.starDoc=row.doc;
        classes.set(key, o);
      }
      const o = classes.get(key),
        i = appendInstance(o, true);
      o.items[i].push(gridPoint(t.variant?.forward,center));
      o.records.push({ source_type:"relion",starVersion:row.centered?5:3,starIndex:row.index,starId:row.doc.id, ...gridRecord(r,t.variant?.forward), uid: Runtime.annotationId() });
      if (row.id) o.names[i] = row.id;
      count++;
    }
    if (!count)
      throw Error("No matching particles. Check STAR names and scope.");
    if(outside&&!confirm(outside+' centers outside the reference or display grid. Keep all coordinates unchanged? Cancel to review the mapping.'))throw Error('Import cancelled.');
    for (const [t, classes] of groups) {
      const added = Array.from(classes.values(), (o) => Runtime.identify(o));
      if (t === currentTomo) {
        modRemember();
        objects.push(...added);
        modChoose(added[0], 0);
      } else {
        const target = t.state?.model?.objects || (t.annotationObjects ??= []);
        target.push(...added);
      }
    }
    touchProject();
    $("#relImport").disabled = true;
    relMsg(
      "Appended " +
        count +
        " particles in " +
        groups.size +
        " tomograms · " +
        (relRows.length - count) +
        " outside scope · "+outside+" outside grid",
    );
  });
function relRotation(r) {
  const mode = $("#relRoll").value;
  if (mode === "random" && !r.side) {
    if (!relRolls.has(r.uid)) relRolls.set(r.uid, Math.random() * 360);
    return relRolls.get(r.uid);
  }
  const angle = mode === "manual" ? $("#relAngle").valueAsNumber : 0;
  if (!Number.isFinite(angle)) throw Error("Set roll angle");
  return angle;
}
function relPose(r, p) {
  const f = r.rel ? 0.5 : $("#relCenter").valueAsNumber / 100;
  if (!(f >= 0 && f <= 1)) throw Error("Set center between 0 and 100%");
  const center = r.tail ? r.tail.map((x, i) => x + (r.head[i] - x) * f) : p;
  const pose = !r.tail && r.tangent && $("#relTangent").checked ? {...r,tail:[0,0,0],head:r.tangent} : r;
  const frame = Runtime.relFrame(
    pose,
    [1, 1, 1],
    relRotation(r),
    $("#relFlip").checked,
  );
  return { center, frame };
}
function relInspect() {
  if (!$("#relPanel").open) return;
  const views = $("#relViews"),
    msg = $("#relAngles");
  views.replaceChildren();
  msg.textContent = "";
  if (!relOwner?.includes(currentTomo) && relOwner) {
    relRows = [];
    relOwner = null;
    relCatalog = [];
    relSets = [];
    $("#relSet").hidden = true;
    $("#relImport").disabled = true;
    $("#relSummary").textContent = "Load project STAR files";
  }
  if (relInspect.t !== currentTomo) {
    relInspect.t = currentTomo;
    relScopeChange();
  }
  const r = obj?.records?.[instance];
  if (!(r?.head || (r?.tangent && $("#relTangent").checked)) || !volume || obj.type) return;
  try {
    const { center, frame } = relPose(r, obj.items[instance][0]);
    for (const [i, j, k, title] of [
      [0, 1, 2, "XY"],
      [0, 2, 1, "XZ"],
      [1, 2, 0, "YZ"],
    ])
      views.append(annThumb(center, [i, j, k], title, frame));
    msg.textContent =
      "Local planes · X red / Y green / Z blue\nZYZ °  " +
      Runtime.relAngles(relGet(currentTomo).transform(relPose(...onSource(currentTomo,r,obj.items[instance][0])).frame))
        .map((v) => v.toFixed(2))
        .join("  ");
  } catch (e) {
    msg.textContent = e.message;
  }
}
for (const id of [
  "relRoll",
  "relAngle",
  "relCenter",
  "relTangent",
  "relFlip",
  "relQC",
  "relVersion",
  "relOut","peetBin",
])
  $("#" + id).onchange = () => {
    relClear();
    relInspect();
    modPaint();
  };
$("#relApply").onclick = () =>
  relGuard(() => {
    const angle = $("#relAngle").valueAsNumber;
    if (!Number.isFinite(angle) || $("#relRoll").value !== "manual")
      throw Error("Choose Rotate by angle and set roll");
    const edits = selectedEntries()
      .filter(({ o, i }) => !o.type && !o.locked && o.records[i].tail)
      .map(({ o, i }) => {
        const r = o.records[i],
          x = Runtime.relFrame(r, [1, 1, 1], angle)[0];
        return [r, o.items[i][0].map((v, k) => v + x[k] * 4)];
      });
    if (!edits.length) throw Error("Select directed particles");
    modRemember();
    for (const [r, side] of edits) r.side = side;
    $("#relRoll").value = "keep";
    modUpdate();
    relMsg("Adjusted " + edits.length + " frames");
  });
for(const id of ['ioMode','ioOrigin','ioMissing','ioLayout','peetOffsets'])$('#'+id).onchange=()=>{relClear();$('#ioDiff').textContent='Preview again'};
// A manifest indexes input rows in their original STAR order, never UI order.
function patchManifest(doc,picks,bake){
  const selected=new Map(picks.map(p=>[p.index,p.rec]));
  return {version:1,source_rows:doc.rows.length,bake,
    excluded:doc.rows.filter(r=>!selected.has(r.index)).map(r=>r.index),
    flipped:doc.rows.filter(r=>selected.get(r.index)?.cleanFlipped).map(r=>r.index)};
}
function splitPicks(picks,bake){
  const bySource=new Map(),fresh=[[],[]],files=[];
  for(const x of picks){
    if(x.doc&&x.rec.starId===x.doc.id&&Number.isInteger(x.index)){
      if(!bySource.has(x.doc.id))bySource.set(x.doc.id,[]);
      bySource.get(x.doc.id).push(x);
    }else fresh[+!!x.frame].push({...x,pos:x.grid.encode(x.center,5)});
  }
  let n=0;
  for(const batch of bySource.values()){
    const doc=ScientificIO.relParse(batch[0].doc.text);
    const stem='source_'+(++n);
    const patch=ScientificIO.relWrite(doc,batch.map(x=>({...x,grid:x.sourceGrid||x.grid})),{bake});
    files.push([stem+'_patched.star',patch.text],[stem+'_manifest.json',JSON.stringify(patchManifest(doc,batch,bake),null,2)]);
  }
  fresh.forEach((rows,i)=>{
    for(const [prefix,batch] of Workspace99.batches(rows))files.push([prefix+(i?'new_particles.star':'new_centers.star'),ScientificIO.relWrite(batch,5)]);
  });
  return files;
}
async function mixedDecision(summary,splitError){
  const dlg=deskDialog('splitChoice','Mixed particle export','<p></p><div class="selRow"></div>');
  dlg.querySelector('p').textContent=summary+' Split keeps source columns and exports new picks separately. Reduced export discards source metadata.'+(splitError?' Split unavailable: '+splitError:'');
  const result=await new Promise(resolve=>{
    for(const [key,label] of [['cancel','Cancel'],['split','Split Export (Patched Source + New Picks)'],['reduced','Export Reduced STAR']]){
      const b=deskButton(label,()=>dlg.close(key),'export_'+key);
      b.disabled=key==='split'&&!!splitError;
      dlg.lastElementChild.append(b);
    }
    dlg.onclose=()=>resolve(dlg.returnValue);
    dlg.showModal();
  });
  dlg.remove();
  return result;
}

function relBuild(review={},ids=null) {
  relClear();$("#ioDiff").textContent="";
  if (annDraft) throw Error("Finish or cancel the current pick");
  const version = +$("#relVersion").value,
    qc = $("#relQC").value,
    groups = [[], []],
    names = new Set();
  for (const [name, { t, grid:starGrid }] of relGrids()) {
    const grid=$('#ioLayout').value==='peet'?peetGrid(t):starGrid;
    const sourceGrids=new Map();
    const models = $("#relScope").value === "object" ? [obj] : relModels(t);
    models
      .filter((o) => !o.type&&Workspace99.live(o))
      .forEach((o, j) => {
        Runtime.identify(o).records.forEach((r, i) => {
          if((ids&&!ids.has(r.uid))||!Workspace99.included(o,r,qc))return;
          const { center, frame } = relPose(...onSource(t,r,o.items[i][0]));
          const pose=ScientificIO.nativePose(grid,center,frame,r.uid);
          const pos = version===5?pose.centerA:grid.encode(center,3);
          const inputBin=r.sourceBin||grid.out;
          const displayPixel=r.displayPixel??t.relGrid?.displayPixel;
          const key=inputBin+':'+!!displayPixel;
          if(!sourceGrids.has(key))sourceGrids.set(key,Runtime.relGrid({...relInfo(t),displayPixel,out:inputBin,allowOutside:true}));
          const sourceGrid=sourceGrids.get(key);
          if(!frame&&$('#ioMissing').value==='omit')return;
          const oriented=frame?pose.rotation:$('#ioMissing').value==='zero'?Runtime.relMatrix([0,0,0]):null;
          groups[+!!oriented].push({
            grid,sourceGrid,center,setId:o.uid,rec:r,doc:r.starId&&r.starId===o.starDoc?.id?o.starDoc:null,index:r.starIndex,
            name,
            pos,
            cls: r.cls ?? o.starClass ?? j + 1,
            frame: oriented,
            rel: r.rel,
            tubeId: r.tubeId ?? null,
            trackLength: r.trackLength ?? null,
          });
          names.add(name);
        });
      });
  }
  const files = [];
  const all=groups.flat(),mode=$('#ioMode').value;
  const bake=$('#ioOrigin').value==='bake';
  const imported=all.filter(x=>x.doc&&x.rec.starId===x.doc.id);
  const sources=new Map(imported.map(x=>[x.doc.id,x.doc]));
  const compatible=all.length&&imported.length===all.length&&sources.size===1&&all.every(x=>x.rec.starVersion===version&&(version!==3||x.sourceGrid.out===x.grid.out));
  if(!all.length)throw Error('No matching particles');
  const seen=new Set()
  for(const x of imported){
    const id=JSON.stringify([x.doc.id,x.index])
    if(seen.has(id))throw Error('Duplicate source row. Select one revision or remove copied rows.')
    seen.add(id)
  }
  review.rejected=all.filter(x=>x.rec.qc==='Rejected').length
  $('#labAudit').textContent=all.length+' included · '+review.rejected+' rejected · '+groups[0].length+' centers only · '+all.filter(x=>x.tubeId!=null).length+' helical'
  const layout=$('#ioLayout').value;
  const mixed=layout==='normal'&&imported.length&&(imported.length!==all.length||sources.size>1);
  if(mixed){
    const omitted=[...sources.values()].reduce((n,doc)=>n+Runtime.relParse(doc.text).rows.length,0)-imported.length;
    review.mixed='Imported particles: '+imported.length+' | New picks: '+(all.length-imported.length)+' | Source files: '+sources.size+' | Omitted rows: '+omitted+'.';
    review.split=()=>splitPicks(all,bake);
  }
  const reduction=imported.length ? [
    'Export compatibility warning',
    'Imported particles: '+imported.length+' | New picks: '+(all.length-imported.length),
    'Source files: '+sources.size,
    'This conversion can discard source IDs, priors, offsets, optics and other metadata.',
    'Use Patch source STAR on one matching source to preserve columns.',
    'Continue with reduced metadata?'
  ].join('\n') : '';
  if(layout!=='normal'||(version===3&&!(mode!=='new'&&compatible&&$('#ioMissing').value!=='zero'))){
    if(mode==='patch'&&!mixed)throw Error('Use combined output to patch a source STAR.');
    review.warning=reduction;
    const peet=layout==='peet';
    if(!peet&&version!==3)throw Error('Select RELION 3 for per-tomogram STAR output');
    const docs=new Map(), ordered=all.slice();
    // Undo class grouping and preserve the original order within each file.
    const rank=new Map([...new Set(all.map(x=>x.doc?.id))].map((x,i)=>[x,i]));
    ordered.sort((a,b)=>rank.get(a.doc?.id)-rank.get(b.doc?.id)||(a.index??Infinity)-(b.index??Infinity));
    const picks=ordered.map(x=>{
      if(x.doc&&!docs.has(x.doc.id))docs.set(x.doc.id,Runtime.relParse(x.doc.text));
      const row=x.doc&&docs.get(x.doc.id).rows[x.index];
      return ScientificIO.convertPick({...x,row},bake);
    });
    const paths=new Set();
    for(const name of layout==='normal'?[null]:names){
      const set=name?picks.filter(p=>p.name===name):picks;
      const stem=name?ScientificIO.safeName(name)+'_':'';
      if(paths.has(stem.toLowerCase()))throw Error('Conflicting output names');
      paths.add(stem.toLowerCase());
      if(peet){
        const grid=all.find(x=>x.name===name).grid;
        const centers=set.filter(p=>!p.angles),poses=set.filter(p=>p.angles);
        if(centers.length){
          const points=centers.map(p=>p.pos.map((v,i)=>v-p.offset[i]));
          const base=ScientificIO.safeName(name)+'/undirected/centers';
          files.push([base+'.xyz',points.map(p=>p.join(' ')).join('\n')+'\n'],
            [base+'.mod',ScientificIO.pointModel(points,ScientificIO.binnedDims(grid.size,grid.out),Array(3).fill(grid.outStep),$('#modHalf').checked)]);
        }
        if(poses.length)files.push(...ScientificIO.peetBundle(poses,grid,{half:$('#modHalf').checked,refined:true,offsets:!bake&&$('#peetOffsets').checked}));
      }else for(const directed of [true,false]){
        const batch=set.filter(x=>!!x.angles===directed);
        if(batch.length)files.push([stem+(directed?'particles':'centers')+'.star',ScientificIO.relion3(batch,starValue)]);
      }
    }
    $('#ioDiff').textContent='Conversion · '+picks.length+' rows · '+(bake||peet&&!$('#peetOffsets').checked?'origins baked':'raw positions + offsets')+' · reduced metadata';
    $('#relText').hidden=false;
    $('#relText').textContent=files.map(([file])=>file).join('\n')+'\n'+files.filter(([,s])=>typeof s==='string').slice(0,3).map(([,s])=>s.split('\n',14).join('\n')).join('\n');
    relMsg(names.size+' tomograms · '+groups[1].length+' oriented · '+groups[0].length+' centers');
    return files;
  }
  if(mode==='patch'&&!mixed&&$('#ioMissing').value==='zero')throw Error('Zero angles requires a new table. Choose Keep or Oriented only to patch.');
  if(mode==='patch'&&!mixed&&!compatible)throw Error('Patch needs one imported STAR, matching format and no new picks.');
  if(mode!=='new'&&compatible&&$('#ioMissing').value!=='zero'){
    const doc=Runtime.relParse(imported[0].doc.text);
    const result=ScientificIO.relWrite(doc,all.map(x=>({...x,grid:x.sourceGrid})),{bake});
    review.manifest=patchManifest(doc,all,bake);
    const diff='Patch · '+result.deleted+' excluded · '+result.coordinates+' coordinates · '+result.angles+' poses · '+(bake?'baked':'offsets preserved');
    if(result.deleted)review.warning=diff+'\nRows outside the selection will be omitted. Export this subset?';
    $('#ioDiff').textContent=diff;
    $('#relText').hidden=false;
    $('#relText').textContent=result.text.split('\n',35).join('\n');
    relMsg(names.size+' tomograms · '+groups[1].length+' oriented · '+groups[0].length+' centers');
    return [['patched.star',result.text]];
  }
  if(mode==='patch'&&!mixed)throw Error('Use a new table to add missing angle columns.');
  review.warning=reduction;
  const originals=new Map();
  for(const x of imported){
    if(!originals.has(x.doc.id))originals.set(x.doc.id,Runtime.relParse(x.doc.text).rows);
    const source=originals.get(x.doc.id)[x.index];
    if(!source)throw Error('Source row unavailable');
    x.optics=Number(source.rawRow._rlnOpticsGroup);
  }
  $('#ioDiff').textContent='New table · '+all.length+' rows · source metadata omitted · display centers (offsets applied)';
  groups.forEach((rows, i) => {
    for(const [prefix,batch] of Workspace99.batches(rows))
      files.push([prefix+(i?'particles.star':'centers.star'),Runtime.relWrite(batch,version,starValue)]);
  });
  if (!files.length) throw Error("No matching particles");
  $("#relText").hidden = false;
  $("#relText").textContent = files
    .map(([name, text]) => name + "\n" + text.split("\n", 19).join("\n"))
    .join("\n");
  relMsg(
    names.size +
      " tomograms · " +
      groups[1].length +
      " oriented · " +
      groups[0].length +
      " centers",
  );
  return files;
}
$("#relPreview").onclick = () => relGuard(relBuild);
$("#relSave").onclick = () => saveRelionSelection(null);
const saveRelionSelection=ids=>
  relGuard(async () => {
    const review={}, rev=modelRevision;
    let files = relBuild(review,ids),
      dir = directoryKey,
      src = volume,
      target = chosen;
    if(review.rejected&&!confirm(review.rejected+' rejected reviews are included. Export them?'))return
    if(review.mixed){
      let split,problem;
      try{split=review.split()}catch(e){problem=e.message}
      const choice=await mixedDecision(review.mixed,problem);
      if(choice==='split'&&split)files=split;
      else if(choice!=='reduced'){relMsg('Export cancelled. No files written.');return}
      if(rev!==modelRevision)throw Error('Picks changed. Preview again.');
      review.warning='';
    }
    if(review.warning&&!confirm(review.warning)){relMsg('Export cancelled. No files written.');return}
    let blob,
      name = "relion" + $("#relVersion").value + "_";
    if (files.length === 1 && $("#ioLayout").value==="normal") {
      name += files[0][0];
      blob = new Blob([files[0][1]]);
    } else {
      const zip = roiArchive($("#ioLayout").value==="normal"?"RELION/":"");
      for (const [key, text] of files) await zip.add(key, new Blob([text]));
      blob = await zip.finish();
      name = files.some(([key])=>key.endsWith('_manifest.json'))?'split_picks.zip':$("#ioLayout").value==="peet"?"PEET.zip":name+"picks.zip";
    }
    if (dir !== directoryKey || src !== volume || target !== chosen)
      throw Error("Workspace changed");
    if (chosen || serverActive())
      relMsg("Saved · Model/" + (await saveLocal(name, blob, "Model")));
    else {
      downloadBlob(name, blob);
      relMsg("Download · " + name);
    }
  });


$('#peetOpen').onclick=()=>$('#peetFiles').click();
$('#peetFiles').onchange=e=>relGuard(async()=>{
  const files=[...e.target.files],source=volume,target=currentTomo;
  e.target.value='';
  const csv=files.find(f=>/\.csv$/i.test(f.name));
  const xyz=files.find(f=>/\.(xyz|mod|point|pts)$/i.test(f.name));
  if(!xyz||files.length!==(csv?2:1))throw Error('Select one point file and optionally one MOTL CSV');
  const grid=peetGrid(target);
  let points;
  if(/\.mod$/i.test(xyz.name)){
    const buffer=await xyz.arrayBuffer(),view=new DataView(buffer);
    points=ScientificIO.readPoints(buffer,$('#modHalf').checked);
    const expected=ScientificIO.binnedDims(grid.size,grid.out);
    const header=expected.map((_,i)=>view.getInt32(136+4*i));
    if(header.some((n,i)=>n!==expected[i])&&!confirm('MOD bounds '+header.join(' × ')+' differ from '+expected.join(' × ')+'. Point-only models may use smaller bounds. Keep coordinates at bin '+grid.out+' without rescaling?'))throw Error('Check PEET bin and model grid.');
  }else points=ScientificIO.readXYZ(await xyz.text());
  const rows=ScientificIO.importPeet(grid,points,csv?await csv.text():null,{offsetSign:$('#motlSubtract').checked?-1:1});
  if(!source||target!==currentTomo||volume!==source||!modOn||annDraft||target?.variant||source.offsetXYZ?.some(Boolean))throw Error('Open the original grid and finish the current edit first');
  const outside=rows.filter(x=>x.r.outsideGrid).length;
  if(outside&&!confirm(outside+' points outside grid. Keep unchanged?'))throw Error('Import cancelled.');
  const o=demoObject('PEET',0,typeColors[0],10,rows.map(x=>[x.center]));
  o.paired=!!csv;o.records=rows.map(x=>({...x.r,source_type:"peet",uid:Runtime.annotationId()}));
  modRemember();objects.push(o);modChoose(o,0);touchProject();
  relMsg('Imported '+rows.length+' PEET particles');
});

$('#exportManifest').onclick=()=>relGuard(async()=>{
  const review={};
  relBuild(review);
  if(!review.manifest)throw Error('Select a single source Patch. Split ZIP includes a manifest per source.');
  await CleaningPro.save('patch_manifest.json',JSON.stringify(review.manifest,null,2),'application/json');
  relMsg('Patch manifest exported for the current selection.');
});
