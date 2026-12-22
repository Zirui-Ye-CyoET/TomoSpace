async function projectRequest(action,body,name=''){
 const res=await fetch('/project/'+action,{method:'POST',body,headers:{'X-TomoSpace':local.key,'X-Directory':directoryKey,'X-Project':encodeURIComponent(name)}})
 if(!res.ok)throw Error(await res.text())
 return action==='open'?res.blob():res.text()
}
function recoveryDB(key,value){
 return new Promise((resolve,reject)=>{
  const open=indexedDB.open('TomoSpaceRecovery',1)
  open.onupgradeneeded=()=>open.result.createObjectStore('sessions')
  open.onerror=()=>reject(open.error)
  open.onsuccess=()=>{
   const db=open.result,tx=db.transaction('sessions',value?'readwrite':'readonly'),s=tx.objectStore('sessions')
   const req=value?s.put(value,key):key?s.get(key):s.getAllKeys()
   tx.oncomplete=()=>{db.close();resolve(req.result)}
   tx.onabort=()=>{db.close();reject(tx.error)}
  }
 })
}
async function recentProjects(){
 const list=$('#recentProjects');list.replaceChildren()
 try{
  const rows=serverActive()?JSON.parse(await projectRequest('list','')):(await recoveryDB()).map(name=>({name}))
  if(!rows.length)list.textContent='No saved projects here.'
  for(const {name,time,archived} of rows){
   const btn=document.createElement('button')
   btn.textContent=(archived?'Recovery · ':'')+name
   if(time){
    const when=document.createElement('time');when.textContent=new Date(time).toLocaleString('en-GB')
    btn.append(when)
   }
   if(archived||name.includes('.recovery.'))btn.classList.add('recovery')
   btn.onclick=()=>readProject(()=>time?projectRequest('open',archived?'archive:'+name:name):recoveryDB(name))
   list.append(btn)
  }
 }catch(e){list.textContent=e.message}
}
function projectMenu(on){
 if(!on&&appState.project.pending&&!projectPanel.hidden&&!projectBusy)return
 if(!on)$('#doneProject').hidden=true
 if(on)(gallery.open?gallery:document.body).append(projectPanel)
 if(!on&&projectPanel.contains(document.activeElement))$('#projectsBtn').focus()
 projectPanel.hidden=!on;$('#projectsBtn').classList.toggle('on',on)
 if(on){
  if(currentTomo&&$('#projectStatus').textContent==='Open a tomogram to start.')projectNote(tomos.length+' volume(s) · Ready to save')
  recentProjects()
 }
}
async function projectTask(fn,quiet=false){
 if(projectBusy)return false
 projectBusy=true;$('#projectsBtn').setAttribute('aria-busy','true')
 try{await fn();return true}
 catch(e){projectNote(e.message,true);if(!quiet)projectMenu(true);return false}
 finally{projectBusy=false;$('#projectsBtn').removeAttribute('aria-busy')}
}
function projectTitle(name){
 name=name.trim().replace(/\.tsp$/i,'')
 if(!/^[\p{L}\p{N}_(). -]{1,64}$/u.test(name)||/^\.+$/.test(name)||/\.$/.test(name))throw Error('Use 1–64 letters, digits, spaces, dots, _ or -')
 return name
}
async function writeProject(auto=false,copy=false){
 return monitorRun(auto?'Recovery copy':'Save project',()=>saveSession81(auto,copy))
}
async function saveSession81(auto,copy){
 if(local?.desktop===false&&!serverActive())throw Error('Server offline. Reconnect before saving your Linux project.')
 if(binEdited&&!flushBin())throw Error('Check binning values before saving.')
 if(!tomos.length||!projectAllowed()||appState.project.pending)throw Error(currentTomo?'Finish edits or relinking first.':'Open a tomogram first.')
 const name=projectTitle(copy?$('#projectAs').value:projectField.value||appState.project.name||'Untitled')
 if(copy&&name===appState.project.name)throw Error('Choose a different name.')
 const id=copy?projectID():appState.project.id,queue=tomos.slice(),dest=directoryKey
 await flushRecords()
 const entries=[]
 for(const row of queue){
  const t=sourceGrid(row)
  if(!t.digest)projectNote('Checking · '+t.name)
  const hash=await fingerprint(t)
  const ref=await projectVolumeRef(t)
  entries.push({hash,ref,contentHash:t.contentHash,prior:await previousVolumes(t)})
 }
 if(!projectAllowed()||currentTomo&&!queue.includes(currentTomo)||queue.length!==tomos.length||queue.some((t,i)=>t!==tomos[i]))throw Error('Workspace changed. Retry save.')
 if(browsing>=0)rvFlush()
 rememberTomo()
 queue.forEach((t,i)=>Object.assign(entries[i],{name:t.name,auxiliary:(sourceGrid(t).auxiliary||[]).filter(a=>a.ref),leveling:t.leveling,relGrid:t.relGrid,annotationObjects:t.annotationObjects,annotationLabels:t.annotationLabels,library:t.library,tags:t.tags,originalName:sourceGrid(t).originalName,calibration:sourceGrid(t).calibration,state:t.state,selected:t.selected,include:t.include,factor:t.factor,binRecipe:t.binRecipe,mdoc:t.mdoc,review:t.review,viewPosition:t.stack?.position||t.viewPosition,viewAngles:t.stack?.angles||t.viewAngles,...gridSave(t)}))
 const slice=oblique.on?Object.fromEntries(['axis','pan','cursor','pin','rotate','high','a','angles','offset','pivot','zoom','count'].map(k=>[k,oblique[k]])):null
 if(slice){slice.depth=$('#slImg').value;slice.mode=$('#slMode').value}
 const rev=appState.project.revision,data=packSession({entries,ui:projectUI(),slabMargin,active:currentTomo?queue.indexOf(currentTomo):Math.max(0,browsing),reviewOnly:!currentTomo,reviewIndex:browsing,layerSerial,sequence,layout:layoutData(),model:modOn,slice,measuring,ruler})
 const raw=new Blob([JSON.stringify({format:'TomoSpace/2',schema:1,id,name,data})])
 if(raw.size>512*1024*1024)throw Error('Project exceeds 512 MiB. Reduce labels or history.')
 const zip=await new Response(raw.stream().pipeThrough(new CompressionStream('gzip'))).blob()
 const blob=new Blob(['TSP2'+id+'\n',zip],{type:'application/octet-stream'})
 let file=name+(auto?'.'+id.slice(0,8)+'.recovery':'')+'.tsp'
 if(dest!==directoryKey)throw Error('Working directory changed. Retry save.')
 if(serverActive())await projectRequest(auto?'auto':'save',blob,file)
 else if(auto)await recoveryDB(file,blob)
 else if(chosen)file=await saveLocal(file,blob,'Project')
 else downloadBlob(file,blob)
 if(!auto){
  $('#projectReceipt').textContent=serverActive()||chosen?saveReceipt('Project',file):'Browser download · '+file
  appState.project.saved(id,name,rev);projectField.value=name
  $('#saveNameRow').hidden=true
 }
 appState.project.recoveryRevision=rev
 projectNote((auto?'Recovery · '+file:$('#projectReceipt').textContent)+' · '+new Date().toLocaleTimeString('en-GB'))
 if(!projectPanel.hidden)recentProjects()
}

