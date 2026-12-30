// The file picker grants access only to explicitly selected files.
let relSkipped = new Set(), relRows = [],
  relOwner = null,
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
  if(!t&&!volume)return {name:$('#starTomo').value.trim()||modelStem(),dims:D,spacing:metric(),bin:1,size:D,pixel:metric()[0]};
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
    if(!t)continue;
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
// Resolve by saved mapping, exact path/stem, then token boundaries. Never choose a tie silently.
async function matchParticleInputs(candidates,required){
 const resolved=new Map(),unresolved=[];
 for(const m of candidates){
   const saved=tomos.filter(t=>t.relGrid?.name===m.name);
   const matches=saved.length?saved:tomos.filter(t=>Exchange.match(t.name,candidates).includes(m));
   if(matches.length===1)resolved.set(m,matches[0]);
   else if(required.has(m.name))unresolved.push([m,matches]);
 }
 if(unresolved.length){
   const dlg=deskDialog('matchParticles','Review tomogram mapping','<section></section>');
   const body=dlg.querySelector('section'),controls=[];
   for(const [m,choices] of unresolved){
     const row=document.createElement('label'),select=document.createElement('select');
     row.textContent=m.name+(choices.length?' · ambiguous':' · not matched');
     select.add(new Option('Skip',''));
     for(const t of tomos)select.add(new Option((choices.includes(t)?'• ':'')+t.name,String(tomos.indexOf(t))));
     row.append(select);body.append(row);controls.push([m,select]);
   }
   body.append(deskButton('Use mapping',()=>dlg.close('ok')));
   const ok=await new Promise(resolve=>{dlg.onclose=()=>resolve(dlg.returnValue==='ok');dlg.showModal()});
   dlg.remove();if(!ok)throw Error('Mapping cancelled');
   for(const [m,select] of controls)if(select.value!=='')resolved.set(m,tomos[+select.value]);
 }
 const map=new Map();
 for(const [m,t] of resolved){
   if(map.has(t))throw Error('Multiple names mapped to '+t.name+'. Review source names.');
   map.set(t,m);
 }
 return map;
}
async function commitImports(groups){
 const owner=currentTomo,rev=modelRevision,targets=[],dups=[],matchedOld=new Set();
 let count=0;
 for(const [t,sets] of groups){
   const prior=relModels(t),seen=new Set(),known=new Set();
   for(const o of prior.filter(Workspace99.live)){
     for(const r of o.records||[]){
       if(r.importKey)seen.add(r.importKey);
       const d=particleDocument(o,r);
       if(d)known.add(d);
     }
   }
   for(const o of sets.values()){
     const exact=o.starDoc&&[...known].find(d=>d.text===o.starDoc.text);
     if(exact){
       const keys=new Map(o.records.map(r=>[r.starIndex,r]));
       for(const old of prior)for(const r of old.records||[]){
         if(r.starId===exact.id&&keys.has(r.starIndex)){
           const incoming=keys.get(r.starIndex);
           matchedOld.add(r);
           incoming.importKey=r.importKey||incoming.importKey;
           seen.add(incoming.importKey);
         }
       }
     }
     for(const r of o.records){
       if(seen.has(r.importKey))dups.push(r);
       count++;
     }
   }
   targets.push({t,sets,prior,seen});
 }
 let mode='add';
 if(dups.length){
   const dlg=deskDialog('repeatParticles','Previously imported particles','<section></section>'),body=dlg.querySelector('section');
   body.textContent=dups.length+' of '+count+' incoming records match existing identities. Replace removes matching unlocked records, including edits.';
   for(const [key,title] of [['only','Import new particles only'],['add','Import as new set'],['replace','Replace matching particles'],['cancel','Cancel']])
     body.append(deskButton(title,()=>dlg.close(key),'duplicate_'+key));
   mode=await new Promise(resolve=>{dlg.onclose=()=>resolve(dlg.returnValue);dlg.showModal()});dlg.remove();
   if(!mode||mode==='cancel')throw Error('Import cancelled');
 }
 if(owner!==currentTomo||rev!==modelRevision||targets.some(({t})=>!tomos.includes(t)))throw Error('Workspace changed during import');
 const filter=(o,keep)=>{
   const indices=o.records.map((r,i)=>keep(r)?i:-1).filter(i=>i>=0);
   for(const key of ['items','records','names'])o[key]=indices.map(i=>o[key][i]);
 };
 const remove=new Set(dups.map(x=>x.importKey));
 const matches=r=>matchedOld.has(r)||remove.has(r.importKey);
 if(mode==='replace'&&targets.some(({prior})=>prior.some(o=>o.locked&&o.records?.some(matches))))throw Error('Unlock matching sets before replacement');
 let appended=0;
 for(const {t,sets,prior,seen} of targets){
   const added=[...sets.values()].filter(o=>{
     if(mode==='only')filter(o,r=>!seen.has(r.importKey));
     return o.items.length;
   }).map(o=>Runtime.identify(o));
   if(!added.length)continue;
   if(t===currentTomo)modRemember();
   const list=t===currentTomo?objects:t.state?.model?.objects||(t.annotationObjects??=[]);
   if(mode==='replace')for(const o of prior.slice()){
     if(!Workspace99.live(o)||!o.records?.some(matches))continue;
     filter(o,r=>!matches(r));
     if(!o.items.length)list.splice(list.indexOf(o),1);
   }
   list.push(...added);
   appended+=added.reduce((n,o)=>n+o.items.length,0);
   if(t===currentTomo)modChoose(added[0],0);
 }
 if(appended)touchProject();
 return appended;
}
async function importPeetFiles(files){
 const pairs=Exchange.groups(files),target=currentTomo,source=volume;
 if(!pairs.length||!volume||!modOn||annDraft)throw Error('Open a volume and finish the current pick first');
 const candidates=pairs.map(([f])=>({name:f.name.replace(/\.[^.]+$/,'')}));
 const mapped=pairs.length===1?new Map([[target,candidates[0]]]):await matchParticleInputs(candidates,new Set(candidates.map(m=>m.name)));
 const groups=new Map(),warnings=[];
 for(const [t,m] of mapped){
   if(t.variant||t===target&&source.offsetXYZ?.some(Boolean))throw Error('Open the original grid for PEET');
   const [points,csv]=pairs[candidates.indexOf(m)],info=relInfo(t);
   const grid={...info,out:peetGrid(t).out,allowOutside:true};
   const {rows,header}=await particleWorker('peet',{points,csv,grid,half:$('#modHalf').checked,subtract:$('#motlSubtract').checked},'Read PEET',relMsg);
   const dims=ScientificIO.binnedDims(grid.size,grid.out);
   if(header?.some((n,i)=>n!==dims[i]))warnings.push(points.name+' · MOD bounds '+header.join(' × ')+' vs '+dims.join(' × '));
   const outside=rows.filter(p=>p.r.outsideGrid).length;
   if(outside)warnings.push(outside+' centers outside grid');
   const o=demoObject(m.name+' · PEET',0,typeColors[0],10,rows.map(x=>[x.center]));
   o.paired=!!csv;
   o.records=rows.map(({r})=>({...r,source_type:'peet',uid:Runtime.annotationId(),
     importKey:JSON.stringify(['peet',points.name,r.sourcePose.id])}));
   groups.set(t,new Map([[m.name,o]]));
 }
 if(source!==volume||target!==currentTomo)throw Error('Volume changed');
 if(!groups.size)throw Error('No matching points');
 const total=[...groups.values()].flatMap(g=>[...g.values()]).reduce((n,o)=>n+o.items.length,0);
 $('#relSummary').textContent='PEET · '+total+' points · '+groups.size+' tomograms · '+pairs.filter(p=>p.length===2).length+' MOTL files';
 if(warnings.length&&!confirm(warnings.join('\n')+'\nKeep coordinates unchanged?'))throw Error('Import cancelled');
 const n=await commitImports(groups);relMsg('Imported '+n+' PEET particles');
}
function revealExchange(){
 if(globalThis.AnnotationUI)AnnotationUI.exit();
 for(let e=$('#relPanel');e;e=e.parentElement)if(e.tagName==='DETAILS')e.open=true;
 $('#relPanel').scrollIntoView({block:'nearest'});
}
async function importExchange(files){
 if(!files.length)return;
 const has=s=>files.some(f=>s.test(f.name));
 if(files.length===1&&(/\.json$/i.test(files[0].name)||/\.mod$/i.test(files[0].name)&&decodeMod(await files[0].arrayBuffer(),$('#modHalf').checked).objects.some(o=>o.type)))
   return openModel(files[0]);
 if(has(/\.json$/i))throw Error('Open one native model at a time.');
 revealExchange();
 if(has(/\.star$/i)){
   if(files.some(f=>!/^.*\.star$/i.test(f.name)))throw Error('Choose one format family at a time.');
   return relRead(files);
 }
 return importPeetFiles(files);
}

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
    const result = await particleWorker("parse",f,"Read STAR",relMsg);
    for (const m of result.meta) meta.push(m);
    const doc={id:Runtime.annotationId(),file:relPath(f),text:result.text};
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
  const mapping=await matchParticleInputs(candidates,new Set(names));
  if(currentTomo!==owner)throw Error('Tomogram changed');
  for (const [t,m] of mapping) {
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
  relSkipped = new Set(names.filter(n=>!matches.some(([,g])=>g.name===n)));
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
    (rows.length?(rows[0].centered?'Relion5 star':'Relion3 star')+' · '+rows.filter(r=>r.a||r.b).length+' oriented · '+new Set(rows.map(r=>r.cls)).size+' classes\n':'')+
    matches.map(([t,g])=>g.name+' → '+t.name+' · '+relInfo(t).pixel+' Å × '+relInfo(t).bin).join('\n')+
    (names.filter(n=>!matches.some(([,g])=>g.name===n)).map(n=>'\nUnmatched: '+n).join(''))+
    (refs.length ? "\n" + refs.join("\n") : "");
  if (names.length > 1 || meta.length > 1) $("#relScope").value = "all";
  $("#relMapping").open = true;
  relScopeChange();
  const bounds=()=>{let outside=0,matched=0;
    const grids=new Map(matches.map(([t])=>[relInfo(t).name,relGet(t)]));
    for(const row of rows){const grid=grids.get(row.name);if(grid){matched++;if(grid.decode(row).r.outsideGrid)outside++}}
    return {outside,matched}};
  try{
    const {outside,matched}=bounds();
    relMsg((outside||matched!==rows.length||conflicts.length?'Warning':'Valid')+' · '+outside+' outside grid · '+(rows.length-matched)+' unmatched · '+conflicts.length+' sampling overrides');
  }catch(e){relMsg('Error · '+e.message)}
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
  relGuard(async () => {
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
      if(relSkipped.has(row.name))continue;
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
      const stable=row.tomoParticleName||row.particleID;
      const importKey=JSON.stringify(['star',row.doc.file,row.name,stable??(row.doc.id+':'+row.index)]);
      o.records.push({importKey,importMeta:row.importMeta,cls:row.cls,source_type:"relion",starVersion:row.centered?5:3,starIndex:row.index,starId:row.doc.id, ...gridRecord(r,t.variant?.forward), uid: Runtime.annotationId() });
      if (row.id) o.names[i] = row.id;
      count++;
    }
    if (!count)
      throw Error("No matching particles. Check STAR names and scope.");
    if(outside&&!confirm(outside+' centers outside the reference or display grid. Keep all coordinates unchanged? Cancel to review the mapping.'))throw Error('Import cancelled.');
    const importedCount=await commitImports(groups);
    $("#relImport").disabled = true;
    relMsg(
      "Appended " +
        importedCount +
        " particles in " +
        groups.size +
        " tomograms · " +
        (relRows.length - count) +
        " outside scope · "+outside+" outside grid",
    );
    relRows=[];relOwner=null;
  });
