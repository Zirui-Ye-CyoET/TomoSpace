// Keep the full analysis model alive while the user is browsing other records.
window.analysisSession = {
  async setup(ws) {
    if(local){local.path=ws.path;local.directory=directoryKey=ws.key}
    chosen=ws.handle||null
    pathReady=!!(local||chosen)
    setDestination()
    if(ws.title){
      projectField.value=$('#libName').value=ws.title
      if(libraryDesktop)importTarget={project:ws.title,date:''}
    }
    if(ws.source)void readProject(()=>ws.source,true)
    else if(ws.importing)projectMenu(true)
    else if(ws.title)startWorkspace()
    else if(local?.inputCount)await loadInitialVolumes()
  },
  async launch(records){
    // Attach metadata for the entire selection. Fetch density only for the first volume.
    for(const r of records){
      const t={name:r.alias||r.name,originalName:r.name,index:r.index,label:r.label,tags:r.tags||[]}
      if(r.review)t.review={marks:[],shots:[],...r.review}
      attachRecord(t,r);tomos.push(t)
    }
    listTomos()
    await this.open(records[0],null,window.parent.launchProgress)
    if(records.length>1)$("#tomoPanel").open=true
  },
  addRecords(records){
    return enqueueImport(async()=>{
    const result=typeof records==='function'?await records():records
    const fresh=[]
    for(const r of result){
      if(tomos.some(t=>t.library?.id===r.id&&catalogRoots.get(t)===directoryKey))continue
      const t={name:r.alias||r.name,originalName:r.name,index:r.index,label:r.label,tags:r.tags||[]}
      if(r.review)t.review={marks:[],shots:[],...r.review}
      attachRecord(t,r);fresh.push(t)
    }
    if(!fresh.length)startMessage.textContent='Already added'
    return fresh
    })
  },
  async open(r, xyz, progress) {
    if (!r){
      if(window!==window.top&&!gallery.open&&!tomos.length&&projectPanel.hidden&&!appState.project.pending)startWorkspace()
      return
    }
    if (directoryKey !== local.directory)
      throw Error("Workspace changed. Save the project and refresh.");
    let entry = tomos.find((t) => t.library?.id === r.id);
    const fresh = !entry;
    if (fresh) {
      entry = {
        name: r.alias || r.name,
        originalName: r.name,
        index: r.index,
        label: r.label,
      };
      attachRecord(entry, r);
      tomos.push(entry);
    }
    entry.tags = r.tags || [];
    if (r.review)
      entry.review = { marks: [], shots: [], ...entry.review, ...r.review };
    if (currentTomo !== entry && !localDensity(entry) && (await inspectInput(entry))?.large) {
      if(xyz?.length===3)entry.viewPosition=xyz
      if(!entry.stack)await compactCover(entry,new AbortController().signal)
      if(xyz?.length===3)entry.stack.position=xyz.map((x,i)=>clamp(x,0,entry.stack.shape[i]-1))
      showGallery()
      if(!entry.stack)throw Error('Volume preview unavailable')
      return streamNavigate(tomos.indexOf(entry))
    }
    if (currentTomo !== entry) {
      if (gallery.open) closeGallery();
      if (!(await switchTomo(entry, true, progress))) {
        if (fresh) tomos.splice(tomos.indexOf(entry), 1);
        listTomos();
        throw Error(tomoNote.textContent || "Finish the active edit before switching volumes.");
      }
    }
    if (xyz?.length === 3 && !crop && !zRange) {
      for (let k = 0; k < 3; k++) P[k] = clamp(xyz[k], 0, D[k] - 1);
      render();
    }
    listTomos();
  },
  async leave() {
    if (switching || applyingStart || writing || warming)
      throw Error("Wait for the current task to finish.");
    await flushRecords();
    return {
      directory:directoryKey,path:local.path,id: currentTomo?.library?.id,
      xyz: currentTomo ? P.slice() : null,
    };
  },
};

function editWorkspace(nav){
 if(exporting||writing||capturing||applyingStart||projectBusy)return
 if(!local||offline){browse();return}
 const field=$(nav?'#navPath':'#startPath')
 if(nav){
  $('#destination').hidden=true
  $('#navPath').hidden=false
  $('#browse').hidden=false
  $('#browse').textContent='Browse…'
  $('#browse').classList.remove('on')
  $('#outputSettings').classList.remove('lockedPath')
 }else{
  $('#startCheck').hidden=true
  $('#startBrowse').disabled=false
 }
 field.value=startDirectory()
 field.readOnly=false;field.focus();field.select()
}
for(const nav of [false,true]){
 const label=$(nav?'#destination':'#startPath'),field=$(nav?'#navPath':'#startPath')
 label.ondblclick=()=>editWorkspace(nav)
 if(nav)label.onkeydown=e=>{if(e.key==='Enter')editWorkspace(true)}
 field.addEventListener('keydown',async e=>{
  if(e.key==='F2'){editWorkspace(nav);return}
  if(!['Enter','Escape'].includes(e.key))return
  e.stopPropagation();e.preventDefault()
  const status=nav?$('#pathNote'):startMessage
  if(e.key==='Escape'){setDestination();status.textContent='';return}
  if(field.readOnly)return
  $('#startPath').value=field.value
  try{await applyDirectory();setDestination();status.textContent='✓ '+startDirectory()}
  catch(err){status.textContent=err.message;if(nav)$('#startPath').value=startDirectory()}
 })
}
if(window===window.top)window.welcomeProject(local,ws=>window.analysisSession.setup(ws))