async function decodeTsp(blob){
  if(!blob||blob.size>512*1024*1024)throw Error('Invalid project size.')
  const marker=await blob.slice(0,37).text()
  if(!/^TSP2[a-f0-9]{32}\n$/.test(marker))throw Error('Unsupported project file.')
  const stream=blob.slice(37).stream().pipeThrough(new DecompressionStream('gzip'))
  let bytes=0
  const bounded=stream.pipeThrough(new TransformStream({transform(chunk,c){
   if((bytes+=chunk.length)>512*1024*1024)throw Error('Project too large.')
   c.enqueue(chunk)
  }}))
  const raw=Runtime.migrateProject(await new Response(bounded).json(),marker)
  const name=projectTitle(raw.name),doc=unpackSession(raw.data)
  for(const entry of doc.entries){
   if(entry.auxiliary&&(!Array.isArray(entry.auxiliary)||entry.auxiliary.some(a=>!['Mask','Score'].includes(a?.kind)||typeof a.name!=='string'||!/^[a-f0-9]{64}$/.test(a.hash)||!/^[a-f0-9]{64}$/.test(a.ref))))throw Error('Invalid template matching map reference')
   const lv=entry.leveling
   if(lv){
    const vector=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite)
    if(!vector(lv.angles,2)||!vector(lv.pos,3)||!Number.isFinite(lv.margin)||
       (lv.band!=null&&!vector(lv.band,2))||!Array.isArray(lv.files)||
       lv.files.some(f=>typeof f?.path!=='string'||typeof f.transform!=='string'))
      throw Error('Invalid lamella settings')
   }
   if(entry.derivatives && (!Array.isArray(entry.derivatives)||entry.derivatives.some(f=>typeof f?.path!=="string"||!/^[a-f0-9]{64}$/.test(f.ref)||!Number.isSafeInteger(f.factor)||f.factor<2)))throw Error("Invalid variant list")
   for(const [,saved] of entry.savedGrids||[]){
    const ids=new Set()
    for(const o of saved.state?.model?.objects||saved.annotationObjects||[])Runtime.validateRecords(o,ids)
   }
   const ids=new Set()
   for(const o of entry.state?.model?.objects||entry.annotationObjects||[])Runtime.validateRecords(o,ids)
  }
  return {name,doc,raw}
}
function lockReload(on){
 for(const id of ['galleryTop','startPage','startFooter'])$('#'+id).inert=on
 $('#startRows').setAttribute('aria-busy',String(on))
}
function previewReload(doc){
 projectMenu(false)
 startWorkspace()
 lockReload(true)
 $('#startEmpty').hidden=true
 $('#startCount').textContent=doc.entries.length+' saved'
 startMessage.textContent='Loading tomograms…'
 const rows=doc.entries.map((src,i)=>{
  const row=document.createElement('button'),d=doc.ui?.drafts?.[i]
  row.className='startCols'
  row.classList.toggle('chosen',!!doc.ui?.selected?.[i])
  const bin=(d?.input||src.displayFactor||src.factor||'?')+'×'+(d?.target?' → '+d.target+'×':'')
  for(const value of [String(i+1).padStart(3,'0'),d?.name||src.name,'Queued','—',bin]){
   const cell=document.createElement('span')
   cell.title=cell.textContent=value
   row.append(cell)
  }
  return row
 })
 $('#startRows').replaceChildren(...rows)
 $('#startTable').scrollTop=0
 return rows
}
async function readProject(read,startFirst=false,serverSelection=null){
 await projectTask(async()=>{
  if(appState.project.pending||!projectAllowed())throw Error('Finish edits or relinking first.')
  const startRev=appState.project.revision
  projectNote('Reading project…')
  const dest=serverSelection?await window.openServerProject(local,serverSelection):null
  const blob=dest?.source||await read()
  const {name,doc,raw}=await decodeTsp(blob)
  if(startRev!==appState.project.revision)throw Error('Workspace changed. Reopen the project.')
  if(tomos.length&&appState.project.dirty&&appState.project.recoveryRevision!==appState.project.revision)await writeProject(true)
  if(importPending)throw Error("Wait for the import queue to finish.")
  if(startFirst&&warming){warmAbort.abort();await warmTask}
  const task=appState.project.pending={doc,name,startFirst,dest,id:raw.id,matches:new Map(),byEntry:new Map(),rev:appState.project.revision}
  $('#relinkBox').hidden=false
  const rows=startFirst&&doc.ui?.page==='start'?previewReload(doc):null
  if(!rows){projectMenu(true);projectNote('Restoring · '+name)}
  for(const [i,src] of doc.entries.entries()){
   const status=rows?.[i].children[2]
   if(!status)projectNote('Restoring · '+name+' · '+(i+1)+' / '+doc.entries.length)
   if(status){
    status.textContent='Loading…'
    startMessage.textContent='Loading tomograms · '+(i+1)+' / '+rows.length
   }
   if(!src.ref&&task.matches.has(src.hash)){if(status)status.textContent='Verified';continue}
   const candidates=tomos.map(sourceGrid).filter(t=>t.digest===src.hash||t.name===src.name)
   if(local&&src.ref){
    try{const t=JSON.parse(await postLocal('/project/resolve',src.ref));if(t)candidates.unshift(t)}catch{}
   }
   await matchSources(candidates,src.hash)
   if(status)status.textContent=task.matches.has(src.hash)?'Verified':'Locate source'
   if(task.matches.has(src.hash))task.byEntry.set(src,task.matches.get(src.hash))
  }
  await resumeProject()
 })
}
async function matchSources(candidates,wanted){
 const task=appState.project.pending
 for(const t of candidates){
  try{
   const hash=await fingerprint(t)
   if(task.doc.entries.some(s=>s.hash===hash))task.matches.set(hash,t)
   if(wanted===hash)return
   if(t.contentHash&&t.fileSpacing?.every(Science.validSpacing)){
    for(const src of task.doc.entries){
     if(src.contentHash!==t.contentHash||src.hash===hash)continue
     if(!task.matches.has(src.hash)||wanted===src.hash)task.matches.set(src.hash,t)
     if(wanted===src.hash)return
    }
   }
  }catch{}
 }
}
async function resumeProject(){
 const {doc,matches,name,id,rev,startFirst,dest}=appState.project.pending
 const missing=doc.entries.filter(t=>!matches.has(t.hash))
 if(missing.length){
  const prompt=$('#sourcePrompt')
  prompt.replaceChildren(document.createTextNode('Saved Start list · '+doc.entries.length+' volumes'))
  doc.entries.forEach((t,i)=>{
   const line=document.createElement('span'),d=doc.ui?.drafts?.[i]
   line.style.display='block'
   line.textContent=(matches.has(t.hash)?'✓ ':'Missing · ')+t.name+' · Bin '+(d?.input||t.factor||'?')+'×'+(d?.target?' → '+d.target+'×':'')
   prompt.append(line)
  })
  projectNote('Missing or different MRC · '+missing.length+'. Locate the original data.',true)
  projectMenu(true);return
 }
 if(appState.project.revision!==rev||!projectAllowed())throw Error('Workspace changed. Cancel and reopen.')
 const entries=doc.entries.map(src=>{
  const {name,originalName,state,calibration,hash,selected,include,factor,review,library,tags}=src
  const {index,file,handle,label,stamp,digest,digestStamp,contentHash,fileSpacing}=appState.project.pending.byEntry.get(src)||matches.get(hash)
  const recalibrated=digest!==hash
  if(recalibrated&&state)state.spacing=fileSpacing.slice()
  return {name,originalName,state,auxiliary:src.auxiliary||[],leveling:src.leveling,relGrid:src.relGrid,annotationObjects:src.annotationObjects,annotationLabels:src.annotationLabels,previous:previousStub(src.prior),binRecipe:src.binRecipe,mdoc:src.mdoc,viewPosition:src.viewPosition,viewAngles:src.viewAngles,calibration:recalibrated?null:calibration,selected,include,factor,review,library,tags,index,file,handle,label,stamp,digest,digestStamp,contentHash,fileSpacing,recalibrated}
 })
 if(warming){warmAbort.abort();await warmTask}
 if(gallery.open&&!startFirst)closeGallery()
 const oldMargin=slabMargin
 const oldDest=local&&{path:local.path,key:directoryKey}
 if(dest&&dest.key!==directoryKey){
  await flushRecords()
  if(dirtyModel){await flushModel();if(dirtyModel)throw Error('Save model before switching workspaces.')}
  useServerWorkspace(dest)
 }
 await registerSources(entries,{},true)
 for(let i=0;i<entries.length;i++)entries[i]=await restoreGrid(entries[i],doc.entries[i])
 const prev=tomos.slice(),entry=entries[doc.active],state=entry.state
 const streamRestore=!currentTomo&&doc.ui?.page==='navigate'&&!doc.model&&!doc.slice&&!doc.measuring&&!doc.ui.painting&&!doc.reviewOnly&&(await inspectInput(entry))?.large
 const defer=!currentTomo&&(streamRestore||doc.ui?.page!=='navigate')&&(await inspectInput(entry))?.large
 if(streamRestore&&state?.P)entry.viewPosition=state.P.slice()
 const cached=localDensity(currentTomo)
 if(cached&&currentTomo.index!=null&&entry.index===currentTomo.index&&entry.stamp===currentTomo.stamp&&entry.digest===currentTomo.digest)entry.resumeVolume=cached
 releaseOriginal()
 setMargin(doc.slabMargin)
 projectNote('Restoring · '+name)
 tomos.splice(0,tomos.length,...entries)
 if(!defer&&!await switchTomo(entry,true,f=>projectNote('Restoring · '+name+' · '+Math.floor(100*f)+'%'))){
  if(dest)useServerWorkspace(oldDest)
  setMargin(oldMargin);tomos.splice(0,tomos.length,...prev);listTomos()
  throw Error('Could not restore project · '+tomoNote.textContent)
 }
 delete entry.resumeVolume
 layerSerial=Math.max(layerSerial,doc.layerSerial);sequence=Math.max(sequence,doc.sequence)
 importLayout(doc.layout);layoutWrite()
 if(!defer){
 if(doc.model)modelMode(true)
 if(doc.slice&&!entry.versionWarning){
  slicerMode(true);setAxis(doc.slice.axis)
  for(const k of ['pan','cursor','pin','rotate','high','a','angles','offset','pivot','zoom','count'])if(Object.hasOwn(doc.slice,k))oblique[k]=doc.slice[k]
  $('#slImg').value=doc.slice.depth;$('#slMode').value=doc.slice.mode
  P=state.P.slice();finishSlice()
 }
 measuring=!entry.versionWarning&&!!doc.measuring;ruler=entry.versionWarning?null:doc.ruler
 if(measuring&&!oblique.on)showTool('measurePanel')
 else if(enabled&&!doc.model&&!doc.slice)showTool('roiPanel')
 updatePanel();render()
 }else listTomos()
 appState.project.saved(id,name,appState.project.revision);projectField.value=name;appState.project.recoveryRevision=appState.project.revision
 appState.project.pending=null;$('#relinkBox').hidden=$('#saveNameRow').hidden=true
 projectNote('Opened · '+name+(entries.some(t=>t.recalibrated)?' · Updated MRC calibration':''));projectMenu(false)
 restoreProjectUI(doc.ui,entries)
 if(entries.some(t=>t.versionWarning))projectNote('Derived volume unavailable · Original restored',true)
 scheduleOriginal()
 lockReload(false)
 const ui=doc.ui, page=ui?.page||(doc.reviewIndex>=0?'view':doc.reviewOnly?'start':'navigate')
 const viewIndex=page==='view'&&entries[doc.reviewIndex]?doc.reviewIndex:-1
 const streamIndex=streamRestore?doc.active:page==='stream'&&Number.isInteger(ui?.fast?.index)&&entries[ui.fast.index]?ui.fast.index:-1
 const target=entries[streamIndex]||entries[viewIndex]||entry
 restoredView=null
 if(page==='navigate'&&!doc.reviewOnly&&!streamRestore){
  if(gallery.open)closeGallery()
  if(ui?.painting&&activeLayer)paintMode(true)
  render()
  return
 }
 if(viewIndex>=0||streamIndex>=0){
  if(viewIndex>=0){target.selected=true;restoredView=ui}
  // Prepare the active stack first, without waiting for the other covers.
  try{
   if((await inspectInput(target))?.large)await compactCover(target,new AbortController().signal)
  }catch(e){projectNote(e.message,true)}
 }
 showGallery()
 if(page==='start'||(!ui&&doc.reviewOnly)){
  openStart()
  $('#startTable').scrollTop=ui?.startScroll||0
 }else if(streamIndex>=0){
  if(!target.stack)await warmTask
  if(gallery.open&&target.stack?.remote)streamNavigate(streamIndex,ui.fast)
 }else if(viewIndex>=0){
  if(!target.stack)await warmTask
  if(gallery.open&&browsing<0&&tomos[viewIndex]===target){
   if(target.stack)await showXY(viewIndex)
   else {restoredView=null;$('#galleryTotal').textContent='Preview unavailable · '+target.name}
  }
 }else if(page==='summary'){
  await warmTask
  if(gallery.open&&browsing<0){
   $('#summaryTab').click()
   if(Number.isInteger(ui.summaryPage)&&ui.summaryPage>0){sumPageIndex=ui.summaryPage;previewSummary()}
  }
 }else gridXY.scrollTop=ui?.scroll||0

}
$('#relinkProject').onclick=()=>$('#projectFiles').click()
$('#projectFiles').onchange=e=>{
 const list=Array.from(e.target.files,file=>({file,name:file.name}));e.target.value=''
 projectTask(async()=>{await matchSources(list);await resumeProject()})
}
$('#locateLauncher').hidden=!local
if(local?.desktop===false&&window!==window.top&&window.parent.pickForStart){
 $('#locateLauncher').textContent='Locate on server…'
 $('#relinkProject').textContent='Local files…'
 $('#locateLauncher').onclick=()=>{
  const task=appState.project.pending
  if(!task||projectBusy)return
  window.parent.pickForStart(task.dest?.key||directoryKey,null,records=>projectTask(async()=>{
   if(task!==appState.project.pending)return
   await matchSources(records);await resumeProject()
  }))
 }
}else $('#locateLauncher').onclick=()=>projectTask(async()=>{
 await matchSources(JSON.parse(await postLocal('/pick/volumes','')));await resumeProject()
})
$('#abortProject').onclick=()=>{
 if(projectBusy)return
 const preview=appState.project.pending?.startFirst&&appState.project.pending.doc.ui?.page==="start"
 appState.project.pending=null;$('#relinkBox').hidden=true;projectNote('Open canceled.')
 if(preview){lockReload(false);showGallery();openStart();projectMenu(false)}
}
$('#projectsBtn').onclick=()=>projectMenu(projectPanel.hidden)
$('#closeProject').onclick=()=>projectMenu(false)
$('#refreshProjects').onclick=recentProjects
function useServerWorkspace(dest){
 local.path=dest.path;local.directory=directoryKey=dest.key
 pathReady=true;offline=false;chosen=null
 setDestination()
 if(window!==window.top)window.parent.setProjectWorkspace?.({path:dest.path,key:dest.key})
}
if(local?.desktop===false){
 const upload=document.createElement('button')
 upload.textContent='Import from this computer…'
 upload.onclick=()=>$('#projectInput').click()
 $('#recentProjects').before(upload)
 $('#openProject').textContent='Open server…'
}
$('#openProject').onclick=()=>{
 if(local?.desktop!==false)return $('#projectInput').click()
 if(projectBusy||appState.project.pending)return
 window.pickServerProject(local,local.path,item=>{
  projectMenu(true)
  const done=$('#doneProject')
  done.hidden=false
  done.onclick=()=>{done.hidden=true;readProject(null,true,item)}
  projectNote(item.path+'/Project/'+(item.archive?'.recovery/':'')+item.name)
  done.focus()
 })
}
$('#projectInput').onchange=e=>{
 const file=e.target.files[0];e.target.value=''
 if(!file||projectBusy)return
 projectMenu(true)
 const done=$('#doneProject')
 done.hidden=false;done.onclick=()=>{done.hidden=true;readProject(()=>file,true)}
 projectNote(file.name)
 done.focus()
}
$('#saveProject').onclick=()=>projectTask(()=>writeProject())
$('#saveProjectAs').onclick=()=>{
 projectMenu(true);$('#saveNameRow').hidden=false
 $('#projectAs').value=(projectField.value||'Untitled')+' copy';$('#projectAs').select()
}
$('#confirmAs').onclick=()=>projectTask(()=>writeProject(false,true))
projectField.oninput=touchProject
$('#pinImage').addEventListener('change',touchProject)
$('#layoutReset').addEventListener('click',touchProject)
$('#layoutAnalysis').addEventListener('click',touchProject)
appState.tools.shortcut('project',e=>{
 if((gallery.open||document.querySelector('dialog[open]'))&&projectPanel.hidden)return
 if(e.key==='Escape'&&!projectPanel.hidden){projectMenu(false)}
 else if(e.key==='Enter'&&projectPanel.contains(e.target)&&e.target.tagName==='INPUT')$(e.target.id==='projectAs'?'#confirmAs':'#saveProject').click()
 else if((e.ctrlKey||e.metaKey)&&e.code==='KeyS')$(e.shiftKey?'#saveProjectAs':'#saveProject').click()
 else if(projectPanel.contains(e.target)){e.stopImmediatePropagation();return}
 else if(projectPanel.contains(e.target)){e.stopImmediatePropagation();return}
 else if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&(e.key==='F8'||e.key.toLowerCase()==='f')&&!e.repeat&&!e.target.closest('input:not([type=range]),textarea,select,[contenteditable]')){touchProject();$('#focusAll').click()}
 else return
 e.preventDefault();e.stopImmediatePropagation()
},true)
document.addEventListener('pointerdown',e=>{
 if(!projectPanel.hidden&&!appState.project.pending&&!e.target.closest('#serverProjects,#projectMenu,#projectsBtn,#galleryProject'))projectMenu(false)
},true)
for(const event of ['pointerup','change','keydown','wheel','input'])document.addEventListener(event,e=>{
 if(!e.isTrusted||e.target.closest?.('#taskDesk,#compare81,#serverProjects,#projectMenu,#projectsBtn,#galleryProject,#library,#openLibrary,#galleryLibrary')||['Control','Shift','Alt','Meta'].includes(e.key))return
 touchProject()
},true)
async function recoverTick(){
 if(tomos.length&&!warming&&!appState.project.pending&&!projectBusy&&$('#autoProject').checked&&appState.project.revision!==appState.project.recoveryRevision&&projectAllowed())
  await projectTask(()=>writeProject(true),true)
}
setInterval(recoverTick,60000)
document.addEventListener('visibilitychange',()=>{if(document.hidden&&appState.project.dirty)recoverTick()})
try{importLayout(JSON.parse(localStorage.getItem('tomo-layout')))}catch{}
applyLayout()
if(local)postLocal('/project/layout','').then(raw=>{
 if(!layoutReady&&!appState.project.revision&&!projectBusy&&!appState.project.name){importLayout(JSON.parse(raw));render()}
}).catch(()=>{}).finally(()=>layoutReady=true)
else layoutReady=true


resetZoom();resetLevels();window.onresize=render;listItems();promote(0)
initStack()
function modelFromHash(){if(location.hash==='#model')modelMode(true)}
window.addEventListener('hashchange',modelFromHash)
modelFromHash()
function loadInitialVolumes(){if(local?.inputCount)return postLocal('/inputs','').then(raw=>addTomos(JSON.parse(raw).map((item,index)=>({...item,index}))))
 .catch(err=>{showTool('volumePanel');$('#status').textContent=err.message})

}