function relRotation(r) {
  const mode = $("#relRoll").value;
  if (mode === "random" && !r.side) {
    return Exchange.roll($('#rollSeed').value,r.uid);
  }
  const angle = mode === "manual" && !r.side ? $("#relAngle").valueAsNumber : 0;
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

function relRequest(ids=null,override={}){
  if(annDraft)throw Error('Finish or cancel the current pick');
  const value=id=>$('#'+id).value,checked=id=>$('#'+id).checked;
  const settings={version:+value('relVersion'),layout:value('ioLayout'),mode:value('ioMode'),
    bake:value('ioOrigin')==='bake',zero:false,missing:value('ioMissing'),
    half:checked('modHalf'),offsets:checked('peetOffsets'),roll:value('relRoll'),seed:value('rollSeed'),
    angle:value('relAngle'),flip:checked('relFlip'),tangent:checked('relTangent'),center:value('relCenter'),
    qc:value('relQC'),scope:value('relScope'),...override};
  const items=[],grids=[],documents=Object.create(null);
  let excluded=0;
  for(const [name,{t,grid}] of relGrids()){
    const info=relInfo(t);
    grids.push({...info,name,out:settings.layout==='peet'?peetGrid(t).out:grid.out});
    const models=settings.scope==='object'?[obj]:relModels(t);
    models.filter(o=>o&&!o.type&&Workspace99.live(o)).forEach((o,j)=>{
      Runtime.identify(o).records.forEach((r,i)=>{
        if(ids&&!ids.has(r.uid))return;
        if(!Workspace99.included(o,r,settings.qc)){excluded++;return}
        const {center,frame}=relPose(...(t?onSource(t,r,o.items[i][0]):[r,o.items[i][0]]));
        if(!frame&&settings.missing==='omit'){excluded++;return}
        const doc=particleDocument(o,r);
        if(doc){
          if(documents[doc.id]&&documents[doc.id].text!==doc.text)throw Error('Conflicting source documents. Export sets separately.');
          documents[doc.id]=doc;
        }
        const {uid,starIndex,starId,starVersion,displayPixel,sourceBin,rel,peet,qc,tubeId,trackLength,cleanFlipped}=r;
        items.push({center,name,setId:o.uid,kind:Exchange.kind(r),cls:r.cls??o.starClass??j+1,
          rec:{uid,starIndex,starId,starVersion,displayPixel,sourceBin,rel,peet,qc,tubeId,trackLength,cleanFlipped},
          frame:frame||null});
      });
    });
  }
  return {settings,items,grids,documents,excluded};
}
function particleDocument(o,r){
  if(!r.starId)return null;
  return r.starId===o.starDoc?.id?o.starDoc:o.starDocs?.find(d=>d.id===r.starId);
}
function relReport(request,{files,review,stats}){
  const {items,settings}=request;
  const directed=items.filter(x=>x.frame).length;
  $('#labAudit').textContent=stats.count+' included · '+stats.excluded+' filtered · '+review.rejected+' rejected · '+Object.entries(stats.types).map(([k,v])=>v+' '+k).join(' · ');
  $('#ioDiff').textContent=(review.diff||'New table · reduced metadata')+' · '+(stats.verified?'Verified · '+stats.maxPixel.toExponential(2)+' px · '+stats.maxAngleDeg.toExponential(2)+'°':'Preview');
  $('#relText').hidden=false;
  $('#relText').textContent=files.map(([k])=>k).join('\n')+'\n'+files.filter(([,v])=>typeof v==='string').slice(0,3).map(([,v])=>v.split('\n',20).join('\n')).join('\n');
  relMsg(new Set(items.map(x=>x.name)).size+' tomograms · '+directed+' oriented · '+(items.length-directed)+' centers'+(stats.types['Axis only']?' · axis roll: '+settings.roll:''));
}
function relBuild(review={},ids=null){
  const request=relRequest(ids),result=Exchange.plan(request);
  Object.assign(review,result.review);relReport(request,result);return result.files;
}
async function verifiedPlan(ids=null){
  const request=relRequest(ids),rev=modelRevision,source=volume;
  const result=await particleWorker('verify',request,'Verify particle export');
  if(rev!==modelRevision||source!==volume)throw Error('Workspace changed. Preview again.');
  relReport(request,result);
  return {...result,request};
}
$('#relPreview').onclick=()=>relGuard(()=>verifiedPlan());
$('#relSave').onclick=()=>saveRelionSelection(null);
const saveRelionSelection=ids=>relGuard(async()=>{
  const rev=modelRevision,src=volume,dir=directoryKey,target=chosen;
  let {review,request,files,stats}=await verifiedPlan(ids);
  if(review.rejected&&!confirm(review.rejected+' rejected reviews are included. Export them?'))return;
  if(review.mixed){
    const choice=await mixedDecision(review.mixed,request.settings.zero?'Zero-angle initialization requires new tables.':'');
    if(choice==='split'){
      request.settings.split=true;
      ({files,stats,review}=await particleWorker('verify',request,'Verify split export'));
    }else if(choice!=='reduced'){relMsg('Export cancelled. No files written.');return}
    review.warning='';
  }
  if(review.warning&&!confirm(review.warning)){relMsg('Export cancelled. No files written.');return}
  if(rev!==modelRevision||dir!==directoryKey||src!==volume||target!==chosen)throw Error('Workspace changed. Retry export.');
  const {settings,grids}=request,format=settings.split?'split':settings.layout==='peet'?'peet':'relion'+settings.version;
  const receipt=await saveParticleJob(files,format,{...stats,grids,settings,sources:Object.values(request.documents).map(d=>d.file?.split(/[\\/]/).pop()),selectedOnly:!!ids});
  relMsg(receipt+' · Verified '+stats.count+' · '+stats.maxPixel.toExponential(2)+' px · '+stats.maxAngleDeg.toExponential(2)+'°');
});
$('#peetOpen').onclick=()=>$('#peetFiles').click();
$('#peetFiles').onchange=e=>relGuard(async()=>{
 const files=[...e.target.files];e.target.value='';await importPeetFiles(files);
});
$('#unifiedImport').onclick=()=>$('#modelOpen').click();

$('#exportManifest').onclick=()=>relGuard(async()=>{
  const {review}=await verifiedPlan();
  if(!review.manifest)throw Error('Select a single source Patch. Split ZIP includes a manifest per source.');
  await CleaningPro.save('patch_manifest.json',JSON.stringify(review.manifest,null,2),'application/json');
  relMsg('Patch manifest exported for the current selection.');
});
