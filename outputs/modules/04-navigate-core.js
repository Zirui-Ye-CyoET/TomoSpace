function guidesHidden(){return document.documentElement.classList.contains('noGuides')}
const features={
measurement:Runtime.createMeasurement(bindings),
roi:Runtime.createRoi(bindings),
segmentation:Runtime.createSegmentation(bindings),
model:Runtime.createModel(bindings),
review:Runtime.createReview(bindings),
gallery:Runtime.createGallery(bindings),
overlays:Runtime.createOverlays(bindings),
planes:Runtime.createPlanes(bindings),
history:Runtime.createHistory(bindings)
}
const local=window.localOutput
const defaultRoot=local?.defaultPath||local?.path
let directoryKey=local?.directory||''
appState.tools.shortcut('session-removal',e=>{
 if(e.altKey||e.repeat||!(e.ctrlKey||e.metaKey)||e.target.closest('input,textarea,select,[contenteditable=true]')||document.querySelector('dialog:modal'))return
 if(!['start','gallery'].includes(tsActivePage())||!['KeyZ','KeyY'].includes(e.code))return
 e.preventDefault();e.stopImmediatePropagation()
 sessionHistory(e.shiftKey||e.code==='KeyY')
},true)
appState.tools.shortcut('boundary-review',e=>globalThis.boundaryReviewKey?.(e),true)
appState.tools.shortcut('startup',e=>{
 if(e.key==='Escape'&&cine){e.preventDefault();e.stopImmediatePropagation();cineStop();return}
 if(e.target.closest?.('.cineBar'))return
 if(e.target.closest?.("#serverProjects,#lamella,#fastNav,.deskDialog"))return
 if(workbenchKey(e))return
 if(e.target.closest('#projectMenu'))return
 if(e.target.id==='startPath'||e.target.id==='navPath')return
 if(document.getElementById('gallery').open){e.stopImmediatePropagation();galleryKeys(e)}
},true)
let capturing=false,chosen=null,offline=false,writing=false
let pathReady=false
function lockWorkspace(){
 const ready=pathReady&&!offline
 $('#startPath').value=startDirectory()
 $('#startPath').readOnly=ready||!local
 $('#startPath').title=$('#destination').title=ready?'Double-click to edit. Enter to confirm, Esc to cancel.':''
 $('#startCheck').hidden=!ready
 $('#startBrowse').disabled=false
 $('#destination').hidden=false
 $('#navPath').hidden=true
 $('#outputSettings').classList.toggle('lockedPath',ready)
 if(ready){
  $('#defaultPath').hidden=true
  $('#browse').hidden=true
 }else $('#browse').hidden=false
}
function setDestination(){
 document.querySelector('#modelRecover').hidden=!!(chosen||local&&!offline)
 const label=document.querySelector('#destination')
 document.querySelector('#browse').classList.toggle('on',!!(chosen||directoryKey))
 document.querySelector('#browse').textContent=chosen||directoryKey?'✓ Browse…':'Browse…'
 label.textContent=chosen?chosen.name:local&&!offline?local.path:offline?'Service offline · Choose a folder':'Browser downloads'
 const capPath=document.querySelector('#rvCapturePath')
 if(capPath){
  const root=chosen?chosen.name:local&&!offline?local.path:''
  const sep=root.includes('\\')?'\\':'/'
  capPath.textContent=root?'Save to: '+root.replace(/[\\/]+$/,'')+sep+'Image':'Save to: Browser downloads'
  capPath.title=capPath.textContent
 }
 document.querySelector('#defaultPath').hidden=!chosen&&!offline&&!directoryKey
 document.querySelector('#defaultPath').textContent=local?'Use default path':'Use downloads'
 lockWorkspace()
}
const serverActive=()=>local&&!chosen&&!offline
function downloadBlob(name,blob){
 const a=document.createElement('a')
 a.download=name;a.href=URL.createObjectURL(blob);a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
async function postLocal(path,body,dest=directoryKey){
 if(local?.remote&&path.startsWith('/pick/'))return remotePick(path.slice(6))
 let res
 try{res=await fetch(path,{method:'POST',headers:{'X-TomoSpace':local.key,'X-Directory':dest},body})}
 catch{
  offline=true;setDestination()
  throw Error('Local service unavailable. Use Browse… to choose a folder or download instead.')
 }
 if(res.status===403){offline=true;setDestination();throw Error('Session expired. Use Browse… to continue.')}
 const text=await res.text()
 if(!res.ok)throw Error(text)
 return text
}
async function saveLocal(name,blob,dir='ROI'){
 if(chosen){
  const folder=await chosen.getDirectoryHandle(dir,{create:true})
  const dot=name.lastIndexOf('.')
  for(let i=1;i<=9999;i++){
   const actual=i===1?name:name.slice(0,dot)+'_'+String(i).padStart(3,'0')+name.slice(dot)
   try{await writeNew(folder,actual,blob);return actual}
   catch(err){if(!err.message.startsWith('File already exists:'))throw err}
  }
  throw Error('Select another folder.')
 }
 if(!serverActive())throw Error('Select a working directory.')
 return postLocal('/save/'+dir+'/'+encodeURIComponent(name),blob)
}
async function localCopy(name,blob,area,feature){
 if(writing||exporting||(capturing&&feature!=='Image'))return
 writing=true;updatePanel()
 area.textContent='Saving…'
 try{area.textContent='Saved · '+feature+'/'+await saveLocal(name,blob,feature)}
 catch(err){
  area.textContent='Save failed · '+err.message
  const retry=document.createElement('button')
  retry.textContent='Download a copy';retry.onclick=()=>downloadBlob(name,blob)
  area.append(retry)
 }finally{writing=false;updatePanel()}
}
async function browse(event){
 if(exporting||writing||capturing)return
 const report=document.querySelector('#pathNote')
 if(local&&!offline){
  if(local.desktop===false&&typeof window.pickServerFolder==='function'){
   return new Promise(resolve=>{
    window.pickServerFolder(local,$('#startPath')?.value?.trim()||local.path,async path=>{
     try{
      $('#startPath').value=path;await applyDirectory()
      report.textContent='Ready · '+local.path
      if(typeof showSessionToast==='function')showSessionToast('Working directory · '+local.path)
     }catch(err){report.textContent=err.message}
     resolve()
    })
   })
  }
  try{
   const path=await postLocal('/pick/output','')
   if(!path)return
   $('#startPath').value=path;await applyDirectory()
   report.textContent='Ready · '+local.path
   return
  }catch(err){report.textContent=err.message;return}
 }
 if(!window.showDirectoryPicker){
  report.textContent='Folder selection requires desktop Chrome or Edge. Use browser downloads instead.'
  return
 }
 try{
  const dir=await window.showDirectoryPicker({mode:'readwrite',id:'tomospace-output',...(chosen?{startIn:chosen}:{})})
  if(await dir.requestPermission({mode:'readwrite'})!=='granted')throw Error('Write access was not granted.')
  chosen=dir;setDestination();if(modSource===volume)changedModel();$('#outputSettings').open=false
  report.textContent='Ready · '+dir.name+''
 }catch(err){if(err.name!=='AbortError')report.textContent='Folder unchanged · '+err.message}
}

const $=s=>document.querySelector(s), D=[1024,1024,512], axes='XYZ',full=[[0,0,0],D],copy=x=>structuredClone(x),clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
let volume=null,R=copy(full),P=[512,512,256],crop=false,draw=false,angle=.61,historyROI=[],drag=null,seed=86
let measuring=false, ruler=null
function measureMode(on){
 if(on){showTool('measurePanel');layout3[layoutMode()]=false}else $('#measurePanel').open=false
 listSelectionActive=false
 lastPanel=on?'measure':'roi'
 measuring=on
 if(!on)ruler=null
 render()
}
function moveBox(...args){return features.roi.moveBox(...args)}
function measurePoint(...args){return features.measurement.measurePoint(...args)}
function samePlane(...args){return features.measurement.samePlane(...args)}
let measures=[],measureUndo=[],listSignature=''
const measurePlane=m=>m.sliceFrame?"Slicer":m.space?"3D":m.v.a.slice(0,2).map(n=>axes[n]).join('')
const geometry=m=>({start:m.start.slice(),end:m.end.slice()})
function measureText(...args){return features.measurement.measureText(...args)}
let folders=['Common'],folder='Common',anchor=null

const inFolder=()=>measures.filter(m=>m.folder===folder)
const allScope=()=>$('#measureScope').value==='all'
function inScope(){return allScope()?measures:inFolder()}
function resetFolders(){
 folders=['Common'];folder='Common';anchor=null;$('#measureScope').value='folder'
}
function validFolder(name){
 return typeof name==='string'&&name.length<=240&&name.split('/').every(part=>part.length>0&&part.length<=60&&part===part.trim()&&part!=='.'&&part!=='..'&&!/[\\:*?"<>|\x00-\x1f]/.test(part))
}
function addPath(name,all=folders){
 let path=''
 for(const part of name.split('/')){
  path=path?path+'/'+part:part
  if(!all.includes(path))all.push(path)
 }
}
function folderOrder(all=folders){
 const tree=new Map()
 for(const path of all){
  const parent=path.slice(0,Math.max(path.lastIndexOf('/'),0))
  if(!tree.has(parent))tree.set(parent,[])
  tree.get(parent).push(path)
 }
 const order=[]
 function visit(path){for(const child of tree.get(path)||[]){order.push(child);visit(child)}}
 visit('')
 return order
}
function chooseFolder(path){
 if(drag)return
 folder=path;anchor=null;measuring=true;ruler=null;listSignature=''

 render()

}
let roiFolders=['Common'],roiFolder='Common',roiAnchor=null,transfer=null,lastPanel='roi'
const roiRows=()=>items.filter(m=>m.folder===roiFolder)
const roiScope=()=>$('#roiScope').value==='all'?items:roiRows()
const roiSelected=()=>roiScope().filter(m=>m.checked)
const below=(path,parent)=>path===parent||path.startsWith(parent+'/')
const paths=k=>k==='roi'?roiFolders:folders
const records=k=>k==='roi'?items:measures
const activePath=k=>k==='roi'?roiFolder:folder
function resetROIView(){
 if(crop)resetZoom()
 picked=false;enabled=false;crop=false;current=-1;cancelROI()
}
function choosePath(k,path,keepCrop=false){
 showTool(k+'Panel')
 lastPanel=k;listSelectionActive=true
 if(k==='measure'){chooseFolder(path);return}
 if(pending&&path!==roiFolder){$('#report').textContent='Save or cancel the ROI draft first.';return}
 roiAnchor=null;roiFolder=path
 if(!draw&&!pending&&!keepCrop)resetROIView()
 listItems();render()

}
function refreshLists(){
 listSignature='';listItems();render()
}
function ask(text,action,fn){
 $('#questionText').textContent=text
 $('#proceed').textContent=action
 $('#proceed').onclick=()=>{$('#question').close();fn()}
 $('#question').showModal()
 $('#decline').focus()
}
$('#decline').onclick=()=>$('#question').close()
let managerUndo=[],movePreview=null,editingName=null
function rememberManager(k,undo){
 managerUndo.push({k,stamp:++sequence,undo})
 if(managerUndo.length>100)managerUndo.shift()
}
function inlineName(target,id,value,save){
 const field=document.createElement('input')
 field.className='editName';field.id=id;field.maxLength=60;field.autocomplete='off'
 field.value=value;field.setAttribute('aria-label',id==='folderName'?'Folder name':'Instance name')
 target.replaceWith(field);editingName=field
 function finish(commit){
  if(editingName!==field)return
  editingName=null
  if(commit&&!save(field.value.trim())){
   if(document.activeElement===field){
    editingName=field;field.setAttribute('aria-invalid','true');field.select();return
   }
  }
  queueInstances()
 }
 field.oninput=()=>field.removeAttribute('aria-invalid')
 field.onclick=e=>e.stopPropagation()
 field.onkeydown=e=>{
  e.stopPropagation()
  if(e.isComposing)return
  if(e.key==='Enter'||e.key==='Escape'){e.preventDefault();finish(e.key==='Enter')}
 }
 field.onblur=()=>finish(true)
 field.focus({preventScroll:true});field.select();field.scrollIntoView({block:'nearest'})
}
function renamePath(k,path,next){
 const rename=p=>below(p,path)?next+p.slice(path.length):p
 for(const m of records(k))m.folder=rename(m.folder)
 collapsedPaths[k]=new Set([...collapsedPaths[k]].map(rename))
 if(k==='roi'){
  roiFolders=roiFolders.map(rename);roiFolder=rename(roiFolder)
  for(const {item} of removed)item.folder=rename(item.folder)
 }else{
  folders=folders.map(rename);folder=rename(folder)
  for(const {m} of measureUndo)m.folder=rename(m.folder)
  if(ruler?.waiting)ruler.folder=rename(ruler.folder)
 }
}
function setActiveFolder(k,path){
 lastPanel=k
 if(k==='roi'){roiFolder=path;roiAnchor=null}
 else{folder=path;anchor=null}
}

function editPath(k,target,parent,path=null){
 if(movePreview)finishMove(false)
 const prefix=parent?parent+'/':'',all=paths(k),previous=activePath(k)
 let i=1,initial=path?path.split('/').at(-1):'Folder 001'
 while(!path&&all.some(f=>f.toLowerCase()===(prefix+initial).toLowerCase()))initial='Folder '+String(++i).padStart(3,'0')
 inlineName(target,'folderName',initial,part=>{
  const next=prefix+part
  if(part.includes('/')||!validFolder(next)||all.some(f=>f!==path&&f.toLowerCase()===next.toLowerCase()))return false
  if(path){
   if(next===path)return true
   if(all.some(f=>below(f,path)&&!validFolder(next+f.slice(path.length))))return false
   renamePath(k,path,next)
   rememberManager(k,()=>renamePath(k,next,path))
  }else{
   addPath(next,all)
   rememberManager(k,()=>{
    if(paths(k).some(f=>f!==next&&below(f,next))||records(k).some(m=>m.folder===next))return
    const a=paths(k),index=a.indexOf(next)
    if(index>=0)a.splice(index,1)
    if(activePath(k)===next)setActiveFolder(k,previous)
   })
   choosePath(k,next)
  }
  refreshLists();return true
 })
}
function newFolder(k,parent=''){
 if(movePreview)finishMove(false)
 instanceSearch.value=''
 $('#'+k+'Group').open=true
 for(const f of collapsedPaths[k])if(below(parent,f))collapsedPaths[k].delete(f)
 const root=$('#'+k+'Folders')
 paintFolders(k,'')
 const row=document.createElement('div'),label=document.createElement('span')
 row.className='branch';row.style.marginLeft=(parent?Math.min(6,parent.split('/').length)*10:0)+'px'
 row.append(label)
 const order=folderOrder(paths(k))
 const following=parent&&order.slice(order.indexOf(parent)+1).find(f=>!below(f,parent))
 root.insertBefore(row,Array.from(root.children).find(b=>following&&b.dataset.path===following)||null)
 editPath(k,label,parent)
}
$('#folderCreate').onclick=()=>newFolder('measure')
$('#roiCreateFolder').onclick=()=>newFolder('roi')
function eraseFolder(k,path,direct=false){
 const all=paths(k),sub=all.filter(p=>below(p,path)).length-1
 const count=records(k).filter(m=>below(m.folder,path)).length
 function erase(){
  if(movePreview)finishMove(false)
  const previous=activePath(k),saved=records(k),history=k==='roi'?removed:measureUndo
  const chosen=Array.from(rowSelection[k])
  rememberManager(k,()=>{
   // Preserve any records imported since deletion.
   const original=new Set(saved),restored=saved.concat(records(k).filter(m=>!original.has(m)))
   const tree=all.slice()
   for(const m of restored)addPath(m.folder,tree)
   if(k==='roi'){
    const selectedItem=items[current]
    items=restored;roiFolders=tree;removed=history;current=items.indexOf(selectedItem)
   }else{
    measures=restored;folders=tree;measureUndo=history
   }
   setActiveFolder(k,previous)
   rowSelection[k]=new Set(chosen)
  })
  rowSelection[k].clear()
  const keep=all.filter(p=>!below(p,path))
  if(!keep.length)keep.push('Common')
  const parent=path.split('/').slice(0,-1).join('/')
  const fallback=keep.includes(parent)?parent:keep[0]
  if(k==='roi'){
   const old=items[current]
   items=items.filter(m=>!below(m.folder,path));roiFolders=keep;roiAnchor=null
   removed=removed.filter(a=>!below(a.item.folder,path))
   current=items.indexOf(old)
   if(below(roiFolder,path))roiFolder=fallback
   if(current<0&&!draw&&!pending)resetROIView()
  }else{
   measures=measures.filter(m=>!below(m.folder,path));folders=keep;anchor=null
   measureUndo=measureUndo.filter(a=>!below(a.m.folder,path))
   if(below(folder,path)){folder=fallback;ruler=null}
  }
  refreshLists()
 }
 if(!direct&&(count||sub))ask('Delete “'+path+'” and its '+sub+' subfolder(s) and '+count+' item(s)? Exported files are unaffected.','Delete',erase)
 else erase()
}
let lastLabel=null
function labelClick(k,e,m){
 if(e.ctrlKey||e.metaKey||e.shiftKey){lastLabel=null;return false}
 const now=performance.now()
 if(lastLabel?.m===m&&now-lastLabel.time<470){
  lastLabel=null
  const old=m.label
  e.currentTarget.draggable=false
  inlineName(e.currentTarget.firstElementChild,'itemName',old||'',value=>{
   if(value!==(old||'')){
    rememberManager(k,()=>{m.label=old})
    m.label=value;refreshLists()
   }
   return true
  })
  return true
 }
 lastLabel={m,time:now};return false
}
function selectMoved(k,group,path){
 setActiveFolder(k,path)
 rowSelection[k]=new Set(group);listSelectionActive=true
 revealInstance(k,group[0]);refreshLists()
}
function finishMove(commit){
 if(!movePreview)return
 const {k,group,origins,path,previous}=movePreview
 movePreview=null
 if(commit){
  for(const m of group)m.folder=path
  rememberManager(k,()=>{
   for(const [m,from] of origins)m.folder=from
   selectMoved(k,group,previous)
  })
 }
 selectMoved(k,group,commit?path:previous)
}
function moveActions(row){
 for(const [confirm,label,icon] of [[true,'Confirm move','M4 12l5 5L20 6'],[false,'Undo move','M9 4L3 10l6 6M4 10h10a6 6 0 010 12h-3']]){
  const b=document.createElement('button')
  b.className=confirm?'moveAccept':'moveRevert';b.setAttribute('aria-label',label)
  b.innerHTML='<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="'+icon+'"/></svg>'
  b.onclick=e=>{e.stopPropagation();finishMove(confirm)}
  row.append(b)
 }
}
function draggableItem(row,k,m){
 row.draggable=true
 row.ondragstart=e=>{
  if(e.target.matches('input')||drag||movePreview){e.preventDefault();return}
  const selection=records(k).filter(item=>rowSelection[k].has(item)),group=selection.includes(m)?selection:[m]
  transfer={k,group};e.dataTransfer.effectAllowed='move'
  e.dataTransfer.setData('text/plain',group.length+' items')
 }
 row.ondragend=()=>{transfer=null;document.querySelectorAll('.dropHere').forEach(el=>el.classList.remove('dropHere'))}
}
function bindFolderDrop(row,k,path){
 row.ondragover=e=>{
  if(transfer?.k!==k||transfer.group.every(m=>m.folder===path))return
  e.preventDefault();e.dataTransfer.dropEffect='move';row.classList.add('dropHere')
 }
 row.ondragleave=e=>{if(!row.contains(e.relatedTarget))row.classList.remove('dropHere')}
 row.ondrop=e=>{
  e.preventDefault();row.classList.remove('dropHere')
  if(transfer?.k!==k||transfer.group.every(m=>m.folder===path))return
  const {group}=transfer;transfer=null
  const origins=new Map(group.map(m=>[m,m.folder]))
  movePreview={k,group,origins,path,previous:activePath(k)}
  lastPanel=k;rowSelection[k]=new Set(group);listSelectionActive=true
  collapsedPaths[k].delete(path)
  revealInstance(k,group[0]);refreshLists()
 }
}

let listSelectionActive=false
const rowSelection={measure:new Set(),roi:new Set()}
const rowScope=k=>k==='roi'?roiScope():inScope()
const selectedRows=k=>rowScope(k).filter(m=>rowSelection[k].has(m))
function highlight(k,m,e){
 lastPanel=k;listSelectionActive=true
 const rows=k==='roi'?roiRows():inFolder(),chosen=rowSelection[k]
 const a=rows.indexOf(k==='roi'?roiAnchor:anchor),b=rows.indexOf(m)
 const ctrl=e.ctrlKey||e.metaKey
 if(!ctrl)chosen.clear()
 if(e.shiftKey&&a>=0){
  for(let i=Math.min(a,b);i<=Math.max(a,b);i++)chosen.add(rows[i])
 }else{
  if(ctrl&&chosen.has(m))chosen.delete(m)
  else chosen.add(m)
  if(k==='roi')roiAnchor=m
  else anchor=m
 }
 if(k==='roi'){
  if((ctrl||e.shiftKey)&&picked&&!pending&&!chosen.has(items[current])){
   resetROIView();render()
  }
  updateROISelection()
 }else updateChecks()
}
function setChecks(k,m,state){
 lastPanel=k;listSelectionActive=true
 const selection=selectedRows(k),group=selection.includes(m)?selection:[m]
 for(const item of group)item.checked=state
 if(k==='roi')updateROISelection()
 else updateChecks()
}
function markAll(k,state){
 lastPanel=k;listSelectionActive=true
 const set=rowSelection[k]
 set.clear()
 for(const m of rowScope(k)){m.checked=state;if(state)set.add(m)}
}
function updateROISelection(){
 queueInstances()
 const scope=roiScope(),n=scope.filter(m=>m.checked).length
 const count=selectedRows('roi').length
 $('#roiSelection').textContent=count+' sel · '+n+' ✓'
 $('#roiSelect').disabled=n===scope.length&&count===n;$('#roiClear').disabled=!n&&!count
 $('#save').disabled=!n||exporting||writing
 $('#batch').disabled=!volume||$('#open').disabled||exporting||writing||!n||pending
 $('#batch').title=n?'Export '+n+' checked ROIs':'Check ROI rows to export'

}
function selectROIs(state){
 markAll('roi',state)
 if(!state&&picked&&!pending&&!draw){resetROIView();render()}
 roiAnchor=null;updateROISelection()
}
$('#roiSelect').onclick=()=>selectROIs(true)
$('#roiClear').onclick=()=>selectROIs(false)
$('#roiScope').onchange=e=>{updateROISelection();e.target.blur()}
for(const k of ['roi','measure'])$('#'+k+'Panel').addEventListener('pointerdown',()=>lastPanel=k,true)
// Navigate uses the same three-column layout as Model. Each tool has its own folder hierarchy.
let lastBranch=null,instanceQueued=false,instanceSource=null,instanceScale=null,revealRecord=null
const instanceTree=$('#instanceTree'),instanceSearch=$('#instanceSearch')
const displayedInstance={roi:null,measure:null}
const kinds=['roi','measure'],collapsedPaths={roi:new Set(),measure:new Set()}
const activeInstance=k=>k==='measure'?ruler:picked&&!draw&&!pending?items[current]:null
const collapsedAll=()=>kinds.every(k=>paths(k).every(f=>collapsedPaths[k].has(f)))
function queueInstances(){
 if(instanceQueued)return
 instanceQueued=true
 queueMicrotask(paintInstances)
}
function revealInstance(k,m){
 if(!m)return
 $('#'+k+'Group').open=true
 for(const f of collapsedPaths[k])if(below(m.folder,f))collapsedPaths[k].delete(f)
 instanceSearch.value=''
 revealRecord=m
 queueInstances()
}
$('#instanceFold').onclick=()=>{
 const expand=collapsedAll()
 for(const k of kinds){
  collapsedPaths[k].clear()
  $('#'+k+'Group').open=true
  if(!expand)for(const f of paths(k))collapsedPaths[k].add(f)
 }
 queueInstances()
}
instanceSearch.oninput=()=>{
 for(const k of kinds)$('#'+k+'Group').open=true
 instanceTree.scrollTop=0;queueInstances()
}
instanceSearch.onkeydown=e=>e.stopPropagation()
function pickInstance(k,m,e){
 if(labelClick(k,e,m))return
 if(pending&&k==='roi'){$('#report').textContent='Save or cancel the ROI draft first.';return}
 if(activePath(k)!==m.folder)choosePath(k,m.folder,crop)
 highlight(k,m,e)
 if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey){
  if(k==='roi')activate(items.indexOf(m))
  else recallMeasure(m)
 }
}
function paintInstances(){
 instanceQueued=false
 if(editingName)return
 if(instanceSource!==volume){
  instanceSource=volume;instanceSearch.value=''
  for(const set of Object.values(collapsedPaths))set.clear()
  instanceTree.scrollTop=0
 }
 const query=instanceSearch.value.trim().toLowerCase(),top=instanceTree.scrollTop
 instanceScale=metric().join()
 for(const k of kinds)paintFolders(k,query)
 instanceTree.scrollTop=top
 if(revealRecord){
  instanceTree.querySelector('[data-reveal]')?.scrollIntoView({block:'nearest'})
  revealRecord=null
 }
 $('#instanceFold').disabled=!!query
 $('#instanceFold').textContent=collapsedAll()?'Expand all':'Collapse all'
}
function measureIcon(box){
 const icon=document.createElementNS('http://www.w3.org/2000/svg','svg')
 icon.setAttribute('class','measureType')
 icon.setAttribute('viewBox','0 0 18 18')
 icon.setAttribute('role','img')
 icon.setAttribute('aria-label',box?'Box diagonal':'Line length')
 icon.innerHTML=box
  ?'<rect x="2" y="3" width="14" height="12" rx="1" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M3 14L15 4" stroke="currentColor" stroke-width="1.4"/>'
  :'<path d="M3 14L15 4" stroke="currentColor" stroke-width="1.8"/><g fill="currentColor"><circle cx="3" cy="14" r="2.3"/><circle cx="15" cy="4" r="2.3"/></g>'
 return icon
}
function paintFolders(k,query){
 const all=paths(k),folds=collapsedPaths[k],grouped=new Map(all.map(f=>[f,[]]))
 const preview=movePreview?.k===k?movePreview:null
 const instanceCurrent=activeInstance(k)
 displayedInstance[k]=instanceCurrent
 const frag=document.createDocumentFragment(),visiblePaths=new Set()
 let shown=0

 records(k).forEach((m,i)=>{
  const destination=preview?.origins.has(m)?preview.path:m.folder
  const group=grouped.get(destination),id=k==='roi'?roiName(i):'Measure '+String(group.length+1).padStart(3,'0')
  const label=m.label||id,match=(destination+' '+id+' '+label).toLowerCase().includes(query)
  if(match)visiblePaths.add(destination)
  group.push({m,label,match,id})
 })
 const order=folderOrder(all)
 for(const f of order.slice().reverse()){
  if(f.toLowerCase().includes(query))visiblePaths.add(f)
  if(visiblePaths.has(f)&&f.includes('/'))visiblePaths.add(f.slice(0,f.lastIndexOf('/')))
 }
 const hidden=new Set()
 for(const path of order){
  const parent=path.slice(0,Math.max(0,path.lastIndexOf('/')))
  if(hidden.has(parent)){hidden.add(path);continue}
  if(!visiblePaths.has(path))continue
  const group=grouped.get(path),indent=Math.min(6,path.split('/').length-1)*10
  const row=document.createElement('div'),arrow=document.createElement('button'),name=document.createElement('span')
  const total=document.createElement('small'),del=document.createElement('button')
  const expanded=!!query||!folds.has(path)
  row.className='branch';row.dataset.path=path;row.style.marginLeft=indent+'px'
  row.setAttribute('aria-current',path===activePath(k));row.tabIndex=0
  arrow.textContent=expanded?'▾':'▸';arrow.setAttribute('aria-expanded',expanded)
  arrow.title=(expanded?'Collapse ':'Expand ')+path;arrow.disabled=!!query
  arrow.onclick=e=>{e.stopPropagation();if(expanded)folds.add(path);else folds.delete(path);queueInstances()}
  name.textContent=path.split('/').at(-1);name.title=path+' · Double-click to rename'
  total.textContent=group.filter(({m})=>m.checked).length+'/'+group.length
  total.title='Checked / total'
  del.textContent='×';del.className='removePath';del.title='Delete folder '+path
  del.onclick=e=>{e.stopPropagation();eraseFolder(k,path)}
  row.onclick=e=>{
   const now=performance.now()
   if(e.target===name&&lastBranch?.k===k&&lastBranch.path===path&&now-lastBranch.time<470){
    lastBranch=null;editPath(k,name,parent,path);return
   }
   lastBranch=e.target===name?{k,path,time:now}:null
   folds.delete(path);choosePath(k,path);queueInstances()
   if(activePath(k)===path)queueMicrotask(()=>{
    const branch=Array.from($('#'+k+'Folders').children).find(el=>el.dataset.path===path)
    branch?.focus({preventScroll:true})
   })
  }
  row.onkeydown=e=>{
   if(e.target!==row)return
   if(['Escape','Delete'].includes(e.key)&&!e.repeat&&!movePreview&&!editingName&&!drag&&!draw&&!pending){
    e.preventDefault();e.stopPropagation();lastBranch=null;row.blur();eraseFolder(k,path,e.key==='Delete');return
   }
   rowKey(e)
  }
  const add=document.createElement('button')
  add.textContent='+';add.setAttribute('aria-label','Add subfolder to '+path)
  add.onclick=e=>{e.stopPropagation();newFolder(k,path)}
  bindFolderDrop(row,k,path);row.append(arrow,name,total,add,del);frag.append(row)
  if(!expanded){hidden.add(path);continue}
  for(const {m,label,match,id} of group){
   if(!match)continue
   shown++
   const b=document.createElement('div'),title=document.createElement('span'),detail=document.createElement('span'),check=document.createElement('input')
   b.className='instance'+(rowSelection[k].has(m)?' chosen':'')
   b.dataset.active=String(m.folder===activePath(k))
   if(m===revealRecord)b.dataset.reveal=''
   b.tabIndex=0;b.style.marginLeft=(indent+17)+'px';b.setAttribute('aria-current',m===instanceCurrent)
   title.textContent=label
   detail.textContent=k==='roi'?sizeText([0,1,2],m.bounds)[0]:measureText(m).split('↗ ').pop()
   if(k==='measure')detail.prepend(measureIcon(m.box))
   b.title=id+' · '+label+' · '+(k==='roi'?sizeText([0,1,2],m.bounds).join(' · '):measureText(m))+' · Double-click to rename'
   check.type='checkbox';check.checked=!!m.checked;check.setAttribute('aria-label','Include '+label)
   check.onclick=e=>{e.stopPropagation();setChecks(k,m,check.checked)}
   b.onclick=e=>pickInstance(k,m,e)
   b.onkeydown=e=>{if(e.target===b)rowKey(e)}
   if(preview?.origins.has(m)){
    b.classList.add('chosen','moving');b.removeAttribute('title');b.onclick=null
    b.append(title);moveActions(b)
   }else{
    draggableItem(b,k,m);b.append(title,detail,check)
   }
   frag.append(b)
  }
 }
 if(!frag.childNodes.length)frag.append('No matches')
 $('#'+k+'Folders').replaceChildren(frag)
 $('#'+k+'Total').textContent=query?shown+' / '+records(k).length:records(k).length
}
function listItems(){
 items.forEach((item,i)=>item.name=roiName(i))
 $('#roiActive').textContent='/ '+roiFolder
 $('#count').textContent=items.length
 updateROISelection()
}

function updateChecks(){
 queueInstances()
 const rows=inFolder(),scope=allScope()?measures:rows
 const checked=scope.filter(m=>m.checked).length
 $('#measureCount').textContent=measures.length
 const count=selectedRows('measure').length
 $('#measureSelection').textContent=count+' sel · '+checked+' ✓'
 $('#measureExport').disabled=!checked||exporting||writing
 $('#selectMeasures').disabled=checked===scope.length&&count===checked
 $('#clearMeasures').disabled=!checked&&!count

}
function markScope(state){
 markAll('measure',state)
 anchor=null;updateChecks()
}
$('#selectMeasures').onclick=()=>markScope(true)
$('#clearMeasures').onclick=()=>markScope(false)
$('#measureScope').onchange=e=>{updateChecks();e.target.blur()}
function rowKey(e){
 if(e.key==='Enter'||e.key===' '){e.preventDefault();e.currentTarget.dispatchEvent(new MouseEvent('click',{ctrlKey:e.ctrlKey,metaKey:e.metaKey,shiftKey:e.shiftKey}))}
}
function displayMeasureItems(){
 $('#endpoints').hidden=!measuring||!ruler?.space||oblique.on
 $('#endB').disabled=!!ruler?.waiting
 const active=measures.indexOf(ruler)
 $('#measurePanel').hidden=!measuring&&!measures.length&&folders.length===1&&folders[0]==='Common'
 $('#measureNew').disabled=draw||pending
 const sig=JSON.stringify([active,folder,measures.length,...metric()])
 if(listSignature===sig){
  $('#measureExport').disabled=writing||exporting||!inScope().some(m=>m.checked)
  return
 }
 listSignature=sig
 $('#activePath').textContent='/ '+folder
 updateChecks()
}

function recallMeasure(...args){return features.measurement.recallMeasure(...args)}
function deleteRows(k){
 const group=new Set(selectedRows(k))
 if(!group.size)return false
 const list=records(k),stamp=++sequence
 rowSelection[k].clear()
 for(let i=list.length-1;i>=0;i--)if(group.has(list[i])){
  const [m]=list.splice(i,1)
  if(k==='roi')removed.push({item:m,index:i,stamp})
  else measureUndo.push({m,i,deleted:true,stamp})
 }
 if(k==='roi'){roiAnchor=null;resetROIView();measuring=false}
 else{anchor=null;ruler=null;measuring=true}
 refreshLists()
 return true
}
function deleteMeasure(...args){return features.measurement.deleteMeasure(...args)}
function undoMeasure(...args){return features.measurement.undoMeasure(...args)}
function measureHit(...args){return features.measurement.measureHit(...args)}
function changeMeasure(...args){return features.measurement.changeMeasure(...args)}
function commitMeasure(...args){return features.measurement.commitMeasure(...args)}
function beginMeasure(...args){return features.measurement.beginMeasure(...args)}
$('#measureNew').onclick=()=>{ruler=null;measureMode(true)}
$('#measureExport').onclick=()=>{
 const selected=inScope().filter(m=>m.checked)
 if(!selected.length)return
 const data={source:source(),shapeXYZ:D,voxelSizeAngstrom:metric(),units:'XYZ voxel grid edges, zero-based slice indices',
  scope:allScope()?'all':folder,folders:[...new Set(selected.map(m=>m.folder))],
  measurements:selected.map(m=>({label:m.label,folder:m.folder,plane:measurePlane(m),sliceFrame:m.sliceFrame,box:m.box,depth:m.depth,location:m.location,region:m.region,
   ...geometry(m),...measureFrame(m),mode:m.mode,thickness:m.thickness,readout:measureText(m)}))}
 const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'})
 const name=source()+(allScope()?'':'.'+folder.replaceAll('/','_').slice(0,80))+'.measures.json'
 if(chosen||local)return localCopy(name,blob,$('#measureStatus'),'Measure')
 downloadBlob(name,blob)
}
$('#measureImport').onclick=()=>$('#measureFile').click()
$('#measureFile').onchange=async e=>{
 const file=e.target.files[0];e.target.value='';if(!file)return
 try{
  const data=JSON.parse(await file.text())
  if(data.source!==source()||JSON.stringify(data.shapeXYZ)!==JSON.stringify(D)||!data.measurements?.length)throw Error()
  const added=data.measurements.map(m=>{
   const sliced=m.plane==='Slicer',space=sliced||m.plane==='3D',v=space?views[2]:views.find(v=>v.a&&measurePlane({v})===m.plane)
   const validPoint=p=>Array.isArray(p)&&p.length===(space?3:2)&&p.every((x,i)=>Number.isFinite(x)&&(space?sliced?x>=0&&x<=D[i]:x>=.5&&x<=D[i]-.5:x>=0&&x<=D[v.a[i]]))
   if(sliced&&!validSliceMeasurement(m))throw Error()
   if(!v||!validPoint(m.start)||!validPoint(m.end)||typeof m.box!=='boolean'||!Array.isArray(m.location)||m.location.length!==3||
     m.location.some((x,i)=>!Number.isInteger(x)||x<0||x>=D[i])||(space?m.box&&!sliced:m.location[v.a[2]]!==m.depth)||
     !['Mean','Min','Max'].includes(m.mode)||!Number.isInteger(m.thickness)||m.thickness<1||m.thickness>(sliced?1000:101))throw Error()
   const path=m.folder??'Common'
   if(!validFolder(path))throw Error()
   return {label:typeof m.label==="string"?m.label.slice(0,60):"",folder:path,checked:false,v,space,sliceFrame:sliced?m.sliceFrame:undefined,box:m.box,depth:m.depth,start:m.start,end:m.end,location:m.location,mode:m.mode,thickness:m.thickness,region:validBounds(m.region)?m.region:null,bounds:validBounds(m.bounds)?m.bounds:null,waiting:false}
  })
  for(const m of added)addPath(m.folder)
  measures=measures.concat(added);listSignature='';anchor=null;recallMeasure(added[0])
  $('#measureStatus').textContent='Imported '+added.length+' measurements'
 }catch{$('#measureStatus').textContent='Check the measurement file, source name and shape.'}
}


function paintMeasure(v){
 const {g,c}=v
 g.clearRect(0,0,c.width,c.height)
 slice(v,c.width,c.height)
 drawMeasure(v);barOnScreen(v)
}
function drawMeasure(...args){return features.overlays.drawMeasure(...args)}

const rand=()=> (seed=seed*16807%2147483647)/2147483647
const cells=[[485,462,240,180],[745,768,283,132],[173,214,195,124],...Array.from({length:440},()=>[rand()*1024,rand()*1024,rand()*512,6+rand()*18])]
const views=[[0,1,2],[0,2,1],null,[1,2,0]].map((a,i)=>{
let t=document.createElement('article');t.innerHTML='<div class="bar"><b>'+['XY','XZ','3D','YZ'][i]+'</b><span></span></div><canvas></canvas>'; $('section').append(t)
let btn=document.createElement('button')
btn.className='paneMaxBtn';btn.textContent='⛶';btn.title='Maximize / restore (double-click title bar)'
t.firstChild.append(btn)
if(!a){
 t.classList.add('sceneView')
 btn.insertAdjacentHTML('beforebegin','<select id="renderStyle" aria-label="3D style"><option value="volume">Volume</option><option value="planes">Orthoslices</option></select><label title="Invert 3D grayscale only"><input type="checkbox" id="invert3D">Invert</label>')
 $('#invert3D').onchange=e=>{e.target.blur();render()}
}
if(i===0){
 const guides=document.createElement('button')
 guides.id='toggleGuides';guides.type='button';guides.textContent='T'
 guides.title='Toggle navigation guides (Ctrl+T) · Hold H to peek at the raw slice'
 guides.setAttribute('aria-label','Navigation guides')
 guides.setAttribute('aria-pressed','true')
 guides.setAttribute('aria-keyshortcuts','Control+T')
 t.firstChild.append(guides)
 const slider=document.createElement('input')
 slider.id='xyZ';slider.type='range';slider.step=1;slider.setAttribute('aria-label','XY Z slice')
 t.firstChild.insertBefore(slider,t.firstChild.querySelector('span'))
}
btn.onclick=()=>toggle(t);t.firstChild.ondblclick=e=>{if(!e.target.closest('button,label,select,input'))toggle(t)}
let c=t.querySelector('canvas'),v={a,c,g:c.getContext('2d'),s:t.querySelector('span')}
c.onpointerdown=e=>{start(e,v)};c.ondblclick=e=>{if(polygonDraft?.view===v){e.preventDefault();acceptPolygon()}};c.onpointermove=e=>move(e,v);c.onpointerup=c.onpointercancel=c.onlostpointercapture=e=>finish(e,v)
t.addEventListener('pointerdown',e=>{if(!e.target.closest('#zoomTools'))selectView(i)},true)
c.onauxclick=e=>{if(e.button===1&&measuring)e.preventDefault()}
 if(!a)c.onpointerleave=()=>{if(!drag&&v.hoverAxis!==undefined){v.hoverAxis=undefined;render()}}
c.onmousedown=e=>{if(e.button===1&&measuring)e.preventDefault()}
c.onwheel=e=>{e.preventDefault();if(drag)return;selectView(i)
 if(!a&&e.ctrlKey&&v.faces?.length){
  const f=planeHit(v,e.offsetX,e.offsetY)
  if(f){v.hoverAxis=f.axis;setSlice(f.axis,P[f.axis]+Math.sign(e.deltaY)*(e.shiftKey?10:1))}
  return
 }
 if(painting&&!ball&&a&&e.shiftKey){
  $('#paintRadius').value=clamp(paintSize('paintRadius',512)-Math.sign(e.deltaY),1,512)
  syncPaint();brushCursor(v,e);return
 }
 if(!a){
  const before=currentScale(v),after=clamp(before*Math.exp(-clamp(e.deltaY,-180,180)*.0016),.001,512)
  v.pan=[e.offsetX-c.width/2,e.offsetY-c.height/2].map((d,j)=>d-(d-v.pan[j])*after/before)
  v.zoom=after;queueRender(1<<i);return
 }
 const k=a[2];setSlice(k,P[k]+(k===2?-1:1)*Math.sign(e.deltaY)*(e.shiftKey?10:1))}
return v})
function slice(v,w,h){
detailView(v,w,h)
let {g,a:[i,j,k]}=v,[l,u]=viewBox(),dx=u[i]-l[i],dy=u[j]-l[j],fit=v.fit=Math.min(w/dx,h/dy),s=v.zoom??fit,x=n=>v.pan[0]+(w-dx*s)/2+(n-l[i])*s,y=n=>v.pan[1]+(h+dy*s)/2-(n-l[j])*s
if(modOn&&(modPinned||v.followParticle&&obj?.shown&&!obj.type&&obj.items[instance])){
 const t=pinTarget()
 v.pan=[((l[i]+u[i])/2-t[i]-.5)*s,(t[j]+.5-(l[j]+u[j])/2)*s]
}
v.transform={x,y,s,l,u};v.readout=null
v.pos=(a,b)=>[draw?Math.round((a-x(0))/s):Math.floor((a-x(0))/s),draw?Math.round((y(0)-b)/s):Math.floor((y(0)-b)/s)]
v.s.textContent=axes[k]+'  '+P[k]+' / '+(D[k]-1)
g.save();g.beginPath();g.rect(x(l[i]),y(u[j]),dx*s,dy*s);g.clip()
paintPlane(g,v,x(l[i]),y(u[j]),s)
if(currentTomo?.studio98)globalThis.Studio98?.overlay(currentTomo,g,viewPlanes.findIndex(p=>p[0]===i&&p[1]===j),P[k],[x(0),y(D[j]),D[i]*s,D[j]*s])
const hud=SliceHUD.begin(v)
if(!guidesHidden()){
 hud.save();hud.beginPath();hud.rect(x(l[i]),y(u[j]),dx*s,dy*s);hud.clip()
 SliceHUD.cross(hud,x(P[i]+.5),y(P[j]+.5),w,h,i,j)
 hud.restore()
}
v.rect=null
if(guidesHidden()||crop||!visible()){g.restore();return}
let rect=[x(R[0][i]),y(R[1][j]),(R[1][i]-R[0][i])*s,(R[1][j]-R[0][j])*s]
const inSlab=P[k]>=R[0][k]&&P[k]<R[1][k]
if(!inSlab){
 g.save();g.setLineDash([4,4]);g.strokeStyle=picked?'#ffb36088':'#b8c6d266';g.lineWidth=1;g.strokeRect(...rect);g.restore();g.restore()
 v.rect=rect;v.scale=s;return
}
g.strokeStyle=picked?'#ffb360':'#b8c6d2';g.lineWidth=picked?2:1;g.strokeRect(...rect);g.fillStyle='#ffaf5618';g.fillRect(...rect);g.restore()
v.rect=rect;v.scale=s
g.font='11px Consolas, monospace'
let [nm,vox]=sizeText([i,j]),label=nm+'  ·  '+vox
if(g.measureText(label).width>w-20)label=nm
const tw=g.measureText(label).width+12,tx=clamp(rect[0],2,w-tw-2),ty=rect[1]>=24?rect[1]-23:rect[1]+5
g.fillStyle='#10151ce8';g.fillRect(tx,ty,tw,17);g.fillStyle='#ffcc8b';g.fillText(label,tx+6,ty+12)
 g.fillStyle='#ffbe79'
 for(let a of [0,1])for(let b of [0,1])g.fillRect(rect[0]+a*rect[2]-3,rect[1]+b*rect[3]-3,6,6)
}
// Orthographic camera. Points use XYZ grid edges, with slices through voxel centers.
let elevation=.51,planeRenderer
const planeColors=['#7ae6d0','#ffc477','#a7b9ff']
const planeNames=['XY','XZ','YZ']

function makePlaneRenderer(){
return Runtime.planes(document.createElement('canvas'),shaders,state=>{planeRenderer=state;render()},()=>D)
}
// Split at the other two planes so Canvas can paint far halves before near halves.
function paintPlaneFallback(...args){return features.planes.paintPlaneFallback(...args)}
function planeHit(...args){return features.planes.planeHit(...args)}
function pickPlane(...args){return features.planes.pickPlane(...args)}
function hoverPlane(v,e){
 const found=planeHit(v,e.offsetX,e.offsetY)
 const key=found?.axis
 if(v.hoverAxis!==key){
  v.hoverAxis=key
  v.c.style.cursor=found?'move':'grab'
  const {g,c}=v;g.clearRect(0,0,c.width,c.height)
  g.save();scene(v,c.width,c.height);drawMeasure(v);g.restore()
 }
}
function slidePlane(...args){return features.planes.slidePlane(...args)}

// The density band is independent of contrast, projection depth and image filters.
const bandHist=$('#densityHist')
let band=[0,1],bandDomain,bandGrip,maskData,serverMask=null,maskRequest=0,rayRenderer,textureRevision=0
function initialBand(){
 const a=volume.sampleMin??0,b=volume.sampleMax??1
 return [a,Math.max(a,Math.min(b,volume.center-volume.width*.3))]
}
function setBand(a,b){
 if(!Number.isFinite(a)||!Number.isFinite(b)||a>b)return false
 band=[a,b]
 $('#densityLow').value=a;$('#densityHigh').value=b
 return true
}
function usingMask(){return !!(maskData||serverMask)&&$('#applyMask').checked}
function resetMask(){
 maskRequest++;maskData=null;serverMask=null;textureRevision++
 $('#applyMask').checked=false
 $('#applyMask').disabled=$('#clearMask').disabled=true
 if($('#maskOverlay2D')){$('#maskOverlay2D').checked=false;$('#maskOverlay2D').disabled=true}
 if($('#maskAlphaRow'))$('#maskAlphaRow').hidden=true
 if($('#maskAlpha'))$('#maskAlpha').hidden=true
 $('#maskInfo').textContent=''
 $('#maskError').textContent=''
}
function resetDensity(){
 resetPaint()
 resetMask();setBand(...initialBand())
 $('#previewBand').checked=false
 for(const v of views)v.densitySlice=null
}
function densityActive(){return !!volume&&$('#renderStyle').value==='volume'}
function densityControls(){
 const active=densityActive()
 $('#renderStyle').disabled=!volume
 if(!volume)$('#renderStyle').value='planes'
 if($('#sceneModeBtn')){
  $('#sceneModeBtn').disabled=!volume
  $('#sceneModeBtn').classList.toggle('on',active)
  $('#sceneModeBtn').textContent=active?'3D Volume · ON':'Enable 3D Volume'
 }
 $('#densityTools').hidden=!active
 $('#planeToggles').hidden=active
 if($('#sceneHint'))$('#sceneHint').textContent=(!volume?'Open an MRC for Volume. ':'')+(active?'Drag to orbit. Alt + drag inside an ROI to orbit. ':'Click to locate. Drag a plane or Ctrl + wheel to step. Alt + drag to orbit. ')+'Middle drag to pan, wheel to zoom.'
}
function rawSection(v){
 const [i,j,k]=v.a
 if(volume?.streaming){
  if(!v.raw)imageFor(v,i,j,k)
  if(v.raw){
   if(v.densitySlice?.at!==P[k]||v.densitySlice?.raw!==v.raw){
    v.densitySlice={a:v.a,at:P[k],raw:v.raw}
   }
   return v.densitySlice
  }
  return {a:v.a,at:P[k],raw:new Float32Array(D[i]*D[j]).fill(volume.center||0)}
 }
 if(v.densitySlice?.at!==P[k]){
  const raw=v.planeKey?.startsWith(P[k]+','+(P[k]+1)+',')&&v.raw?v.raw:projectPlane(i,j,k,P[k],P[k]+1,'Mean')
  v.densitySlice={a:v.a,at:P[k],raw}
 }
 return v.densitySlice
}
function drawBand(...args){return features.overlays.drawBand(...args)}
function moveBand(e){
 if(!bandGrip)return
 const r=bandHist.getBoundingClientRect(),[a,b]=bandDomain
 const f=clamp(((e.clientX-r.left)*448/r.width-12)/424,0,1)
 const value=f===0?a:f===1?b:+(a+f*(b-a)).toPrecision(8)
 if(bandGrip==='choose')bandGrip=value<(band[0]+band[1])/2?'low':'high'
 if(bandGrip==='low')setBand(Math.min(value,band[1]),band[1])
 else setBand(band[0],Math.max(value,band[0]))
 render()
}
bandHist.onpointerdown=e=>{bandGrip='choose';bandHist.setPointerCapture(e.pointerId);moveBand(e)}
bandHist.onpointermove=moveBand
$('#densityTools').onkeydown=e=>{
 if(e.target.type!=='number')return
 e.stopPropagation()
 if(e.key==='Enter'&&e.target.type==='number')e.target.blur()
}
bandHist.onlostpointercapture=()=>{bandGrip=null;if(densityActive()&&!oblique.on)drawBand(imageView)}
for(const id of ['densityLow','densityHigh'])$('#'+id).onchange=()=>{
 const a=$('#densityLow').valueAsNumber,b=$('#densityHigh').valueAsNumber
 if(Number.isFinite(a)&&Number.isFinite(b))setBand(Math.min(a,b),Math.max(a,b))
 else setBand(...band)
 render()
}
$('#copyWindow').onclick=()=>{setBand(black,white);render()}
$('#resetBand').onclick=()=>{setBand(...initialBand());render()}
$('#renderStyle').onchange=e=>{e.target.blur();render()}
$('#previewBand').onchange=$('#rayOpacity').oninput=$('#rayPolarity').onchange=render
$('#scenePanel').ontoggle=()=>{
 if($('#scenePanel').open&&volume&&!densityActive()){$('#renderStyle').value='volume';render()}
 if(!oblique.on)refreshImagePanel()
}
if($('#sceneModeBtn'))$('#sceneModeBtn').onclick=()=>{
 if(!volume)return
 $('#renderStyle').value=densityActive()?'planes':'volume'
 render()
}
$('#applyMask').onchange=()=>{textureRevision++;render()}
$('#clearMask').onclick=()=>{resetMask();render()}
async function loadMaskFile(file,displayName,overlay=false){
 const source=volume,id=++maskRequest
 if(!file)return
 $('#maskError').textContent=''
 try{
  const result=await readMRC(file,f=>{
   if(id===maskRequest)$('#maskError').textContent='Reading '+Math.floor(f*100)+'%'
   else throw Error('Canceled')
  },false,source)
  if(id!==maskRequest||volume!==source)return
  // Supply local bitsets to the same overlay consumer as the streaming API.
  activateServerMask({index:null},displayName||file.name,overlay)
  serverMask.bitset=maskData=result
  $('#applyMask').disabled=false
  $('#applyMask').checked=!overlay
  $('#maskOverlay2D').checked=overlay;$('#maskOverlay2D').onchange()
  $('#maskInfo').textContent=(displayName||file.name)+' · '+result.inside.toLocaleString('en-GB')+' vox'+(result.uncalibrated?' · spacing unknown, indexed by XYZ':'')
  $('#maskError').textContent=''
  render()
 }catch(err){if(id===maskRequest)$('#maskError').textContent=err.message}
}
function activateServerMask(entry,displayName,overlay=false){
 serverMask={index:entry.index,stamp:entry.stamp||'',name:displayName||entry.name,label:entry.label||'',_cache:new Map(),_inflight:[null,null,null],_pending:[null,null,null]}
 maskData=null;textureRevision++
 $('#applyMask').disabled=$('#clearMask').disabled=false
 $('#applyMask').checked=!overlay
 $('#applyMask').disabled=!!currentTomo?.variant||!volume.streaming
 if($('#applyMask').disabled)$('#applyMask').checked=false
 if($('#maskOverlay2D')){$('#maskOverlay2D').disabled=false;$('#maskOverlay2D').checked=true}
 if($('#maskAlphaRow'))$('#maskAlphaRow').hidden=false
 if($('#maskAlpha'))$('#maskAlpha').hidden=false
 $('#maskInfo').textContent=(displayName||entry.name)+' · Server native'
 $('#maskError').textContent=''
 if(navServerRay){navServerRay.lastPose=null;navServerRay.lastId=null}
 render()
}
async function loadLinkedMask(aux){
 const id=++maskRequest,source=volume
 $('#maskError').textContent='Connecting mask: '+(aux.name||'mask')+'…'
 try{
  if(aux.relative)throw Error('Calibrate the mask in Segment first.')
  const resolved=await openAuxiliary(aux)
  if(id!==maskRequest||volume!==source)return
  if(local?.key&&resolved?.index!=null){
   activateServerMask(resolved,aux.name||resolved.name,true)
   return
  }
  const file=await entryFile(resolved,null,f=>{
   if(id===maskRequest)$('#maskError').textContent='Downloading mask '+Math.floor(f*100)+'%'
  })
  if(id!==maskRequest||volume!==source)return
  await loadMaskFile(file,aux.name||resolved.name,true)
 }catch(err){if(id===maskRequest)$('#maskError').textContent=err.message}
}
if($('#maskOverlay2D'))$('#maskOverlay2D').onchange=()=>{
 const on=$('#maskOverlay2D').checked
 if($('#maskAlphaRow'))$('#maskAlphaRow').hidden=!on
 if($('#maskAlpha'))$('#maskAlpha').hidden=!on
 render()
}
if($('#maskAlpha'))$('#maskAlpha').oninput=()=>{
 if($('#maskAlphaRead'))$('#maskAlphaRead').textContent=$('#maskAlpha').value+'%'
 render()
}
async function overlaySelectedMask(){
 const a=(sourceGrid(currentTomo)?.auxiliary||[]).filter(x=>x.kind==='Mask')[+$('#maskLayer').value]
 if(!a||a.relative){$('#overlayStatus').textContent='Select a calibrated mask first.';return}
 await loadLinkedMask(a)
 $('#overlayStatus').textContent=$('#maskError').textContent||'Overlay · '+a.name
}
$('#showLinkedMask').onclick=overlaySelectedMask
$('#overlayControls').oninput=()=>{
 $('#maskAlpha').value=$('#overlayOpacity').value
 $('#maskAlpha').oninput()
}
$('#maskTint').oninput=()=>render()
$('#maskAlpha').addEventListener('input',()=>$('#overlayOpacity').value=$('#maskAlpha').value)

$('#loadMask').onclick=()=>{
 const auxList=(typeof sourceGrid==='function'&&currentTomo?sourceGrid(currentTomo)?.auxiliary:null)||[]
 const linkedMasks=auxList.filter(a=>a&&(a.kind==='mask'||/mask/i.test(a.name||'')))
 if(!maskData&&!serverMask&&linkedMasks.length===1&&typeof openAuxiliary==='function'){
  loadLinkedMask(linkedMasks[0])
  return
 }
 if(local?.key&&typeof window.pickServerMask==='function'){
  window.pickServerMask(local,linkedMasks,async pick=>{
   if(pick?.linked){await loadLinkedMask(pick.linked);return}
   if(pick?.serverEntry){
    if(pick.serverEntry.index!=null){
     const h=await compareHeader(pick.serverEntry),original=await compareHeader(sourceGrid(currentTomo))
     if(h.shape.some((n,i)=>n!==original.shape[i])||h.spacing.some((n,i)=>Math.abs(n-original.spacing[i])>.001)||h.origin?.some((n,i)=>Math.abs(n-original.origin[i])>.0001))throw Error('Grid mismatch. Link and calibrate in Segment first.')
     activateServerMask(pick.serverEntry,pick.serverEntry.name)
     return
    }
    const id=++maskRequest,source=volume
    $('#maskError').textContent='Downloading '+pick.serverEntry.name+'…'
    try{
     const file=await entryFile(pick.serverEntry,null,f=>{
      if(id===maskRequest)$('#maskError').textContent='Downloading mask '+Math.floor(f*100)+'%'
     })
     if(id!==maskRequest||volume!==source)return
     await loadMaskFile(file,pick.serverEntry.name)
    }catch(err){if(id===maskRequest)$('#maskError').textContent=err.message}
   }
  })
  return
 }
 $('#maskFile').click()
}
$('#maskFile').onchange=async e=>{
 const file=e.target.files[0]
 e.target.value=''
 if(file)await loadMaskFile(file,file.name)
}
function maskAt(x,y,z){
 if(!maskData)return 1
 const s=maskData.stride,n=x*s[0]+y*s[1]+z*s[2]
 return maskData.bits[n>>>3]&(1<<(n&7))
}
function displayMaskMatrix(){
 const mat=currentTomo?.variant?.inverse||[[1,0,0,0],[0,1,0,0],[0,0,1,0]]
 return mat.slice(0,3).map(row=>row.slice(0,4))
}
async function overlayRequest(sm,params,signal){
 if(sm.bitset){
  const {bits,stride:s}=sm.bitset
  const at=n=>(bits[n>>>3]>>>(n&7))&1
  if(params.mode==='surface'){
   const [w,h,d]=D,points=[],step=Math.max(1,Math.ceil(Math.cbrt(w*h*d/3000000)))
   for(let z=0;z<d;z+=step){
    if(z%(step*12)===0)await new Promise(done=>setTimeout(done,0))
    if(sm!==serverMask)throw Error('Mask changed.')
    for(let y=0;y<h;y+=step)for(let x=0;x<w;x+=step){
     const n=x*s[0]+y*s[1]+z*s[2]
     if(at(n)&&(x===0||y===0||z===0||x+step>=w||y+step>=h||z+step>=d||
      !at(n-s[0]*step)||!at(n+s[0]*step)||!at(n-s[1]*step)||!at(n+s[1]*step)||!at(n-s[2]*step)||!at(n+s[2]*step))){
      points.push(x,y,z)
      if(points.length>750000)throw Error('Surface too dense. Use a smaller mask.')
     }
    }
   }
   return new Response(new Float32Array(points),{headers:{'X-Mask-Step':String(step)}})
  }
  const [i,j,k]=params.axes,w=D[i],h=D[j],data=new Uint8Array(w*h)
  for(let y=0,a=0;y<h;y++)for(let x=0;x<w;x++)data[a++]=at(params.pos*s[k]+x*s[i]+y*s[j])
  return new Response(data)
 }
 return new VolumeAPI(local.key,directoryKey).request('/stream/mask-overlay',
  {index:sm.index,stamp:sm.stamp,...params},signal)
}
function fetchServerMaskSlice(v){
 if(!serverMask||(!serverMask.bitset&&!local?.key))return null
 const [i,j,k]=v.a,pos=clamp(Math.round(P[k]),0,D[k]-1)
 const style=$('#maskStyle').value,tint=$('#maskTint').value
 const inverse=displayMaskMatrix()
 const key=JSON.stringify([v.a,pos,D,inverse,style,tint])
 const sm=serverMask,hit=sm._cache.get(key)
 if(hit)return hit
 if(sm._pending[k]===key)return null
 sm._inflight[k]?.abort()
 const ctrl=new AbortController()
 sm._inflight[k]=ctrl;sm._pending[k]=key
 const w=D[i],h=D[j]
 overlayRequest(sm,{axes:v.a.slice(0,3),pos,dims:D.slice(),inverse},ctrl.signal).then(r=>r.arrayBuffer()).then(buf=>{
  if(serverMask!==sm||ctrl.signal.aborted)return
  const raw=new Uint8Array(buf)
  if(raw.length!==w*h)throw Error('Unexpected mask dimensions')
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h
  const ctx=canvas.getContext('2d'),im=ctx.createImageData(w,h),px=new Uint32Array(im.data.buffer)
  const color=parseInt(tint.slice(1),16),rgb=(color>>16)|(color&65280)|((color&255)<<16)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const n=y*w+x
   if(!raw[n])continue
   const edge=!x||!y||x===w-1||y===h-1||!raw[n-1]||!raw[n+1]||!raw[n-w]||!raw[n+w]
   if(edge||style!=='outline')px[(h-1-y)*w+x]=rgb|((edge||style==='solid'?255:104)<<24)
  }
  ctx.putImageData(im,0,0)
  sm._cache.set(key,{canvas,raw,w,h,key})
  while(sm._cache.size>Math.max(1,Math.min(48,Math.floor(96*1024**2/(w*h*5)))))sm._cache.delete(sm._cache.keys().next().value)
  if(Math.round(P[k])===pos)render()
 }).catch(e=>{if(!ctrl.signal.aborted&&sm===serverMask)$('#overlayStatus').textContent=e.message})
 .finally(()=>{if(sm._pending[k]===key)sm._pending[k]=null})
 return null
}
function paintMaskSurface(g,proj,m,lo,hi,w,h){
 const sm=serverMask
 if(!sm||!$('#maskOverlay2D').checked||!$('#mask3D').checked||document.documentElement.classList.contains('peekHeld'))return
 if(!sm.surface){
  if(sm.loading)return
  sm.loading=true
  $('#overlayStatus').textContent='Building surface…'
  overlayRequest(sm,{mode:'surface'}).then(async res=>{
   const points=new Float32Array(await res.arrayBuffer())
   if(serverMask!==sm)return
   sm.step=Number(res.headers.get('X-Mask-Step'))||1
   const matrix=sm.bitset?null:currentTomo?.variant?.forward
   if(matrix)for(let i=0;i<points.length;i+=3)points.set(gridPoint(matrix,Array.from(points.subarray(i,i+3))),i)
   sm.surface=points
   $('#overlayStatus').textContent='Sampled surface · '+points.length/3+' points · stride '+sm.step+' vox'
   render()
  }).catch(e=>{if(sm===serverMask)$('#overlayStatus').textContent=e.message})
  return
 }
 const points=sm.surface
 const style=currentTomo?.studio98,clip=style?.clip
 const color=$('#maskTint').value,opacity=+$('#maskAlpha').value/100
 const key=JSON.stringify([w,h,lo,hi,clip,style?.near,style?.far,color,proj([0,0,0]),proj([1,0,0]),proj([0,1,0]),proj([0,0,1])])
 if(sm.surfaceKey!==key){
  const layer=sm.layer||document.createElement('canvas')
  layer.width=w;layer.height=h
  const ctx=layer.getContext('2d'),size=clamp(Math.ceil(m*sm.step*1.35),1,32)
  const buckets=Array.from({length:12},()=>[])
  for(let n=0;n<points.length;n+=3){
   const x=points[n],y=points[n+1],z=points[n+2]
   if(x<lo[0]||x>=hi[0]||y<lo[1]||y>=hi[1]||z<lo[2]||z>=hi[2])continue
   if(clip&&[x,y,z].some((n,i)=>(n+.5)*100/D[i]<clip[i]||(n+.5)*100/D[i]>clip[i+3]))continue
   const [a,b,d]=proj([x+.5,y+.5,z+.5])
   if(style&&(.5-d<style.near/100||.5-d>style.far/100))continue
   if(a>=-size&&a<w+size&&b>=-size&&b<h+size)buckets[clamp(Math.floor((d+.5)*12),0,11)].push(a,b)
  }
  buckets.forEach((bucket,j)=>{
   ctx.fillStyle='rgb('+[1,3,5].map(i=>Math.round(parseInt(color.slice(i,i+2),16)*(.35+j*.059))).join(',')+')'
   for(let i=0;i<bucket.length;i+=2)ctx.fillRect(Math.round(bucket[i]-size/2),Math.round(bucket[i+1]-size/2),size,size)
  })
  sm.layer=layer;sm.surfaceKey=key
 }
 g.save();g.globalAlpha=opacity;g.drawImage(sm.layer,0,0);g.restore()
}
function paintServerMask2D(g,v,l,u){
 if(!serverMask||!$('#maskOverlay2D')?.checked||(!serverMask.bitset&&!local?.key))return
 const [i,j]=v.a
 if(!$('#mask'+['YZ','XZ','XY'][v.a[2]]).checked)return
 const hit=fetchServerMaskSlice(v)
 if(hit?.canvas){
  const alpha=clamp((+$('#maskAlpha')?.value||35)/100,0.05,0.9)
  g.save();g.globalAlpha=alpha;g.imageSmoothingEnabled=false
  g.drawImage(hit.canvas,l[i],D[j]-u[j],u[i]-l[i],u[j]-l[j],0,0,u[i]-l[i],u[j]-l[j])
  g.restore()
 }
}
if($('#helpBtn'))$('#helpBtn').onclick=()=>{
 let dlg=$('#helpDialog')
 if(!dlg){
  dlg=document.createElement('dialog');dlg.id='helpDialog';dlg.className='deskDialog'
  const tbl=$('#helpPanel table')?.outerHTML||''
  dlg.innerHTML='<div class="deskTitle"><strong>Keyboard Shortcuts</strong><button type="button" id="helpDialogClose">Close</button></div>'+tbl
  dlg.querySelector('#helpDialogClose').onclick=()=>dlg.close()
  dlg.addEventListener('keydown',e=>e.stopPropagation())
  document.body.append(dlg)
 }
 if(!dlg.open)dlg.showModal()
}
function paintBand(g,v,l,u){
 const [i,j,k]=v.a,w=u[i]-l[i],h=u[j]-l[j],section=rawSection(v)
 const masked=usingMask(),smSlice=(masked&&!maskData&&serverMask)?fetchServerMaskSlice(v):null
 const dualColor=!!(serverMask&&$('#maskOverlay2D')?.checked)
 const key=[...band,...l,...u,textureRevision,masked?1:0,smSlice?smSlice.key:'none',dualColor?1:0].join()
 if(section.key!==key){
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h
  const ctx=canvas.getContext('2d'),im=ctx.createImageData(w,h),pixels=new Uint8Array(im.data.buffer)
  const p=P.slice(),smRaw=smSlice?.raw,smW=smSlice?.w||D[i],smH=smSlice?.h||D[j]
  const rC=dualColor?255:36,gC=dualColor?196:255,bC=dualColor?64:217,aC=dualColor?152:136
  for(let y=0,n=0;y<h;y++){
   p[j]=u[j]-1-y
   const smRow=smRaw?(smH-1-p[j])*smW:0
   for(let x=0;x<w;x++,n+=4){
    p[i]=l[i]+x
    const value=section.raw[(D[j]-1-p[j])*D[i]+p[i]]
    if(value>=band[0]&&value<=band[1]){
     let ok=true
     if(masked){
      if(maskData)ok=!!maskAt(...p)
      else if(smRaw)ok=!!smRaw[smRow+p[i]]
     }
     if(ok){pixels[n]=rC;pixels[n+1]=gC;pixels[n+2]=bC;pixels[n+3]=aC}
    }
   }
  }
  ctx.putImageData(im,0,0);section.canvas=canvas;section.key=key
 }
 g.save();g.imageSmoothingEnabled=false;g.drawImage(section.canvas,0,0);g.restore()
}

// Density textures hold raw values. Sample the active box afresh on crop changes.
// Selections are ordered, reversible strokes in parent voxel coordinates.
// Rasterize only the target grid (a slice, a sampled texture or an export chunk).
let layers=[],activeLayer=null,painting=false,paintRevision=0,paintUndo=[],polygonDraft=null
const paintColors=['#31edd0','#ffbb59','#b399ff','#ff708e','#7fc9ff']
function paintChange(undo){
 if(undo)touchProject()
 if(segAnchor&&activeLayer!==segAnchor.m||ball&&activeLayer!==ball.m)clearGap()
 if(undo)paintUndo.push({stamp:++sequence,undo})
 paintRevision++
 paintList()
 render()
}
// Manual segmentation reuses immutable, bounded stroke rasters in XYZ.
let segActive=false,segAnchor=null,segPreview=null,segPeek=false,segBusy=false
const segMsg=text=>{$('#segMsg').textContent=text}
// Circle guides are temporary. Only the approved connected component becomes a label.
let ball=null
function dropBall(){
 if(!ball)return
 ball.ticket++;ball=null;segBusy=false
 $('#circleTools').hidden=true
}
function ballTools(){
 $('#ballStart').hidden=!!ball
 $('#ballStart').disabled=draw||pending||segBusy||!!segPreview||exporting||(!activeLayer||!!activeLayer.strokes.length)&&layers.length>=512
 $('#circleTools').hidden=!ball
 $('#manualActions').hidden=!!ball
 if(!ball)return
 const b=ball,k=b.a?.[2]
 $('#ballStart').hidden=true
 $('#segCancel').hidden=false
 $('#segUndo').disabled=true
 $('#segLabel').disabled=true
 $('#segMrc').disabled=$('#segSave').disabled=$('#segLoad').disabled=$('#segNew').disabled=true
 $('#segPlane').textContent=b.a?axes[b.a[0]]+axes[b.a[1]]+' · '+axes[k]+' '+P[k]+' · '+b.rings.length+' contours':'Drag from center to edge'
 $('#ballRun').disabled=!b.rings.length||segBusy
 $('#ballCut').disabled=!['low','high'].includes($('#ballMode').value)
 const row=$('#ballRings')
 $('#removeGuide').disabled=!b.active
 $('#addGuide').classList.toggle('on',!b.active&&!b.browse)
 $('#inspectGuide').classList.toggle('on',!!b.browse)
 const signature=b.rings.map(r=>r.z+(r===b.active?'*':'')).join(',')
 if(row.dataset.sig===signature)return
 row.dataset.sig=signature;row.replaceChildren()
 for(const r of b.rings){
  const btn=document.createElement('button')
  btn.textContent=axes[k]+' '+r.z;btn.classList.toggle('on',r===b.active)
  btn.onclick=()=>{b.active=r;b.browse=false;P[k]=r.z;segMsg('Wheel or slider moves only this contour. Use Browse to inspect slices.');render()}
  row.append(btn)
 }
}
$('#ballStart').onclick=()=>{
 if(!activeLayer||activeLayer.strokes.length)addLayer()
 beginSeg()
 if(!segActive)return
 ball={m:activeLayer,box:copy(viewBox()),rings:[],ticket:0,priorMode:$('#paintMode').value}
 $('#ballSmooth').checked=$('#ballFill').checked=false;$('#ballMargin').value='10';$('#marginBox').hidden=true
 $('#ballMode').value='auto';$('#ballCut').value='';$('#ballInfo').textContent=''
 $('#segOutline').checked=false;$('#segOpacity').value=48
 $('#paintMode').value='Isolate'
 segMsg('Draw on any slices. Click a slice button to edit its depth.')
 render();$('#segmentPanel').scrollIntoView({block:'nearest'})
}
function guideMode(browse){
 ball.active=null;ball.browse=browse
 segMsg(browse?'Scroll freely. Select a point to edit.':'Draw on a new slice in the same view.')
 render()
}
$('#addGuide').onclick=()=>guideMode(false)
$('#inspectGuide').onclick=()=>guideMode(true)
$('#removeGuide').onclick=()=>{
 ball.rings=ball.rings.filter(r=>r!==ball.active);ball.active=null
 if(!ball.rings.length)ball.a=null
 invalidateBall()
}
function marginPercent(){return $('#ballMargin').value==='custom'?Math.max(0,+$('#marginValue').value||0):+$('#ballMargin').value}
function ringPath(g,r,x,y,s){
 g.beginPath()
 if(r.points){for(const p of r.points)g.lineTo(x(p[0]),y(p[1]));g.closePath()}
 else g.arc(x(r.x),y(r.y),s*r.r,0,2*Math.PI)
}
function handleOf(r){return r.points?r.points.reduce((a,b)=>b[0]>a[0]?b:a):[r.x+r.r,r.y]}
function drawRings(...args){return features.overlays.drawRings(...args)}

function startRing(e,v){
 if(segPeek||!ball)return
 if(ball.a&&ball.a!==v.a)return segMsg('Use '+axes[ball.a[0]]+axes[ball.a[1]]+' for all three circles.')
 const p=measurePoint(e,v,false)
 if(!p)return
 const z=P[v.a[2]]
 const old=ball.rings.find(r=>r.z===z)
 const r=old?structuredClone(old):{x:p[0],y:p[1],r:0,z,a:v.a}
 let mode='new'
 if(old){
  const {x,y,s}=v.transform,g=v.g
  ringPath(g,old,x,y,s)
  const h=handleOf(old)
  if(Math.hypot(p[0]-h[0],p[1]-h[1])*s<9||!old.points&&Math.abs(Math.hypot(old.x-p[0],old.y-p[1])-old.r)*s<5)mode='scale'
  else if(g.isPointInPath(e.offsetX,e.offsetY,'evenodd'))mode='move'
  else return segMsg('Drag inside to move or drag the square to resize. Delete point to redraw.')
  ball.active=old;ball.browse=false
 }else if(ball.browse||ball.active)return segMsg('Click + Contour to draw on a new slice.')
 else if($('#guideShape').value==='Freehand')r.points=[p]
 e.preventDefault();v.c.setPointerCapture(e.pointerId)
 drag={id:e.pointerId,circle:r,old,mode,p}
}
function moveRing(e,v,end=false){
 const {circle:r,old,p:anchor,mode}=drag,p=measurePoint(e,v,true)
 if(!ball){drag=null;return}
 if(old){
  const dx=mode==='move'?p[0]-anchor[0]:0,dy=mode==='move'?p[1]-anchor[1]:0
  const ratio=mode==='scale'?Math.max(.75/old.r,Math.hypot(p[0]-old.x,p[1]-old.y)/Math.max(.01,Math.hypot(anchor[0]-old.x,anchor[1]-old.y))):1
  r.x=old.x+dx;r.y=old.y+dy;r.r=old.r*ratio
  if(old.points)r.points=old.points.map(([x,y])=>[r.x+(x-old.x)*ratio,r.y+(y-old.y)*ratio])
 }else if(r.points){
  if(Math.hypot(...p.map((n,i)=>n-r.points.at(-1)[i]))*v.transform.s>1)r.points.push(p)
  if(r.points.length>6&&Math.hypot(p[0]-anchor[0],p[1]-anchor[1])*v.transform.s<4&&r.points.some(q=>Math.hypot(q[0]-anchor[0],q[1]-anchor[1])*v.transform.s>9))end=true
  if(end){
   const xs=r.points.map(t=>t[0]),ys=r.points.map(t=>t[1])
   r.x=(Math.min(...xs)+Math.max(...xs))/2;r.y=(Math.min(...ys)+Math.max(...ys))/2
   r.r=Math.max(...r.points.map(([x,y])=>Math.hypot(x-r.x,y-r.y)))
  }
 }else r.r=Math.hypot(p[0]-r.x,p[1]-r.y)
 if(!end){
  const {g,c}=v
  g.clearRect(0,0,c.width,c.height);g.save();slice(v,c.width,c.height);modelOverlay(v);barOnScreen(v);drawRings(v);g.restore()
  return
 }
 drag=null
 if(!['pointerup','pointermove'].includes(e.type)||r.r<.75||r.points&&r.points.length<3){render();return}
 ball.a=v.a
 ball.rings=ball.rings.filter(t=>t.z!==r.z).concat(r).sort((a,b)=>a.z-b.z)
 if(old)ball.active=r
 invalidateBall()
 if(ball.rings.length>=3)runBall()
 else segMsg('Add another contour or click Update preview.')
}
function ballSections(...args){return features.segmentation.ballSections(...args)}
function contourField(...args){return features.segmentation.contourField(...args)}
function ballLimits(...args){return features.segmentation.ballLimits(...args)}
function invalidateBall(){
 clearTimeout(ball?.timer)
 $('#marginBox').hidden=$('#ballMargin').value!=='custom'
 if(!ball)return
 ball.ticket++;segBusy=false
 if(segPreview){segPreview=null;paintRevision++}
 $('#ballInfo').textContent='';segMsg('Update preview to use the new settings.');render()
}
for(const id of ['ballMode','ballCut','ballMargin','marginValue','ballSmooth','ballFill'])$('#'+id).oninput=invalidateBall
$('#ballRun').onclick=runBall
function runBall(...args){return features.segmentation.runBall(...args)}


function clearGap(){
 dropBall()
 if(segPreview){paintRevision++;segPreview=null}
 segAnchor=null
}
function segTools(){
 if(ball&&String(viewBox())!==String(ball.box)){clearGap();segMsg('Region changed. Draw again.')}
 $('#segmentPanel').hidden=!volume||modOn||oblique.on
 if(!painting&&segActive){segActive=false;segPeek=false;clearGap();hideBrush()}
 if(!$('#segmentPanel').open)return
 const label=$('#segLabel')
 const key=JSON.stringify(layers.map(l=>[l.group,l.name]))
 if(label.dataset.key!==key){
  label.dataset.key=key;label.replaceChildren(...layers.map((l,i)=>new Option(l.group+' / '+l.name,i)))
 }
 label.selectedIndex=layers.indexOf(activeLayer)
 $('#segBegin').textContent=segActive?'Finish':'Edit label';$('#segBegin').title=segActive?'Finish editing (Esc)':'Edit label'
 $('#segBegin').classList.toggle('on',segActive)
 $('#segNew').disabled=layers.length>=512||draw||pending||segBusy||!!segPreview
 $('#segBegin').disabled=!activeLayer||draw||pending||segBusy||!!segPreview
 $('#segEdit').hidden=!segActive
 syncLabelTools()
 $('#segShape').value=$('#paintShape').value
 if(document.activeElement!==$('#segRadius'))$('#segRadius').value=$('#paintRadius').value
 $('#segRadius').disabled=$('#segShape').value!=='Brush'
 $('#segErase').classList.toggle('on',$('#eraseOn').classList.contains('on'))
 $('#segMrc').disabled=!activeLayer?.strokes.length||exporting||segBusy||!!segPreview
 $('#segSave').disabled=!layers.length||segBusy||!!segPreview
 $('#segLoad').disabled=segBusy||draw||pending||exporting||!!segPreview
 $('#segAccept').hidden=!segPreview
 $('#segCancel').hidden=!segAnchor&&!segPreview
 $('#segAnchor').disabled=!!segPreview||segBusy
 $('#segAnchor').textContent=segAnchor?'Preview gap':'Set first slice'
 $('#segPrevious').disabled=$('#segNext').disabled=!!segAnchor||segBusy||!!segPreview
 $('#segLabel').disabled=!!segPreview||segBusy
 const k=imageView.a[2]
 $('#segPlane').textContent=planeName(imageView)+' · '+axes[k]+' '+P[k]+' · '+$('#segExtent').value+(segAnchor?' · from '+axes[segAnchor.a[2]]+' '+segAnchor.z:'')
 $('#segName').disabled=!activeLayer
 if(document.activeElement!==$('#segName'))$('#segName').value=activeLayer?.name||''
 $('#segUndo').disabled=false;ballTools()
}
function beginSeg(){
 if(!volume||oblique.on||modOn||draw||pending||!activeLayer)return
 clearGap();polygonDraft=null;segActive=true
 $('#paintDepth').value=1;$('#paintIntersect').checked=false
 $('#paintShape').value=$('#segShape').value||'Brush'
 $('#eraseOn').classList.remove('on')
 $('#paintGate').checked=false;$('#paintTint').checked=true
 $('#paintMode').value='Highlight';$('#dimOutside').value=100
 $('#mode').value='Mean';$('#depth').value=1
 segMsg('Choose Plane, Slab or Ball. Hold Space to hide the overlay.')
 paintMode(true)
}
$('#segmentPanel').ontoggle=()=>{
 if($('#segmentPanel').open){segTools();$('#segmentPanel').scrollIntoView({block:'nearest'})}
 else if(segActive&&!drag){paintMode(false);segMsg('')}
}
$('#segNew').onclick=()=>{
 if(layers.length>=512)return
 addLayer();beginSeg()
 $('#segName').focus();$('#segName').select()
}
$('#segLabel').onchange=e=>{
 activeLayer=layers[+e.target.value];selectionPath=activeLayer.group;paintRevision++;paintList();beginSeg()
}
$('#segName').onchange=e=>{
 if(!activeLayer)return
 activeLayer.name=e.target.value.trim()||activeLayer.name;paintList();render()
}
$('#segName').onkeydown=e=>{e.stopPropagation();if(e.key==='Enter')e.target.blur()}
$('#segBegin').onclick=()=>segActive?paintMode(false):beginSeg()
$('#segErase').onclick=()=>{$('#eraseOn').classList.toggle('on');segTools()}
$('#segRadius').oninput=e=>{$('#paintRadius').value=e.target.value}
$('#segShape').onchange=e=>{$('#paintShape').value=e.target.value;polygonDraft=null;hideBrush();render()}
$('#segOpacity').oninput=()=>{if(segActive)render()}
$('#segOutline').onchange=()=>render()
$('#segUndo').onclick=()=>{if(segPreview)cancelGap();else annotationStep(false)}
$('#segMrc').onclick=()=>exportPaint(true)
function hideBrush(){for(const el of document.querySelectorAll('.segCursor'))el.hidden=true}
function brushCursor(v,e){
 if(ball||!segActive||segPreview||$('#paintShape').value!=='Brush')return
 if(!v.ring){
  v.ring=document.createElement('div');v.ring.className='segCursor';v.c.after(v.ring)
  v.c.addEventListener('pointerleave',()=>v.ring.hidden=true)
 }
 const r=paintSize('paintRadius',512)*v.transform.s
 v.ring.hidden=false
 Object.assign(v.ring.style,{left:e.offsetX+'px',top:(v.c.offsetTop+e.offsetY)+'px',width:2*r+'px',height:2*r+'px',borderColor:e.altKey||$('#eraseOn').classList.contains('on')?'#ff6486':activeLayer.color})
}
appState.tools.shortcut('segment',e=>{
 if(!segActive||e.target.closest('input:not([type=range]),textarea,select,[contenteditable=true]'))return
 if(e.key==='Escape'&&(segAnchor||ball||segPreview)&&!drag){e.stopImmediatePropagation();e.preventDefault();cancelGap();return}
 if(e.code==='Space'&&!drag){
  e.preventDefault();e.stopImmediatePropagation()
  if(!segPeek){segPeek=true;hideBrush();render()}
 }
},true)
function releasePeek(){if(segPeek){segPeek=false;render()}}
window.addEventListener('keyup',e=>{if(e.code==='Space')releasePeek()})
window.addEventListener('blur',releasePeek)

function segPlaneAt(...args){return features.segmentation.segPlaneAt(...args)}
function planeStroke(...args){return features.segmentation.planeStroke(...args)}
function copyAdjacent(...args){return features.segmentation.copyAdjacent(...args)}
$('#segPrevious').onclick=()=>copyAdjacent(-1)
$('#segNext').onclick=()=>copyAdjacent(1)

// Squared Euclidean distance transform via the lower envelope of parabolas.
// Keep the two in-plane spacings separate. The one-pixel rim is background.
function signedField(...args){return features.segmentation.signedField(...args)}
function cancelGap(){if(ball){$('#paintMode').value=ball.priorMode;painting=false}clearGap();segMsg('Preview cleared. Labels unchanged.');render()}
$('#segCancel').onclick=cancelGap
$('#segAnchor').onclick=async()=>{
 if(!segActive||segBusy||segPreview||drag||polygonDraft)return
 const a=imageView.a,[i,j,k]=a,z=P[k],box=copy(viewBox()),m=activeLayer
 const end=segPlaneAt(a,z,box)
 if(!end.some(Boolean))return segMsg('Draw this slice first.')
 if(!segAnchor){
  segAnchor={a,z,box,m};segTools();segMsg('Draw the other endpoint in this view, then Preview gap.');return
 }
 const anchor=segAnchor
 if(anchor.a!==a||anchor.m!==m||String(box)!==String(anchor.box))return segMsg('Use the same label, view and region or cancel.')
 const n=Math.abs(z-anchor.z),dir=Math.sign(z-anchor.z)
 if(n<2)return segMsg('Leave at least one empty slice between endpoints.')
 if(n>65||end.length>4194304||n*end.length>80000000)return segMsg('Use closer endpoints or a smaller crop.')
 const start=segPlaneAt(a,anchor.z,box)
 if(!start.some(Boolean))return segMsg('First slice is empty.')
 const version=paintRevision
 segBusy=true;segTools()
 try{
  const sizes=lengths(box),s=metric(),scaled=[i,j].every(t=>s[t]>0&&Number.isFinite(s[t]))
  const field=mask=>signedField(mask,sizes[i],sizes[j],scaled?s[i]:1,scaled?s[j]:1)
  const A=field(start),B=field(end),out=[],tmp=new Uint8Array(end.length)
  const note='Interpolate '+axes[k]+' '+anchor.z+' → '+z+' · '+(n-1)+' slices'
  for(let t=1;t<n;t++){
   if(t%4===1){segMsg('Checking '+t+' / '+(n-1));await new Promise(r=>setTimeout(r,0))}
   if(anchor!==segAnchor||version!==paintRevision||!segActive||String(box)!==String(viewBox()))return
   const index=anchor.z+dir*t
   if(segPlaneAt(a,index,box).some(Boolean))return segMsg(axes[k]+' '+index+' already marked. Use shorter gaps.')
   for(let p=0;p<tmp.length;p++)tmp[p]=A[p]*(n-t)+B[p]*t>0?1:0
   const stroke=planeStroke(tmp,a,index,box,note)
   if(!stroke)return segMsg('Empty intermediate contour. Add closer anchors.')
   out.push(stroke)
  }
  segPreview={m,out};paintRevision++;P[k]=anchor.z+dir*Math.floor(n/2)
  segMsg('Preview · '+out.length+' slices. Scroll to check. Apply or cancel.');render()
 }finally{segBusy=false;segTools()}
}
$('#segAccept').onclick=()=>{
 if(!segPreview||segPreview.m!==activeLayer)return
 const fromCircles=!!ball
 const {m,out}=segPreview
 m.strokes=m.strokes.concat(out);clearGap();paintChange(()=>m.strokes.splice(-out.length))
 if(fromCircles){
  $('#paintShape').value='Brush';$('#eraseOn').classList.remove('on');segTools()
 }
 segMsg('Applied '+out.length+' slices. Check both orthogonal views.')
}

function segEncode(bits){
 let str=''
 for(let i=0;i<bits.length;i+=16384)str+=String.fromCharCode(...bits.subarray(i,i+16384))
 return btoa(str)
}
function segIdentity(...args){return features.segmentation.segIdentity(...args)}
$('#segSave').onclick=async()=>{
 if(!volume||!layers.length||segBusy||segPreview)return
 try{
  const project={format:'TomoSpace-labels-1',groups:selectionGroups,image:segIdentity(),layer:currentImage.name,
   labels:layers.map(m=>({...m,strokes:m.strokes.map(s=>({...s,bits:segEncode(s.bits)}))}))}
  const blob=new Blob([JSON.stringify(project)],{type:'application/json'})
  if(blob.size>128*1024*1024)throw Error('Over 128 MiB. Export individual masks or split labels across layers.')
  let name=modelStem()+'.labels.json'
  if(chosen||serverActive())name=await saveLocal(name,blob,'Selection')
  else downloadBlob(name,blob)
  segMsg('Saved · '+name)
 }catch(e){segMsg(e.message)}
}
function unpackLabels(...args){return features.segmentation.unpackLabels(...args)}
$('#segLoad').onclick=()=>$('#segFile').click()
$('#segFile').onchange=async e=>{
 const f=e.target.files[0],src=volume;e.target.value=''
 if(!f)return
 try{
  if(f.size>128*1024*1024)throw Error('Label project exceeds 128 MiB.')
  const doc=JSON.parse(await f.text())
  if(src!==volume||drag||draw||pending||exporting||switching||modOn||oblique.on)return
  const added=unpackLabels(doc)
  clearGap()
  const state=copyDisplay(imageStack[0].state)
  state.groups=['Common'];for(const g of doc.groups||[])if(validFolder(g))addPath(g,state.groups);for(const m of added)addPath(m.group,state.groups);state.path=added[0].group;state.marks=added;state.selection=added[0];state.controls.paintGate=false;state.controls.dimOutside='100'
  const row={name:'Labels '+(++nextImage),state}
  branch7(row,imageStack[0]);imageStack.push(row);drawStack();useImage(row)
  record7('Load '+added.length+' labels',row,'',f.name)
  $('#layerGroup').open=true;beginSeg()
  segMsg('Loaded into '+row.name+' · '+added.length+' labels.')
 }catch(err){segMsg(err.message)}
}


let selectionGroups=['Common'],selectionPath='Common',selectionPick=new Set(),selectionAnchor=null,selectionPending=null
function setGroups(state){
 selectionGroups=state?.groups?.slice()||['Common'];selectionPath=state?.path||'Common'
 selectionPick.clear();selectionAnchor=null;selectionPending=null
}
function groupEdit(path,create){
 const el=[...$('#layerRows').querySelectorAll('summary')].find(e=>e.path===path)
 if(!el)return
 const name=el.querySelector('span'),field=document.createElement('input')
 field.value=name.textContent;field.maxLength=48;field.setAttribute('aria-label','Selection folder name')
 name.replaceWith(field);field.focus();field.select()
 let cancel=false
 field.onkeydown=e=>{e.stopPropagation();if(['Escape','Enter'].includes(e.key)){cancel=e.key==='Escape';field.blur()}}
 field.onblur=()=>{
  const next=path.slice(0,path.lastIndexOf('/')+1)+field.value.trim()
  if(cancel&&create){selectionGroups=selectionGroups.filter(g=>g!==path);selectionPath='Common'}
  else if(!cancel&&validFolder(next)&&!field.value.includes('/')&&!selectionGroups.includes(next)){
   const rename=g=>g===path||g.startsWith(path+'/')?next+g.slice(path.length):g
   selectionGroups=selectionGroups.map(rename);selectionPath=rename(selectionPath)
   for(const m of layers)m.group=rename(m.group)
  }
  paintChange()
 }
}
function newSelectionGroup(parent=''){
 if(selectionPending)return
 let n=1,path
 do{path=(parent?parent+'/':'')+'Folder '+n++}while(selectionGroups.includes(path))
 selectionGroups.push(path);selectionPath=path;paintList();groupEdit(path,true)
}
$('#selectionFolder').onclick=()=>newSelectionGroup()
function settleSelectionMove(ok){
 const move=selectionPending
 if(!move)return
 selectionPending=null
 if(!ok){selectionPath=move.path;for(const [m,g] of move.old)m.group=g}
 paintChange()
}
$('#selectionOK').onclick=()=>settleSelectionMove(true)
$('#selectionBack').onclick=()=>settleSelectionMove(false)
$('#layerGroup').tabIndex=-1
$('#layerGroup').addEventListener('keydown',e=>{
 if(e.target.matches('input:not([readonly]):not([type=checkbox])'))return
 if(selectionPending&&['Escape','Enter'].includes(e.key)){
  e.preventDefault();e.stopPropagation();settleSelectionMove(e.key==='Enter');return
 }
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'){
  e.preventDefault();e.stopPropagation()
  selectionPick=new Set(e.shiftKey?[]:layers);paintList();$('#layerGroup').focus({preventScroll:true})
 }
 if(e.key==='Delete'&&e.target.matches('summary')&&!selectionPending){e.preventDefault();e.stopPropagation();e.target.eraseGroup?.();return}
 if(e.key==='Escape'&&e.target.matches('summary')){
  e.preventDefault();e.stopPropagation();e.target.querySelector('[title="Delete folder"]')?.click()
 }
},true)
function resetPaint(){
 setGroups()

 clearGap();segActive=segPeek=false;hideBrush();segMsg('Single-slice labels · shared with Spatial Selection')
 layers=[];activeLayer=null;painting=false;polygonDraft=null;paintUndo=[];paintRevision++
 $('#paintMode').value='Highlight';$('#paintHist').checked=false;$('#eraseOn').classList.remove('on')
 $('#paintStatus').textContent=''
 paintList()
}
const selectionCollapsed=new Set()
function paintList(){
 for(const layer of layers)layer.uid??=Runtime.annotationId()
 const panel=$('#layerRows')
 panel.replaceChildren()
 $('#layerGroup').hidden=false
 if($('#selectionTotal'))$('#selectionTotal').textContent=layers.length
 $('#selectionMove').hidden=!selectionPending
 for(const layer of layers)addPath(layer.group,selectionGroups)
 if(!selectionGroups.includes(selectionPath))selectionPath='Common'
 $('#layerNames').replaceChildren(...selectionGroups.map(g=>new Option(g,g)))
 const frag=document.createDocumentFragment()
 const hidden=new Set()
 for(const path of folderOrder(selectionGroups)){
  const parent=path.slice(0,Math.max(0,path.lastIndexOf('/')))
  if(hidden.has(parent)){hidden.add(path);continue}
  const groupLayers=layers.filter(m=>m.group===path)
  const indent=Math.min(6,path.split('/').length-1)*10
  const expanded=!selectionCollapsed.has(path)
  const branch=document.createElement('div')
  branch.className='branch';branch.path=path;branch.dataset.path=path
  branch.style.marginLeft=indent+'px'
  branch.setAttribute('aria-current',path===selectionPath);branch.tabIndex=0
  const arrow=document.createElement('button')
  arrow.textContent=expanded?'▾':'▸';arrow.setAttribute('aria-expanded',expanded)
  arrow.title=(expanded?'Collapse ':'Expand ')+path
  arrow.onclick=e=>{e.stopPropagation();if(expanded)selectionCollapsed.add(path);else selectionCollapsed.delete(path);paintList()}
  const label=document.createElement('span')
  label.textContent=path.split('/').at(-1);label.title=path+(path!=='Common'?' · Double-click to rename':'')
  label.ondblclick=e=>{e.stopPropagation();if(path!=='Common'&&!selectionPending)groupEdit(path,false)}
  const total=document.createElement('small')
  total.textContent=groupLayers.filter(m=>selectionPick.has(m)).length+'/'+groupLayers.length
  total.title='Checked / total'
  function action(text,tip,fn,cls=''){
   const btn=document.createElement('button');btn.textContent=text;btn.title=tip;if(cls)btn.className=cls
   btn.onclick=e=>{e.preventDefault();e.stopPropagation();if(!selectionPending)fn()};return btn
  }
  const addBtn=action('+','New subfolder',()=>newSelectionGroup(path))
  const delBtn=action('×','Delete folder '+path,()=>branch.eraseGroup(false),'removePath')
  if(path==='Common')delBtn.disabled=true
  branch.eraseGroup=(direct=true)=>{
   if(path==='Common')return
   const contains=g=>g===path||g.startsWith(path+'/')
   const erase=()=>{
    selectionGroups=selectionGroups.filter(g=>!contains(g))
    layers=layers.filter(m=>!contains(m.group))
    selectionPick.clear();selectionPath='Common'
    if(!layers.includes(activeLayer)){activeLayer=layers[0]||null;painting=false;clearGap()}
    paintUndo=[];paintChange()
   }
   if(direct||!layers.some(m=>contains(m.group))){erase();return}
   branch.replaceChildren(arrow,label,action('✓','Confirm delete',erase,'moveAccept'),action('↶','Cancel',paintList,'moveRevert'))
  }
  branch.onclick=()=>{
   selectionPath=path;selectionCollapsed.delete(path)
   for(const b of panel.querySelectorAll('.branch'))b.setAttribute('aria-current',b===branch)
  }
  branch.ondragover=e=>{if(selectionPick.size)e.preventDefault()}
  branch.ondrop=e=>{
   e.preventDefault()
   if(selectionPending)return
   const old=layers.filter(m=>selectionPick.has(m)&&m.group!==path).map(m=>[m,m.group])
   if(!old.length)return
   selectionPending={old,path:selectionPath};selectionPath=path
   for(const [m] of old)m.group=path
   paintList()
  }
  branch.append(arrow,label,total,addBtn,delBtn)
  frag.append(branch)
  if(!expanded){hidden.add(path);continue}
  for(const layer of groupLayers){
   const row=document.createElement('div')
   row.className='instance layerRow'+(layer===activeLayer?' chosen':'')
   row.style.marginLeft=(indent+10)+'px'
   const input=document.createElement('input'),name=document.createElement('input'),remove=document.createElement('button')
   input.type='color';input.value=layer.color;input.title='Selection color'
   input.onchange=()=>{const old=layer.color;layer.color=input.value;paintChange(()=>layer.color=old)}
   name.value=layer.name;name.maxLength=48;name.readOnly=true;name.title='Click to select · double-click to rename'
   row.draggable=true
   row.ondragstart=e=>{if(!selectionPick.has(layer))selectionPick=new Set([layer]);e.dataTransfer.setData('text/plain',layer.name)}
   const tick=document.createElement('input');tick.type='checkbox';tick.checked=selectionPick.has(layer)
   row.classList.toggle('checked',tick.checked)
   function pick(e){
    if(e.shiftKey&&selectionAnchor&&layers.includes(selectionAnchor)){
     const order=folderOrder(selectionGroups).flatMap(g=>layers.filter(m=>m.group===g))
     const [a,b]=[order.indexOf(selectionAnchor),order.indexOf(layer)].sort((x,y)=>x-y)
     for(const m of order.slice(a,b+1))selectionPick.add(m)
    }else if(selectionPick.has(layer))selectionPick.delete(layer);else selectionPick.add(layer)
    selectionAnchor=layer;paintList();$('#layerGroup').focus({preventScroll:true})
   }
   tick.onclick=pick
   name.onclick=e=>{if(e.ctrlKey||e.metaKey||e.shiftKey){pick(e);return}
    selectionPath=layer.group;selectionAnchor=layer;clearGap();activeLayer=layer;listSelectionActive=false;paintRevision++
    $('#paintTint').checked=true
    if($('#paintMode').value==='Off')$('#paintMode').value='Highlight'
    for(const r of panel.querySelectorAll('.layerRow'))r.classList.toggle('chosen',r===row)
    render()}
   name.ondblclick=()=>{name.readOnly=false;name.select()}
   name.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape')name.value=layer.name
    if(['Enter','Escape'].includes(e.key))name.blur()}
   name.onblur=()=>{name.readOnly=true;name.value=layer.name=name.value.trim()||layer.name;trackImage()}
   remove.textContent='×';remove.className='removePath';remove.title='Delete selection'
   remove.onclick=e=>{
    e.stopPropagation()
    const prev=activeLayer,i=layers.indexOf(layer)
    layers.splice(i,1);if(activeLayer===layer)activeLayer=layers[0]||null
    if(!layers.length)painting=false
    paintChange(()=>{layers.splice(i,0,layer);activeLayer=prev})
   }
   if(selectionPending){input.disabled=name.disabled=tick.disabled=remove.disabled=true}
   row.append(tick,input,name,remove)
   frag.append(row)
  }
 }
 panel.append(frag)
}

function addLayer(){
 if(layers.length>=512)return
 const prev=activeLayer,layer={uid:Runtime.annotationId(),name:'Selection '+String(layers.reduce((n,l)=>Math.max(l.serial||0,n),0)+1).padStart(3,'0'),color:paintColors[layers.length%5],strokes:[]}
 layer.serial=Number(layer.name.split(' ')[1])
 layer.group=selectionPath
 layers.push(layer);activeLayer=layer
 $('#paintTint').checked=true
 $('#layerGroup').open=true
 paintChange(()=>{layers.splice(layers.indexOf(layer),1);activeLayer=prev;if(!layers.length)painting=false})
}
function paintMode(on){
 if(on&&(pending||draw||modOn||oblique.on||!volume))return
 painting=on
 if(on){
  measuring=false;ruler=null;listSelectionActive=false
  layout3[layoutMode()]=false
  $('#renderStyle').value='volume'
  if($('#paintMode').value==='Off')$('#paintMode').value='Highlight'
  if(!activeLayer)addLayer()

  
 }
 render()
}
function paintSize(id,max){
 return clamp(Math.round(+$('#'+id).value)||1,1,max)
}
function syncPaint(){
 if(measuring||modOn||draw||pending||oblique.on)painting=false
 segTools()
 $('#spatialPanel').hidden=!volume||modOn||oblique.on
 $('#paintOn').classList.toggle('on',painting)
 $('#paintOn').textContent=painting?'Done':'Paint';$('#paintOn').title=painting?'Finish painting (Esc)':'Paint'
 $('#paintOn').disabled=$('#addLayer').disabled=draw||pending
 $('#addLayer').disabled||=layers.length>=512
 $('#rightAdd').disabled=$('#addLayer').disabled
 if(document.activeElement!==$('#layerFolder'))$('#layerFolder').value=activeLayer?.group||''
 $('#paintExport').disabled=exporting||writing||!displaySelection()?.strokes.length
 $('#undoPaint').disabled=!paintUndo.length
 $('#paintFade').disabled=$('#paintMode').value!=='Highlight'
 $('#paintRadius').disabled=['Lasso','Polygon'].includes($('#paintShape').value)
 $('#paintDepth').disabled=$('#paintIntersect').checked
 if(!painting)polygonDraft=null
 const k=imageView.a[2],d=paintSize('paintDepth',D[k])
 $('#paintUnits').textContent=planeName(imageView)+' · '+axes[k]+($('#paintIntersect').checked?' · through crop':' depth '+d+' vox · '+distance(d,k)+' nm')
 $('#paintTip').textContent=$('#paintShape').value==='Polygon'?'Click vertices. Enter or double-click closes. Esc cancels.':'Drag to paint. Shift + wheel adjusts radius. Esc finishes.'
}
function revertPaint(){
 const action=paintUndo.pop()
 if(action){action.undo();paintChange()}
}
$('#paintOn').onclick=()=>paintMode(!painting)
$('#addLayer').onclick=()=>{addLayer();paintMode(true)}
$('#rightAdd').onclick=()=>$('#addLayer').click()
$('#layerFolder').onchange=e=>{
 if(!activeLayer)return
 const layer=activeLayer,old=layer.group
 layer.group=selectionPath=validFolder(e.target.value.trim())?e.target.value.trim():'Common'
 paintChange(()=>layer.group=old)
}
$('#layerFolder').onkeydown=e=>{
 e.stopPropagation()
 if(e.key==='Escape')e.target.value=activeLayer?.group||''
 if(e.key==='Enter'||e.key==='Escape')e.target.blur()
}
$('#undoPaint').onclick=revertPaint
$('#eraseOn').onclick=e=>{e.currentTarget.classList.toggle('on');if(!painting)paintMode(true)}
for(const id of ['paintTint','paintHist','paintGate','paintMode','paintShape','paintRadius','paintDepth'])$('#'+id).onchange=render
$('#paintFade').oninput=render
$('#dimOutside').oninput=render
$('#paintIntersect').onchange=()=>{polygonDraft=null;render()}
$('#paintShape').onchange=()=>{polygonDraft=null;render()}
function drawPolygon(...args){return features.overlays.drawPolygon(...args)}
function acceptPolygon(){
 const draft=polygonDraft
 if(!draft||draft.points.length<3)return
 polygonDraft=null;drag=draft
 finishPaint({type:'pointerup'},draft.view)
}
function startPaint(e,v){
 if(ball){startRing(e,v);return}
 if(segActive&&(segBusy||segPreview||segPeek))return
 hideBrush()
 if(segActive){$('#paintDepth').value=$('#segExtent').value==='Slab'?$('#segLayers').value:1;$('#paintIntersect').checked=false}
 const p=measurePoint(e,v,false)
 if(!p||!activeLayer)return
 
 e.preventDefault()
 const [i,j,k]=v.a,[l,u]=viewBox(),d=paintSize('paintDepth',D[k])
 const low=P[k]-Math.floor(d/2)
 drag={id:e.pointerId,paint:true,points:[p],a:v.a,kind:$('#paintShape').value,
  erase:e.altKey||$('#eraseOn').classList.contains('on'),radius:paintSize('paintRadius',512),
  low:Math.max(l[k],low),high:Math.min(u[k],low+d),center:P[k],depth:d,layer:activeLayer,
  intersect:$('#paintIntersect').checked,clip:copy([l,u])}
 if(drag.intersect){drag.low=l[k];drag.high=u[k]}
 if(drag.kind==='Polygon'){
  if(!polygonDraft||polygonDraft.view!==v||polygonDraft.center!==P[k]||polygonDraft.layer!==activeLayer||
    JSON.stringify(polygonDraft.clip)!==JSON.stringify([l,u])){
   polygonDraft=drag;polygonDraft.view=v
  }else polygonDraft.points.push(p)
  drag=null;v.c.focus();render()
  return
 }
 v.c.setPointerCapture(e.pointerId);previewStroke(e,v)
}
function strokePath(...args){return features.segmentation.strokePath(...args)}
function previewStroke(e,v){
 const p=measurePoint(e,v,true),s=drag
 if(Math.hypot(...p.map((n,i)=>n-s.points.at(-1)[i]))>.15){
  if(s.kind==='Sphere')s.radius=Math.max(1,Math.hypot(...p.map((n,i)=>n-s.points[0][i])))
  else s.points.push(p)
 }
 const {g,c,transform:{x,y,s:zoom}}=v
 g.clearRect(0,0,c.width,c.height);g.save();slice(v,c.width,c.height);modelOverlay(v);barOnScreen(v)
 g.translate(x(0),y(0));g.scale(zoom,-zoom)
 g.fillStyle=g.strokeStyle=s.erase?'#fd6584':s.layer.color;g.globalAlpha=.62
 strokePath(g,s);g.restore()
}
function finishPaint(e,v){
 const s=drag
 if(e.type==='pointerup'&&s.kind!=='Polygon')previewStroke(e,v)
 drag=null
 if(e.type!=='pointerup'||(s.kind==='Lasso'&&s.points.length<3)){render();return}
 if(segActive&&s.kind==='Brush'&&$('#segExtent').value==='Ball'){ballStroke(s);return}
 const [l,u]=s.clip,[i,j,k]=s.a,lo=l.slice(),hi=u.slice()
 lo[k]=s.low;hi[k]=s.high
 for(const [n,axis] of [i,j].entries()){
  let a=Infinity,b=-Infinity
  for(const p of s.points){a=Math.min(p[n],a);b=Math.max(p[n],b)}
  const r=['Lasso','Polygon'].includes(s.kind)?0:s.radius
  lo[axis]=Math.max(l[axis],Math.floor(a-r));hi[axis]=Math.min(u[axis],Math.ceil(b+r))
 }
 const canvas=document.createElement('canvas'),w=canvas.width=hi[i]-lo[i],h=canvas.height=hi[j]-lo[j]
 if(!w||!h){render();return}
 const g=canvas.getContext('2d');g.translate(-lo[i],-lo[j]);strokePath(g,s)
 const data=g.getImageData(0,0,w,h).data,bits=new Uint8Array(Math.ceil(w*h/8))
 for(let n=0;n<w*h;n++)if(data[n*4+3]>=128)bits[n>>3]|=1<<(n&7)
 const layer=s.layer
 layer.strokes.push({kind:s.kind,a:s.a,lo,hi,bits,w,erase:s.erase,center:s.center,depth:s.depth,intersect:s.intersect,clip:s.clip,
  sphere:s.kind==='Sphere'&&!s.intersect?s.points[0]:null,radius:s.radius})
 paintChange(()=>layer.strokes.pop())
}
function selectionGrid(...args){return features.segmentation.selectionGrid(...args)}
function selectionSlice(...args){return features.segmentation.selectionSlice(...args)}
function selectionHistogram(v,section){
 const cache=selectionSlice(v)
 if(cache.stats)return cache.stats
 const [i,j]=v.a,[l,u]=viewBox(),w=u[i]-l[i],h=u[j]-l[j]
 const raw=new Float32Array(section.raw.length).fill(NaN)
 for(let n=0;n<cache.labels.length;n++)if(cache.labels[n]){
  const index=(D[j]-1-l[j]-Math.floor(n/w))*D[i]+l[i]+n%w
  raw[index]=section.raw[index]
 }
 return cache.stats=sliceStats({a:v.a,raw})
}

async function exportPaint(segment=false){
 if(!volume||exporting||writing||segPreview||segBusy)return
 const status=segment?$('#segMsg'):$('#paintStatus'),src=volume,[w,h,d]=D,plane=w*h
 const version=paintRevision
 exporting=true;updatePanel()
 try{
  const info=cropInfo(src,full,'selection')
  const hdr=new DataView(new ArrayBuffer(1024)),bytes=new Uint8Array(hdr.buffer)
  const int=(k,x)=>hdr.setInt32(4*k,x,true),flt=(k,x)=>hdr.setFloat32(4*k,x,true)
  for(let i=0;i<3;i++){
   int(i,D[i]);int(7+i,D[i]);flt(10+i,D[i]*info.voxelSizeAngstrom[i]);flt(13+i,90)
   int(16+i,i+1);flt(49+i,info.originAngstrom[i])
  }
  int(22,1);int(27,20140);bytes.set([77,65,80,32,68,68],208)
  const step=Math.max(1,Math.floor(4194304/plane)),parts=[]
  let count=0
  for(let z=0;z<d;z+=step){
   status.textContent='Building mask · '+Math.floor(100*z/d)+'%'
   await new Promise(resolve=>setTimeout(resolve,0))
   if(version!==paintRevision||volume!==src)throw Error('Selection changed. Export again.')
   const end=Math.min(d,z+step)
   const chunk=selectionGrid([0,0,z],[w,h,end],[w,h,end-z])
   for(let n=0;n<chunk.length;n++)if(chunk[n]){chunk[n]=1;count++}
   parts.push(new Blob([chunk]))
  }
  const mean=count/(plane*d)
  flt(19,mean===1?1:0);flt(20,count?1:0);flt(21,mean);flt(54,Math.sqrt(mean*(1-mean)))
  const label=activeLayer.name.replace(/[<>:"/\\|?*]/g,'_').slice(0,48)
  const name=modelStem()+(segment?'_'+label+'_mask':'_selection')+'.mrc',blob=new Blob([hdr.buffer,...parts])
  if(chosen||serverActive())status.textContent='Saved · Selection/'+await saveLocal(name,blob,'Selection')
  else{downloadBlob(name,blob);status.textContent=name}
  if(segment)status.textContent+=' · '+count+' vox · '+Number((count*metric().reduce((a,b)=>a*b,1)/1000).toPrecision(6))+' nm³'
 }catch(e){status.textContent=e.message}
 finally{exporting=false;updatePanel();syncPaint()}
}
$('#paintExport').onclick=()=>exportPaint()

// All 3D endpoints are expressed in parent grid-edge coordinates (+.5 at voxel centers).
function depthPoint(v,e){
 const hit=v.sampleAt?v.sampleAt(e.offsetX,e.offsetY):pickPlane(v,e.offsetX,e.offsetY)
 const [lo,hi]=viewBox()
 if(!hit||hit.some((a,i)=>a<lo[i]||a>=hi[i]))return null
 return hit.map(a=>a+.5)
}
function measure3D(...args){return features.measurement.measure3D(...args)}
function projectMeasure(...args){return features.overlays.projectMeasure(...args)}

function focusEndpoint(p){
 if(!p)return
 P=p.map((x,i)=>clamp(Math.floor(x),0,D[i]-1));render()
}
$('#endA').onclick=()=>focusEndpoint(ruler?.start)
$('#endB').onclick=()=>focusEndpoint(ruler?.end)

function packDensity(...args){return features.planes.packDensity(...args)}
function makeRayRenderer(review=false){
return Runtime.volume(document.createElement('canvas'),shaders,state=>{
 if(review){reviewRay=state;if(gallery.open&&browsing>=0)queueView()}
 else{rayRenderer=state;render()}
},()=>({band,textureRevision,paintRevision,packDensity,selectionGrid,
 opacity:+$('#rayOpacity').value/100,polarity:+$('#rayPolarity').value,
 style:!review&&hasMarks()?['Off','Highlight','Isolate','Exclude'].indexOf($('#paintMode').value):0,
 fade:+$('#paintFade').value/100,gate:$('#paintGate').checked,negative:$('#invert3D').checked,
 color:displaySelection()?.color}))
}
function releaseRenderers(){
 for(const fn of [planeRenderer,rayRenderer,reviewRay])fn?.dispose()
 planeRenderer=rayRenderer=reviewRay=undefined
}
window.addEventListener('pagehide',e=>{if(!e.persisted){releaseRenderers();warmAbort?.abort()}})
function resetScene(){
 const v=views[2]
 v.pan=[0,0];v.zoom=null;angle=.61;elevation=.51
 render()
}
$('#sceneHome').onclick=resetScene
for(const button of document.querySelectorAll('#planeToggles button'))button.onclick=()=>{
 button.setAttribute('aria-pressed',button.getAttribute('aria-pressed')!=='true')
 render()
}
$('#sceneShow').onclick=()=>{if(primary!==2)promote(2);else promote(0)}
let navServerRay=null
function rayCurrent(s){return s.panel?s.panel.ray===s:navServerRay===s}
function navQueue(state){
 return projectionQueue(directoryKey,(req,meta,canvas,ms)=>{
  if(!rayCurrent(state)||volume?.entry!==state.entry)return
  if(Array.isArray(meta.range)&&meta.range.length===2&&Number.isFinite(meta.range[0])&&Number.isFinite(meta.range[1])&&meta.range[1]>meta.range[0]){
   const hadRange=Number.isFinite(volume.sampleMin)&&Number.isFinite(volume.sampleMax)&&(volume.sampleMax>volume.sampleMin)
   volume.sampleMin=meta.range[0];volume.sampleMax=meta.range[1]
   if(!hadRange){
    volume.center=(meta.range[0]+meta.range[1])/2;volume.width=meta.range[1]-meta.range[0]
    setBand(...initialBand())
   }
  }
  state.cuda=meta.renderer.startsWith('CUDA')
  if(!state.cuda)Motion3D.prepare(req.spec,directoryKey)
  state.lastId=req.id;state.lastValue=canvas
  state.lastGrid=meta.grid||D.slice()
  state.lastRenderer=meta.renderer+' · '+meta.w+'×'+meta.h+' · '+ms+' ms'+(req.spec.preview?' · preview':'')
  if(state.panel)state.panel.redraw();else render()
 },err=>{
  if(rayCurrent(state))$('#sceneEngine').textContent='3D error · '+err.message
 })
}
function paintNavServerRay(v,w,h,lo,hi,units,m,right,down,toward){
 if(!volume?.streaming||!volume.entry||!local?.key)return null
 const t=volume.entry
 let state=v.redraw?v.ray:navServerRay
 if(state?.entry!==t){
  state?.controller?.abort()
  clearTimeout(state?.hqTimer)
  state={entry:t,panel:v.redraw?v:null}
  state.queue=navQueue(state)
  state.controller=state.queue.controller
  if(v.redraw){state.panel=v;v.ray=state}else navServerRay=state
 }
 const boxDims=[0,1,2].map(i=>Math.max(1,hi[i]-lo[i]))
 const extent=Math.hypot(...boxDims.map((n,i)=>n*units[i]))
 const vmin=volume.sampleMin??volume.min??0, vmax=volume.sampleMax??volume.max??(vmin+1)
 const span=Math.max(vmax-vmin,1e-6)
 const band0=Number.isFinite(band[0])?band[0]:vmin
 const band1=Number.isFinite(band[1])?band[1]:vmax
 const bLo=clamp(((band0-vmin)/span)*255,0,254)
 const bHi=clamp(((band1-vmin)/span)*255,bLo+1,255)
 const rawOp=+$('#rayOpacity')?.value
 const op=Number.isFinite(rawOp)?clamp(rawOp<=1?rawOp*100:rawOp,0,100):35
 const inv=$('#invert3D')?.checked?1:0
 const weight=Number($('#rayPolarity')?.value ?? 0)
 const maskIndex=(serverMask&&$('#applyMask')?.checked)?serverMask.index:null
 // Front-to-back ray (+toward -> d=-toward) + exact normalized origin & sub-box bounds matching Runtime.camera proj()
 const cam=right.map((a,i)=>[a*w/m,down[i]*h/m,toward[i]*extent].map(x=>x/(units[i]*D[i])))
 const origin=[0,1,2].map(i=>(lo[i]+hi[i])/(2*D[i])-(v.pan[0]*right[i]+v.pan[1]*down[i])/(m*units[i]*D[i]))
 const bounds=[lo[0]/D[0],lo[1]/D[1],lo[2]/D[2],hi[0]/D[0],hi[1]/D[1],hi[2]/D[2]]
 const makeSpec=(maxDim)=>{
  const k=Math.min(1,maxDim/Math.max(w,h,1))
  return {index:t.index,stamp:t.stamp,axis:'projection',quality:'display',pos:null,radius:0,
   dims:boxDims,method:'volume',w:Math.max(1,Math.round(w*k)),h:Math.max(1,Math.round(h*k)),
   camera:cam,origin,bounds,window:[bLo,bHi,op,inv?1:0],rawBand:[band0,band1],weight,maskIndex}
 }
 const hq=makeSpec(1024)
 globalThis.Studio98?.decorate(hq,currentTomo)
 hq.maskStamp=maskIndex!=null?serverMask.stamp:null
 const pose=JSON.stringify(hq)
 if(!state.cuda)Motion3D.warm(hq,directoryKey)
 const client=Motion3D.native(hq)
 if(client&&!state.cuda&&Motion3D.paint(hq,v.g,w,h,state.refine===pose)){
  state.queue.local()
  v.backend=client.backend+' · Full '+(client.half?'F16':'R8')+(client.roi?' · ROI':'')
  if(state.clientPose!==pose){
   state.clientPose=pose
   clearTimeout(state.hqTimer)
   state.hqTimer=setTimeout(()=>{
    if(rayCurrent(state)&&state.clientPose===pose){
     state.refine=pose
     if(state.panel)state.panel.redraw();else render(4)
    }
   },65)
  }
  return D.slice()
 }
 state.clientPose=null
 const moving=state.lastId!==pose
 const refine=state.refine===pose
 const localFrame=moving&&!state.cuda&&Motion3D.paint(hq,v.g,w,h,refine)
 if(!localFrame&&state.lastValue)v.g.drawImage(state.lastValue,0,0,w,h)
 v.backend=localFrame?(refine?'WebGL2 · refining':'WebGL2 · motion'):state.lastRenderer||'Server 3D'
 if(state.lastPose!==pose){
  state.lastPose=pose
  clearTimeout(state.hqTimer)
  if(!moving||localFrame)state.queue.local()
  else if(state.cuda)state.queue.send(pose,hq,true)
  else state.queue.send(pose+':fast',{...hq,w:makeSpec(320).w,h:makeSpec(320).h,preview:true},true)
  state.refine=null
  if(moving&&!state.cuda){
   state.hqTimer=setTimeout(()=>{
    if(rayCurrent(state)&&volume?.entry===t&&densityActive()&&state.lastPose===pose){
     if(!Motion3D.native(hq))state.queue.send(pose,hq,false)
     if(localFrame&&globalThis.Studio98?.config.progressive){
      state.refine=pose
      if(state.panel)state.panel.redraw();else render(4)
     }
    }
   },75)
  }
 }
 return state.lastGrid||D.slice()
}
function scene(v,w,h,yaw=angle,pitch=elevation){
 const g=v.g,[lo,hi]=viewBox(),center=P.map(n=>n+.5)
 const spacing=metric(),units=spacing.every(n=>n>0&&Number.isFinite(n))?spacing.map(n=>n/spacing[0]):[1,1,1]
 const {right,down,toward,m,basis,proj}=Runtime.camera(v,w,h,lo,hi,units,yaw,pitch)
 v.project=proj
 const faces=v.faces=[]
 v.sampleAt=null
 let grid=null
 if(densityActive()){
  if(volume?.streaming){
   grid=paintNavServerRay(v,w,h,lo,hi,units,m,right,down,toward)
  }else{
   try{
    if(rayRenderer===undefined)rayRenderer=makeRayRenderer()
    if(globalThis.Studio98?.advanced(currentTomo)){
     const extent=Math.hypot(...D.map((n,i)=>n*units[i]))
     const camera=right.map((a,i)=>[a*w/m,down[i]*h/m,toward[i]*extent].map(x=>x/(units[i]*D[i])))
     const origin=D.map((n,i)=>((lo[i]+hi[i])/2-(v.pan[0]*right[i]+v.pan[1]*down[i])/(m*units[i]))/n)
     const spec={camera,origin,method:'volume',stamp:textureRevision,maskIndex:usingMask()?1:null,
      bounds:lo.map((n,i)=>n/D[i]).concat(hi.map((n,i)=>n/D[i])),rawBand:band,
      window:[0,255,+$('#rayOpacity').value,+$('#invert3D').checked],weight:+$('#rayPolarity').value}
     Studio98.decorate(spec,currentTomo)
     const k=Math.min(1,384/Math.max(...D),Math.cbrt(24*1048576/D.reduce((a,b)=>a*b)))
     const shape=D.map(n=>Math.max(1,Math.floor(k*n)))
     if(Motion3D.desktop(volume,spec,g,w,h,()=>{
      const data=packDensity([0,0,0],D,shape),range=[volume.center-volume.width/2,volume.center+volume.width/2]
      const bytes=Uint8Array.from(data,x=>Number.isFinite(x)?clamp(1+Math.round((x-range[0])*254/volume.width),1,255):0)
      return {meta:{shape:D.slice(),grid:shape,range},bytes}
     }))grid=shape
    }
    if(!grid)grid=rayRenderer?.(v,w,h,lo,hi,units,m,right,down,toward)
   }catch(error){console.warn(error);rayRenderer?.dispose();rayRenderer=null}
  }
 }
 if(!grid)for(const [n,view] of views.filter(t=>t.a).entries()){
  if($('#plane'+planeNames[n]).getAttribute('aria-pressed')!=='true')continue
  const [i,j,k]=view.a,img=imageFor(view,i,j,k)
  const corners=[[lo,lo],[hi,lo],[hi,hi],[lo,hi]].map(([a,b])=>{
   const p=center.slice();p[i]=a[i];p[j]=b[j];return p
  })
  faces.push({i,j,k,lo,hi,center,corners,img,project:proj,revision:view.textureRevision,color:planeColors[n]})
 }
 const line=(p,q)=>{g.beginPath();g.moveTo(...proj(p));g.lineTo(...proj(q));g.stroke()}
 v.edges=[]
function wire(B,color){g.strokeStyle=color;for(let i=0;i<8;i++)for(let d=0;d<3;d++)if(!(i>>d&1)){let p=D.map((_,j)=>B[i>>j&1][j]),q=p.slice();q[d]=B[1][d];line(p,q)
if(!crop&&B===R)v.edges.push({p:proj(p),q:proj(q),faces:[0,1,2].filter(j=>j!==d).map(j=>[j,i>>j&1])})
}}
if(grid){
 if(!volume?.streaming)v.backend='WebGL2'
 $('#sceneEngine').textContent=v.backend+' · '+(grid.some((n,i)=>n!==hi[i]-lo[i])?'Sampled · ':'Volume · ')+grid.join('×')+(crop?' · ROI':'')+(usingMask()?' · Mask':'')
}else{
if(!guidesHidden())wire(viewBox(),'#536779')
if(planeRenderer===undefined){
 try{planeRenderer=makePlaneRenderer()}catch(err){console.warn(err);planeRenderer?.dispose();planeRenderer=null}
}
let accelerated=false
g.save();if($('#invert3D').checked)g.filter='invert(100%)'
try{accelerated=!!planeRenderer?.(g,w,h,faces)}catch(err){console.warn(err);planeRenderer?.dispose();planeRenderer=null}
if(!accelerated)paintPlaneFallback(g,faces,basis,toward)
g.restore()
v.backend=accelerated?'WebGL2':'Canvas'
$('#sceneEngine').textContent=(densityActive()?'Volume unavailable · Orthoslices · ':'')+v.backend+' · '+(crop?'Virtual crop':'Full volume')
if(!guidesHidden()){
for(const f of faces){
 g.strokeStyle=f.color;g.lineWidth=v.hoverAxis===f.k?2.8:1.2
 g.beginPath();for(const p of f.corners)g.lineTo(...proj(p))
 g.closePath();g.stroke()
}
if(faces.length>1){
 g.save();g.strokeStyle='#e8f5ff96';g.setLineDash([3,4]);g.lineWidth=1
 for(let a=0;a<faces.length;a++)for(let b=0;b<a;b++){
  const axis=3-faces[a].k-faces[b].k,start=center.slice(),end=center.slice()
  start[axis]=lo[axis];end[axis]=hi[axis]
  line(start,end)
 }
 g.restore()
}
const [cx,cy]=proj(center)
g.lineWidth=1.4;g.strokeStyle='#101820';g.fillStyle='#ffffff'
g.beginPath();g.arc(cx,cy,3,0,2*Math.PI);g.fill();g.stroke()
}
}
paintMaskSurface(g,proj,m,lo,hi,w,h)
if(currentTomo?.studio98)globalThis.Studio98?.geometry(currentTomo,g,proj)
if(!guidesHidden()&&w>140&&h>108){
 for(const i of [0,1,2]){
  const x=34+right[i]*20,y=h-34+down[i]*20
  g.strokeStyle=g.fillStyle=SliceHUD.axes[i]
  g.beginPath();g.moveTo(34,h-34);g.lineTo(x,y);g.stroke()
  g.font='bold 11px Consolas';g.fillText(axes[i],x+right[i]*8-3,y+down[i]*8+4)
 }
}
v.handles=[]
v.s.textContent=crop?'ROI · '+(current+1):'XYZ · '+P.join(' ')
if(faces.length&&v.hoverAxis!==undefined)v.s.textContent=['YZ','XZ','XY'][v.hoverAxis]+' · '+axes[v.hoverAxis]+' '+P[v.hoverAxis]
if(!visible()||crop||!overlapsSlab(R))return
wire(R,picked?'#ffb465':'#b8c6d2')
for(let d=0;d<3;d++)for(let t=0;t<2;t++){let p=D.map((_,j)=>(R[0][j]+R[1][j])/2);p[d]=R[t][d];let [x,y]=proj(p);p[d]+=1;let [a,b]=proj(p);v.handles.push({x,y,d,t,a:a-x,b:b-y});g.fillStyle='#ffb465';g.beginPath();g.arc(x,y,5,0,7);g.fill();g.fillText(axes[d]+(t?'+':'−'),x+7,y-3)}
const roiCenter=proj(D.map((_,i)=>(R[0][i]+R[1][i])/2))
g.fillStyle='#16202b';g.strokeStyle='#ffc478';g.lineWidth=1.5;g.beginPath();g.arc(roiCenter[0],roiCenter[1],4,0,7);g.fill();g.stroke()
v.s.textContent='Move · Shift for Z'}
const layout3={model:true,roi:false,navigate:false}
const layoutMode=()=>modOn?'model':enabled?'roi':'navigate'
const layoutButton=document.createElement('button')
layoutButton.id='triSwitch'
layoutButton.ondblclick=e=>e.stopPropagation()
layoutButton.onclick=()=>{
 const mode=layoutMode()
 layout3[mode]=!layout3[mode]
 if(layout3[mode]&&primary===2)promote(0)
 else render()
}
// Auto-magnify only the two orthogonal checks. Explicit zoom and Fit take priority.
function detailView(v,w,h){
 const inspect=modOn&&obj?.shown&&!obj.type&&obj.items[instance]&&
  $('section.tri:not(.max)')&&views[primary]!==v
 if(!inspect){
  if(v.detail){v.zoom=null;v.pan=[0,0];v.detail=false}
  return
 }
 if(v.manualDetail||(v.zoom!=null&&!v.detail))return
 const [i,j]=v.a,[lo,hi]=viewBox()
 const fit=Math.min(w/(hi[i]-lo[i]),h/(hi[j]-lo[j]))
 const s=Math.min(8,Math.max(fit,Math.min(w,h)/(obj.size*9)))
 v.zoom=s;v.detail=true
 v.pan=[((lo[i]+hi[i])/2-P[i]-.5)*s,(P[j]+.5-(lo[j]+hi[j])/2)*s]
}
// Fractions refer to the usable grid size after subtracting the 4px gutters.
const focusSplits={three:[2/3,.5],four:[.6,1/3,2/3]}
const grips=['column','horizontal','horizontal'].map((axis,index)=>{
 const el=document.createElement('div'),grid=$('section')
 el.className='splitGrip '+axis
 grid.append(el)
 el.onpointerdown=e=>{
  if(e.button!==0)return
  e.preventDefault();el.setPointerCapture(e.pointerId);el.classList.add('dragging')
 }
 el.onlostpointercapture=()=>el.classList.remove('dragging')
 el.onpointermove=e=>{
  if(!el.hasPointerCapture(e.pointerId))return
  const r=grid.getBoundingClientRect(),f=focusSplits[grid.classList.contains('tri')?'three':'four']
  if(!index){
   const w=r.width-4
   f[0]=clamp((e.clientX-r.left-2)/w,180/w,1-180/w)
  }else{
   const h=r.height-4*(f.length-1),min=Math.min(.25,90/h)
   f[index]=clamp((e.clientY-r.top-2-4*(index-1))/h,(index===1?0:f[index-1])+min,(f[index+1]??1)-min)
  }
  render()
 }
 return el
})
function focusGrid(grid,tri){
 if(grid.classList.contains('max')){
  grid.style.gridTemplateColumns=grid.style.gridTemplateRows=''
  return
 }
 const f=tri?focusSplits.three:focusSplits.four
 const column=(grid.clientWidth-4)*f[0]+2,h=grid.clientHeight-4*(f.length-1)
 grid.style.gridTemplateColumns=f[0]+'fr '+(1-f[0])+'fr'
 grid.style.gridTemplateRows=f.map((_,i)=>'minmax(0,'+((f[i+1]??1)-(i?f[i]:0))+'fr)').join(' ')
 grips[0].style.left=column+'px'
 for(let i=1;i<f.length;i++){
  grips[i].style.left=(column+2)+'px'
  grips[i].style.top=(h*f[i]+2+4*(i-1))+'px'
 }
}
let wasSceneMain=false
function syncPlanes(){
 const grid=$('section'),mode=layoutMode()
 if(grid.dataset.mode!==mode){
  grid.dataset.mode=mode
  if(layout3[mode]&&grid.classList.contains('max')){
   grid.classList.remove('max')
   ;($('article.big button.paneMaxBtn')||$('article.big button')).textContent='⛶';
   $('article.big').classList.remove('big')
  }
  if(layout3[mode]&&primary===2){arrangePlanes(0);selectView(0)}
 }
 const sceneMain=mainView()===views[2]
 if(sceneMain!==wasSceneMain){
  wasSceneMain=sceneMain
  if(sceneMain)showTool('scenePanel')
  else $('#scenePanel').open=false
 }
 const tri=layout3[mode]&&primary!==2
 grid.classList.toggle('tri',tri)
 focusGrid(grid,tri)
 $('#sceneShow').textContent=primary===2?'Main XY':'Main 3D'
 if(tri&&selected===2)selectView(primary)
 const bar=views[primary].c.parentElement.firstChild
 if(layoutButton.parentNode!==bar)bar.append(layoutButton)
 layoutButton.hidden=grid.classList.contains('max')
 layoutButton.textContent=tri?'+ 3D':'3 planes'
 layoutButton.title=tri?'Include the 3D view':'Show only XY, XZ and YZ'
}
// Render the newest linked position once per animation frame.
let crossFrame=0
function updateCrosshair(v,x,y){
 const q=v.pos(x,y),[lo,hi]=viewBox()
 for(let n=0;n<2;n++){
  const d=v.a[n]
  P[d]=clamp(q[n],lo[d],hi[d]-1)
 }
}
// Z intervals are half-open and always in parent coordinates. Cropping and
// slab filtering never rewrite annotation bounds or the MRC voxel buffer.
let zRange=null,profile=null,slabIndex=-1,returnScope=null,draftBounds=null
const baseBox=()=>crop?R:(draw||pending)&&draftBounds?draftBounds:full
const overlapsSlab=box=>!zRange||(box[0][2]<zRange.end&&box[1][2]>zRange.start)
function viewBox(){
 const box=baseBox()
 if(!zRange)return box
 const start=Math.max(box[0][2],zRange.start),end=Math.min(box[1][2],zRange.end)
 if(start===box[0][2]&&end===box[1][2])return box
 const [a,b]=box
 return [[a[0],a[1],start],[b[0],b[1],end]]
}
function toParent(point,v=volume){return Science.toParent(point,v)}

function analysisBounds(...args){return features.roi.analysisBounds(...args)}
function validBounds(...args){return features.roi.validBounds(...args)}
function measureFrame(...args){return features.measurement.measureFrame(...args)}
function updateScopeBar(){
 const [l,h]=viewBox(),slider=$('#xyZ')
 slider.min=l[2];slider.max=h[2]-1;slider.value=P[2];slider.disabled=h[2]-l[2]<2
 slider.title='Z slice '+P[2]+' · '+l[2]+' – '+(h[2]-1)
 const back=$('#scopeBack'),limited=crop||zRange
 back.hidden=!limited&&!returnScope
 back.disabled=draw||pending||oblique.on
 back.textContent=limited?'Parent view':'Return to region'
 $('#scopeRead').textContent=[zRange?'Slab '+(slabIndex+1):'',crop?'ROI '+(current+1):'',limited?'Z '+l[2]+'–'+(h[2]-1):''].filter(Boolean).join(' · ')
 $('#scopeRead').title='XYZ ['+l.join(', ')+'] to ['+h.join(', ')+')'
}
$('#scopeBack').onclick=()=>{
 if(drag||pending||draw||oblique.on)return
 if(crop||zRange){
  returnScope={item:crop?items[current]:null,profile,zRange,slabIndex}
  crop=false;profile=null;zRange=null;slabIndex=-1
 }else if(returnScope){
  const {item}=returnScope,index=items.indexOf(item)
  ;({profile,zRange,slabIndex}=returnScope);returnScope=null
  if(index>=0&&overlapsSlab(item.bounds)){
   current=index;R=item.bounds;historyROI=item.history;roiFolder=item.folder
   crop=true;enabled=true;picked=true;listItems()
  }
 }
 resetZoom();drawSlabs();render()
}
function setSlice(k,n){
 if(drag)return
 const [a,b]=viewBox()
 const z=clamp(Math.round(n),a[k],b[k]-1)
 if(ball?.active&&k===ball.a[2]&&z!==ball.active.z){
  if(ball.rings.some(r=>r.z===z)){segMsg('Depth already used. Choose another slice.');updateScopeBar();return}
  ball.active.z=z;ball.rings.sort((x,y)=>x.z-y.z);P[k]=z;invalidateBall()
  const b0=ball
  if(b0)b0.timer=setTimeout(()=>{if(ball===b0)runBall()},320)
  return
 }
 P[k]=z
 render()
}
$('#xyZ').oninput=e=>setSlice(2,+e.target.value)
$('#xyZ').onwheel=e=>{
 e.preventDefault();e.stopPropagation()
 setSlice(2,P[2]-Math.sign(e.deltaY)*(e.shiftKey?10:1))
}
$('#xyZ').ondblclick=e=>e.stopPropagation()
$('#xyZ').onpointerup=e=>e.target.blur()

let slabMargin=[15,15]
function setMargin(pair){
 if(!Array.isArray(pair)||pair.length!==2||!pair.every(n=>Number.isFinite(n)&&n>=0&&n<=100))pair=[15,15]
 slabMargin=pair.slice()
 for(const prefix of ['z','rv'])['Before','After'].forEach((s,i)=>$('#'+prefix+s).value=pair[i])
}
for(const prefix of ['z','rv'])['Before','After'].forEach((s,i)=>{
 $('#'+prefix+s).onchange=e=>{
  const next=slabMargin.slice(),v=e.target.valueAsNumber
  if(!Number.isFinite(v))return setMargin(next)
  next[i]=clamp(v,0,100);setMargin(next);touchProject()
  if(prefix==='rv'){if(!lockedReview()&&reviewNow().slab?.method!=='Manual')$('#rvAuto').click()}
  else if(!profile?.manual)$('#zAuto').click()
 }
})
let _streamZProfKey=null
function zProfile(){
 if(!volume)return null
 if(volume.streaming){
  const cached=currentTomo?.qProfile||currentTomo?.stack?.profile
  if(cached&&cached.cuts&&cached.mean?.length){
   const p={...cached,scope:baseBox().flat().join(),rawCuts:(cached.rawCuts||cached.cuts||[0,D[2]-1]).slice()}
   p.cuts=Runtime.expandSlab(p,slabMargin)
   return p
  }
  const entry=volume.entry
  const key=entry?.index+'/'+entry?.stamp
  if(_streamZProfKey!==key&&entry&&local?.key){
   _streamZProfKey=key
   const fetchProf=(typeof serverProfile==='function'&&entry.stack?.shape)
    ?serverProfile(entry)
    :streamRead(entry,'profile',null,'float').then(({data})=>{
      const n=D[2]
      if(!data||data.length!==2*n)return null
      return fitDensityProfile([0,0,0],D.slice(),Array.from(data.subarray(0,n)),Array.from(data.subarray(n)))
     })
   fetchProf.then(prof=>{
    if(prof&&volume?.entry===entry){
     if(currentTomo===entry){
      currentTomo.qProfile=prof
      if(currentTomo.stack?.shape)currentTomo.stack.profile=prof
     }
     profile=zProfile()
     const reviewed=currentTomo?.review?.slab
     if(profile&&!crop&&reviewed&&reviewed.cuts[1]<=profile.hi){
      profile.cuts=reviewed.cuts.slice();profile.manual=reviewed.method==='Manual'
     }
     const scope=baseBox().flat().join()
     if(zRange&&profile&&zRange.scope===scope){profile.cuts=zRange.cuts.slice();profile.manual=zRange.manual;slabIndex=zRange.index}
     if(typeof drawSlabs==='function')drawSlabs()
     render()
    }
   }).catch(()=>{if(_streamZProfKey===key)_streamZProfKey=null})
  }
  return null
 }
 const [sx,sy,sz]=volume.stride
 const p=densityProfile(...baseBox(),(x,y,z)=>voxel(volume,x*sx+y*sy+z*sz))
 if(p){p.rawCuts=p.cuts.slice();p.cuts=Runtime.expandSlab(p,slabMargin)}
 return p
}
function densityProfile(l,h,read){
 const n=h[2]-l[2],mean=[],spread=[]
 if(n<3)return null
 const stepX=Math.max(1,Math.ceil((h[0]-l[0])/56)),stepY=Math.max(1,Math.ceil((h[1]-l[1])/56))
 for(let z=l[2];z<h[2];z++){
  let m=0,q=0,count=0
  for(let y=l[1]+(stepY>>1);y<h[1];y+=stepY)for(let x=l[0]+(stepX>>1);x<h[0];x+=stepX){
   const val=read(x,y,z)
   if(!Number.isFinite(val))continue
   const d=val-m;m+=d/++count;q+=d*(val-m)
  }
  mean.push(m);spread.push(Math.sqrt(Math.max(0,q/(count||1))))
 }
 return fitDensityProfile(l,h,mean,spread)
}
function fitDensityProfile(l,h,mean,spread){
 const n=mean.length
 // Fit three piecewise constant segments to the two profiles. Prefix sums
 // keep the cost per candidate pair independent of the tomogram thickness.
 const stats=[mean,spread].map(a=>{
  const sum=[0],sq=[0]
  for(const x of a){const d=x-a[0];sum.push(sum.at(-1)+d);sq.push(sq.at(-1)+d*d)}
  return (i,j)=>Math.max(0,sq[j]-sq[i]-(sum[j]-sum[i])**2/(j-i))
 })
 const cost=(i,j)=>stats[0](i,j)+stats[1](i,j)
 const total=cost(0,n),minLen=Math.max(1,Math.floor(n*.055)),stride=Math.ceil(n/512)
 let best=total,a=Math.round(n/3),b=Math.round(2*n/3)
 for(let x=minLen;x<=n-2*minLen;x+=stride)for(let y=x+minLen;y<=n-minLen;y+=stride){
  const score=cost(0,x)+cost(x,y)+cost(y,n)
  if(score<best){best=score;a=x;b=y}
 }
 const weak=!total||best>total*.82
 if(weak){a=Math.round(n/3);b=Math.round(2*n/3)}
 return {scope:[l,h].flat().join(),mean,spread,weak,lo:l[2],hi:h[2],cuts:[l[2]+a,l[2]+b]}
}
function drawSlabs(...args){return features.overlays.drawSlabs(...args)}
function syncSlabs(force=false){
 const scope=baseBox().flat().join()
 if(!zRange&&profile&&profile.scope!==scope){profile=null;slabIndex=-1}
 if(crop&&!overlapsSlab(R)){crop=false;resetZoom()}
 $('#slabPanel').hidden=!volume||oblique.on
 if($('#slabPanel').open&&volume&&(force||!profile)){
  profile=zProfile()
  const reviewed=currentTomo?.review?.slab
  if(profile&&!crop&&reviewed&&reviewed.cuts[1]<=profile.hi){
   profile.cuts=reviewed.cuts.slice();profile.manual=reviewed.method==='Manual'
  }
  if(zRange&&profile&&zRange.scope===scope){profile.cuts=zRange.cuts.slice();profile.manual=zRange.manual;slabIndex=zRange.index}
  drawSlabs()
 }
}
function selectSlab(index,refit=true){
 if(index>=0&&!profile)return
 if(index<0){zRange=null;slabIndex=-1;if(profile?.scope!==baseBox().flat().join())profile=zProfile()}
 else{
  const {scope,lo,hi,cuts,manual}=profile,edges=[lo,...cuts,hi]
  const box=baseBox()
  if(edges[index]>=edges[index+1]){slabIndex=-1;zRange=null;drawSlabs();render();return}
  if(edges[index]>=box[1][2]||edges[index+1]<=box[0][2]){
   $('#zNote').textContent='Outside ROI · exit Virtual Crop first'
   if(zRange){profile.cuts=zRange.cuts.slice();drawSlabs()}
   return
  }
  slabIndex=index;zRange={scope,index,cuts:cuts.slice(),start:edges[index],end:edges[index+1],manual}
  P[2]=Math.floor((viewBox()[0][2]+viewBox()[1][2])/2)
 }
 returnScope=null
 if(refit)resetZoom()
 drawSlabs();render()
}
function editCut(i,z){
 if(!profile||!Number.isFinite(z)){drawSlabs();return}
 const el=$('#cut'+i)
 profile.cuts[i]=clamp(Math.round(z),+el.min,+el.max);profile.manual=true
 if(currentTomo&&!currentTomo.review?.done&&!crop&&profile.lo===0&&profile.hi===D[2]){
  reviewOf(currentTomo).slab={cuts:profile.cuts.slice(),method:'Manual'};syncRecord(currentTomo)
 }
 if(slabIndex>=0&&cutDrag===null)selectSlab(slabIndex,false)
 else drawSlabs()
}
$('#slabPanel').ontoggle=()=>{if($('#slabPanel').open){angle=0;elevation=0;views[2].pan=[0,0];views[2].zoom=null;layout3[layoutMode()]=false;syncSlabs();render();drawSlabs()}else drawGuides()}
$('#zAuto').onclick=()=>{
 profile=zProfile()
 if(currentTomo&&!currentTomo.review?.done&&!crop&&profile){reviewOf(currentTomo).slab={cuts:profile.cuts.slice(),method:profile.weak?'Check':'Auto'};syncRecord(currentTomo)}
 selectSlab(slabIndex)
}
$('#zFull').onclick=()=>selectSlab(-1)
for(const [i,button] of [...document.querySelectorAll('#zRows button')].entries())button.onclick=()=>selectSlab(i)
for(const i of [0,1])$('#cut'+i).onchange=e=>editCut(i,e.target.valueAsNumber)
let cutDrag=null
function dragCut(e){
 if(!profile||cutDrag===null)return
 const r=e.target.getBoundingClientRect(),z=profile.lo+((e.clientX-r.left)*440/r.width-10)/420*(profile.hi-profile.lo)
 if(cutDrag===-1)cutDrag=z<(profile.cuts[0]+profile.cuts[1])/2?0:1
 editCut(cutDrag,z)
}
$('#zPlot').onpointerdown=e=>{cutDrag=-1;e.target.setPointerCapture(e.pointerId);dragCut(e)}
$('#zPlot').onpointermove=dragCut
$('#zPlot').onlostpointercapture=()=>{cutDrag=null;if(slabIndex>=0)selectSlab(slabIndex,false)}

// Annotation guides are independent of the raster and never enter snapshots.
const guideColors=['#ffbd64','#8ddfff']
function drawGuides(...args){return features.overlays.drawGuides(...args)}

// Layers own their display parameters and editable selection sets. Navigation,
// ROI, Slab, camera, measurements and model geometry belong to the tomogram.
let imageStack=[],currentImage=null,nextImage=0,stackBusy=false
let imagePicked=new Set(),imageAnchor=null
const displayFields=['invert3D','mode','depth','rayOpacity','rayPolarity','previewBand','paintGate','paintMode','paintFade','paintTint','dimOutside','paintHist']
function displaySelection(){return activeLayer}
function hasMarks(){return !!(activeLayer?.strokes.length||segPreview&&segPreview.m===activeLayer)}
function readDisplay(){
 const controls={}
 for(const id of displayFields){
  const el=$('#'+id)
  controls[id]=el.type==='checkbox'?el.checked:el.value
 }
 return {levels:[black,white,gamma,brightness,inverted],controls,band:band.slice(),filter:activeFilter,
  mask:maskData,masked:usingMask(),maskName:$('#maskInfo').textContent,high:oblique.high,
  groups:selectionGroups.slice(),path:selectionPath,selection:activeLayer,marks:layers,undo:paintUndo}
}
function copyDisplay(state){
 // Raster bytes of finished strokes are immutable. Keep independently editable lists.
 const marks=state.marks.map(m=>({...m,strokes:m.strokes.slice()}))
 return {...state,controls:{...state.controls},levels:state.levels.slice(),band:state.band.slice(),
  marks,selection:marks[state.marks.indexOf(state.selection)]||null,undo:[]}
}
// Layer provenance is permanent for the session. Only history snapshots are bounded.
let logbook=null,rewinding=false,historyGesture=0,layerSerial=0
const pretty=n=>typeof n==='number'?String(+n.toPrecision(5)):typeof n==='boolean'?(n?'On':'Off'):String(n)
const fields7={mode:'Projection',depth:'Slices',rayOpacity:'Opacity',rayPolarity:'Polarity',invert3D:'Invert 3D',previewBand:'2D density',paintGate:'Density gate',paintMode:'Selection mode',paintFade:'Background',paintTint:'2D highlight',dimOutside:'Outside brightness',paintHist:'Selection histogram'}
function recipe(st){
 const f=st.filter,params={}
 st.levels.forEach((v,i)=>params[['Black','White','Gamma','Brightness','Invert'][i]]=pretty(v))
 for(const [k,v] of Object.entries(st.controls))params[fields7[k]||k]=pretty(v)
 params['Pseudo HighRes']=pretty(st.high)
 params['Density']=st.band.map(pretty).join(' … ')
 params.Filter=f?[f.mode,pretty(f.a),f.b==null?'':pretty(f.b),f.angstrom?'Å':'px',f.bounds.map(q=>q.join(',')).join(' → ')].join(' '):'Off'
 params.Mask=st.mask?st.maskName+' · '+pretty(st.masked):'None'
 params.Selection=st.selection?.name||'None';params.Folders=(st.groups||[]).join(' · ')
 st.marks.forEach((m,i)=>params['Label '+(i+1)]=m.group+'/'+m.name+' · '+m.color+' · '+m.strokes.length+' strokes')
 return params
}
function diff7(a,b){
 return [...new Set([...Object.keys(a),...Object.keys(b)])].filter(k=>a[k]!==b[k]).map(k=>k+': '+(a[k]??'—')+' → '+(b[k]??'—'))
}
function branch7(row,parent){
 row.uid=++layerSerial
 row.ancestors=parent?[...parent.ancestors,{uid:parent.uid,name:parent.name,base:parent.base,result:recipe(parent.state),trace:parent.trace}]:[]
 row.base=recipe(parent?.state||row.state)
 row.trace=null
}
function provenance(row,host){
 host.replaceChildren()
 const add=(text,cls='')=>{const el=document.createElement('div');el.textContent=text;el.className=cls;host.append(el);return el}
 const now=recipe(row.state)
 const line=[...row.ancestors,{uid:row.uid,name:row.name,base:row.base,result:now,trace:row.trace}]
 for(const [i,step] of line.entries()){
  const live=imageStack.find(r=>r.uid===step.uid)
  const heading=add((i?'↳ ':'')+step.name+(live?'':' · removed')+(i+1===line.length?' · here':''),'pathNode')
  heading.style.paddingLeft=Math.min(i,5)*5+'px'
  if(!i){add(source()+' · '+D.join(' × '));continue}
  const changes=diff7(step.base,step.result)
  for(const text of changes.length?changes:['No net change'])add(text)
  if(step.trace){
   const fold=document.createElement('details'),title=document.createElement('summary')
   title.textContent='Operations · '+step.trace.count;fold.append(title)
   fold.ontoggle=()=>{
    if(!fold.open||fold.children.length>1)return
    for(let t=step.trace;t;t=t.prev){const el=document.createElement('div');el.textContent=t.count+' · '+t.title;fold.append(el)}
   }
   host.append(fold)
  }
 }
 if(!row.locked){
  const select=document.createElement('select')
  select.setAttribute('aria-label','Compare layer with')
  for(const other of imageStack)if(other!==row)select.add(new Option('vs '+other.name,other.uid))
  host.append(select)
  const result=add('')
  select.onchange=()=>{
   const ref=imageStack.find(r=>r.uid===+select.value)
   if(!ref)return
   const changes=diff7(recipe(ref.state),now)
   for(const [i,m] of row.state.marks.entries()){
    const other=ref.state.marks[i]
    if(other&&other.strokes.length===m.strokes.length&&m.strokes.some((s,j)=>s!==other.strokes[j]))changes.push(m.name+' · independent stroke lists')
   }
   result.textContent=changes.join('\n')||'Same settings and label summary'
  }
  select.onchange()
 }
}
function snapshot7(...args){return features.history.snapshot7(...args)}
function initLog(){
 for(const row of imageStack)branch7(row,row.locked?null:imageStack[0])
 logbook={entries:[],pos:-1}
 record7('Opened '+source(),null)
}
function record7(...args){return features.history.record7(...args)}

function noteImage(state){
 if(selectionPending||!logbook||rewinding||!currentImage?.uid)return
 const old=logbook.entries[logbook.pos]?.rows.find(r=>r.uid===currentImage.uid)?.state
 if(!old)return
 if(String(state.groups)===String(old.groups)&&state.selection===null&&old.selection===null&&!state.marks.length&&!old.marks.length&&state.mask===old.mask&&state.masked===old.masked&&state.filter===old.filter&&state.high===old.high&&state.levels.every((v,i)=>v===old.levels[i])&&state.band.every((v,i)=>v===old.band[i])&&displayFields.every(k=>state.controls[k]===old.controls[k]))return
 const changed=diff7(recipe(old),recipe(state))
 const m=state.selection,j=state.marks.indexOf(m),prev=old.marks[j],stroke=m?.strokes.at(-1)
 const added=stroke&&(!prev||m.strokes.length>prev.strokes.length)
 if(added){
  const k=stroke.a[2]
  const info=stroke.note||((stroke.erase?'Erase ':stroke.intersect?'Intersect ':'')+(stroke.kind||'Brush')+' · '+axes[k]+' '+stroke.lo[k]+'–'+(stroke.hi[k]-1))
  record7(info,currentImage,'',m.name+' · XYZ ['+stroke.lo+'] → ['+stroke.hi+')')
 }else if(changed.length||old.mask!==state.mask||old.filter!==state.filter){
  const key=changed[0]?.split(':')[0]||'Processing'
  const group=['Black','White','Gamma','Brightness','Density','Opacity','Outside brightness','Background','Slices'].includes(key)?key:''
  const title=state.marks.length!==old.marks.length?(state.marks.length>old.marks.length?'Add label':'Remove label'):changed[0]||key
  record7(title,currentImage,group,changed.slice(title===changed[0]?1:0).join(' · '))
 }
}
function refreshHistory(){
 const h=logbook
 if(!h)return
 $('#histBack').disabled=h.pos<=0
 $('#histNext').disabled=h.pos>=h.entries.length-1
 $('#histCount').textContent=(h.pos+1)+' / '+h.entries.length
 $('#histFork').disabled=!currentImage||!!oblique.on
 if(!$('#historyPanel').open)return
 const host=$('#historyRows'),q=$('#historyQuery').value.trim().toLowerCase()
 host.replaceChildren()
 for(let i=h.entries.length-1;i>=0;i--){
  const e=h.entries[i]
  if(q&&!(e.name+' '+e.title+' '+e.detail).toLowerCase().includes(q))continue
  const btn=document.createElement('button'),sub=document.createElement('small')
  btn.textContent=e.title;btn.title=e.detail||e.title
  sub.textContent=e.name+' · '+new Date(e.time).toLocaleTimeString('en-GB')
  btn.append(sub);btn.classList.toggle('on',i===h.pos)
  btn.onclick=()=>jump7(i)
  host.append(btn)
 }
}
function jump7(...args){return features.history.jump7(...args)}
function historyKey(e){
 if(!(e.ctrlKey||e.metaKey)||e.altKey||modOn||drag||e.target.closest('dialog,textarea,input:not([type=range]),[contenteditable=true]'))return
 const key=e.key.toLowerCase()
 if(segActive&&Runtime.historyDirection(e)){e.stopImmediatePropagation();e.preventDefault();annotationStep(Runtime.historyDirection(e)>0);return}
 if(Runtime.historyDirection(e)>0){e.stopImmediatePropagation();e.preventDefault();if(!pending&&!draw&&!Runtime.replayNext(items,sequence)&&logbook)jump7(logbook.pos+1)}
}
appState.tools.shortcut('images',historyKey,true)
window.addEventListener('pointerdown',()=>historyGesture++,true)
$('#historyPanel').ontoggle=()=>{refreshHistory();if($('#historyPanel').open)$('#historyPanel').scrollIntoView({block:'nearest'})}
$('#historyQuery').oninput=refreshHistory
$('#histBack').onclick=()=>jump7(logbook.pos-1)
$('#histNext').onclick=()=>jump7(logbook.pos+1)
$('#histFork').onclick=()=>{
 const h=logbook,entry=h.entries[h.pos]
 if(!entry||drag||pending||draw||exporting||switching||oblique.on)return
 const row={name:'Branch '+(++nextImage),state:copyDisplay(currentImage.state)}
 branch7(row,currentImage)
 if(h.pos<h.entries.length-1)jump7(h.entries.length-1)
 imageStack.push(row);drawStack();useImage(row);record7('Branch from '+entry.name,row)
}


function selectImageRow(row,e){
 if(e.shiftKey&&imageAnchor&&imageStack.includes(imageAnchor)){
  if(!e.ctrlKey&&!e.metaKey)imagePicked.clear()
  const [a,b]=[imageStack.indexOf(imageAnchor),imageStack.indexOf(row)].sort((x,y)=>x-y)
  for(const r of imageStack.slice(a,b+1))if(!r.locked)imagePicked.add(r)
 }else if(e.ctrlKey||e.metaKey){
  if(row.locked)return
  if(imagePicked.has(row))imagePicked.delete(row);else imagePicked.add(row)
  imageAnchor=row
 }else{useImage(row);return}
 updateImageRows()
}
function updateImageRows(){
 for(const el of $('#imageRows').children){
  const selected=imagePicked.has(el.layer)
  el.classList.toggle('current',el.layer===currentImage)
  el.classList.toggle('marked',selected)
  el.querySelector('button').setAttribute('aria-pressed',selected||el.layer.locked&&el.layer===currentImage)
 }
 $('#imageCount').textContent=imageStack.length
 $('#removeImages').disabled=!imagePicked.size
 $('#removeImages').textContent=imagePicked.size>1?'Delete '+imagePicked.size:'Delete'
}
function renameImage(row,btn){
 if(row.locked||!btn.isConnected)return
 const input=document.createElement('input')
 input.value=row.name;input.maxLength=56;input.setAttribute('aria-label','Layer name')
 btn.replaceWith(input)
 input.onkeydown=e=>{
  e.stopPropagation()
  if(e.key==='Escape')input.value=row.name
  if(e.key==='Enter'||e.key==='Escape'){e.preventDefault();input.blur()}
 }
 input.onblur=()=>{
  const old=row.name
  row.name=input.value.trim()||old;btn.textContent=btn.title=row.name;input.replaceWith(btn);btn.focus()
  btn.parentNode?.querySelector('summary')?.setAttribute('aria-label','Processing · '+row.name)
  if(row.name!==old)record7('Rename '+old+' → '+row.name,row)
 }
 input.focus();input.select()
}
function drawStack(){
 const host=$('#imageRows')
 host.replaceChildren()
 for(const row of imageStack.slice().reverse()){
  const wrap=document.createElement('div'),btn=document.createElement('button')
  wrap.className='imageRow';wrap.layer=row
  btn.textContent=btn.title=row.name
  btn.onclick=e=>selectImageRow(row,e)
  btn.ondblclick=()=>renameImage(row,btn)
  wrap.append(btn)
  if(row.locked){
   const lock=document.createElement('small');lock.textContent='LOCKED';wrap.append(lock)
  }else{
   const del=document.createElement('button')
   del.textContent='×';del.title='Delete layer';del.onclick=()=>deleteImages([row]);wrap.append(del)
  }
  const fold=document.createElement('details'),summary=document.createElement('summary'),panel=document.createElement('div')
  summary.title='Layer provenance and comparison';summary.setAttribute('aria-label','Processing · '+row.name)
  panel.className='traceBody';fold.append(summary,panel)
  fold.open=!!row.expanded
  fold.ontoggle=()=>{
   row.expanded=fold.open
   if(fold.open){provenance(row,panel);if(wrap.isConnected)host.scrollTop+=wrap.getBoundingClientRect().top-host.getBoundingClientRect().top}
  }
  wrap.append(fold);host.append(wrap)
 }
 updateImageRows()
}
function initStack(){
 nextImage=1;profile=null;slabIndex=-1;zRange=null
 const state=readDisplay()
 currentImage={name:'Layer 1',state}
 imageStack=[{name:'Original',locked:true,state:copyDisplay(state)},currentImage]
 imagePicked=new Set([currentImage]);imageAnchor=currentImage;drawStack();initLog()
}
function trackImage(){
 if(!currentImage||stackBusy||switching)return
 const state=readDisplay(),old=currentImage.state
 if(!currentImage.locked){currentImage.state=state;noteImage(state);return}
 if(String(state.groups)===String(old.groups)&&!layers.length&&state.mask===old.mask&&state.filter===old.filter&&state.high===old.high&&
  state.band.join()===old.band.join()&&state.levels.join()===old.levels.join()&&displayFields.every(k=>state.controls[k]===old.controls[k]))return
 // Editing the protected source makes exactly one editable layer.
 currentImage={name:'Layer '+(++nextImage),state}
 branch7(currentImage,imageStack[0])
 imageStack.push(currentImage);imageAnchor=currentImage;imagePicked=new Set([currentImage]);drawStack()
 record7('Edit Original as new layer',currentImage,'',diff7(currentImage.base,recipe(state)).join(' · '))
}
function useImage(row,restoreRegion=true){
 if(!row||drag)return
 if(selectionPending)settleSelectionMove(false)
 const state=row.locked?copyDisplay(row.state):row.state
 imageAnchor=row;imagePicked=new Set(row.locked?[]:[row])
 if(currentImage===row&&restoreRegion){updateImageRows();return}
 stackBusy=true
 try{
  currentImage=row
  clearGap();painting=false;polygonDraft=null
  setGroups(state);layers=state.marks;activeLayer=state.selection;paintUndo=state.undo
  paintRevision++;paintList()

  for(const [id,value] of Object.entries(state.controls)){
   const el=$('#'+id)
   if(el.type==='checkbox')el.checked=value
   else el.value=value
  }
  ;[black,white,gamma,brightness,inverted]=state.levels
  $('#invert').checked=inverted;syncSliders()
  oblique.high=state.high
  for(const id of ['pseudoHR','slHigh']){
   $('#'+id).classList.toggle('on',state.high);$('#'+id).setAttribute('aria-pressed',state.high)
  }
  activeFilter=state.filter
  if(activeFilter){filterMode.value=activeFilter.mode;filterControls()
   document.querySelectorAll('#filterParams input').forEach((el,i)=>el.value=[activeFilter.a,activeFilter.b][i])
  }
  $('#filterState').textContent=activeFilter?filterMode.selectedOptions[0].text:''
  for(const v of [...views,oblique]){v.realKey=null;v.processed=null}
  setBand(...state.band);resetMask()
  if(state.mask){
   maskData=state.mask;$('#maskInfo').textContent=state.maskName
   $('#applyMask').disabled=$('#clearMask').disabled=false;$('#applyMask').checked=state.masked
  }
  updateImageRows();render()
 }finally{stackBusy=false}
}
function addImage(duplicate){
 if(drag)return
 const source=duplicate?readDisplay():imageStack[0].state
 const row={name:(duplicate?'Copy ':'Layer ')+(++nextImage),state:copyDisplay(source)}
 const parent=duplicate?currentImage:imageStack[0]
 branch7(row,parent)
 imageStack.push(row);drawStack();useImage(row)
 record7(duplicate?'Copy '+parent.name:'New layer',row)
 $('#imageRows').scrollTop=0
 $('#imageRows button').focus({preventScroll:true})
}
function deleteImages(rows){
 if(drag)return
 const remove=new Set([...rows].filter(r=>!r.locked))
 if(!remove.size)return
 const i=imageStack.indexOf(currentImage)
 imageStack=imageStack.filter(r=>!remove.has(r))
 imagePicked.clear();imageAnchor=null;drawStack()
 if(remove.has(currentImage))useImage(imageStack[Math.min(i,imageStack.length-1)])
 else updateImageRows()
 record7('Delete '+[...remove].map(r=>r.name).join(', '),null)
 $('#imageManager').focus({preventScroll:true})
}
$('#copyImage').onclick=()=>addImage(true)
$('#newImage').onclick=()=>addImage(false)
$('#removeImages').onclick=()=>deleteImages(imagePicked)
$('#imageManager').onkeydown=e=>{
 if(e.target.matches('input'))return
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'){
  imagePicked=new Set(imageStack.filter(r=>!r.locked));updateImageRows()
 }else if(e.key==='Delete'){if(!e.repeat)deleteImages(imagePicked)}
 else if(e.key==='F2'){const row=e.target.closest('.imageRow');if(row)renameImage(row.layer,row.firstChild)}
 else return
 e.stopPropagation();e.preventDefault()
}

function showTool(id){appState.tools.panel(document,id)}
for(const panel of document.querySelectorAll('aside > details:not(#adjust)')){
 panel.querySelector('summary').addEventListener('click',e=>{
  e.preventDefault();showTool(panel.open?'':panel.id)
 })
}
$('#adjust>summary').onclick=e=>{e.preventDefault();showTool('')}

let _navRaf=0,_navMask=0,_gridInputs=null
function queueRender(mask=15){
 _navMask|=mask
 if(!_navRaf)_navRaf=requestAnimationFrame(()=>{
  const m=_navMask||15
  _navMask=0;_navRaf=0
  render(m)
 })
}
function render(mask=15){
if(typeof mask!=='number')mask=15
if(_navRaf&&mask===15){cancelAnimationFrame(_navRaf);_navRaf=0;_navMask=0}
if(workspaceMode()!==workspaceKey){applyLayout();mask=15}
const fullPass=mask===15
if(fullPass){
 $('#modeBadge').textContent=currentTomo?((currentTomo.variant?(currentTomo.originalName||(currentTomo.name+' · '+gridTitle(currentTomo))):currentTomo.name)+(tomos.length>1?'  ('+(tomos.indexOf(currentTomo)+1)+' / '+tomos.length+')':'')):''
 syncSlabs();trackImage()
 densityControls()
 syncPaint()
}
if(crossFrame){cancelAnimationFrame(crossFrame);crossFrame=0}
if(!_gridInputs)_gridInputs=[...document.querySelectorAll('#grid input')]
if(oblique.on){
 _gridInputs.forEach((e,n)=>e.value=R[n%2][n>>1])
 updatePanel();finishSlice();return
}
if(fullPass)syncPlanes()
if(crop||zRange||draftBounds){
 const [l,h]=viewBox()
 P=P.map((n,i)=>clamp(n,l[i],h[i]-1))
}
views.forEach((v,idx)=>{
 if(!(mask&(1<<idx)))return
 const {c,g}=v,w=c.clientWidth,h=c.clientHeight
 if(!w||!h)return
 if(c.width!==w)c.width=w
 if(c.height!==h)c.height=h
  g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;g.globalCompositeOperation='source-over'
  g.clearRect(0,0,w,h);g.beginPath();g.save()
  try{
   ;(v.a?slice:scene)(v,w,h);if(!guidesHidden())drawMeasure(v)
   if(v.a&&!guidesHidden()){modelOverlay(v);barOnScreen(v);drawPolygon(v);drawRings(v)}
  }finally{g.restore();g.setTransform(1,0,0,1,0,0)}
})
syncZoom()
if(fullPass){
 refreshImagePanel();updateScopeBar();drawGuides()
 _gridInputs.forEach((e,n)=>e.value=R[n%2][n>>1])
 $('output').textContent=R[1].map((x,i)=>x-R[0][i]).join(' × ')+' vox'
 $('#world').textContent=volume?.offsetXYZ?'Crop XYZ '+P.join(' ')+'   ·   Parent XYZ '+P.map((x,i)=>x+volume.offsetXYZ[i]).join(' '):'Parent voxel   '+P.join('   ')
 $('#local').textContent='ROI voxel   '+(P.every((n,i)=>n>=R[0][i]&&n<R[1][i])?P.map((n,i)=>n-R[0][i]).join('   '):'outside')
 $('#state').textContent=crop?'VIRTUAL CROP':''
 updatePanel()
}}
function remember(...args){return features.roi.remember(...args)}
function face(t,d,n){
 const [lo,hi]=viewBox()
 R[t][d]=t?clamp(n,R[0][d]+1,hi[d]):clamp(n,lo[d],R[1][d]-1)
}
function hit(...args){return features.roi.hit(...args)}
function resize(...args){return features.roi.resize(...args)}
function start(e,v){
if(drag)return
 if(painting&&v.a&&e.button===0){document.activeElement?.blur();startPaint(e,v);return}
 if(measuring&&!v.a&&e.button===1&&!e.shiftKey){
  listSelectionActive=false;lastPanel='measure';rowSelection.measure.clear();document.activeElement?.blur()
  measure3D(v,e);return
 }
if(!modOn){
 listSelectionActive=false
 lastPanel=measuring?'measure':'roi'
 rowSelection[lastPanel].clear()
 if(measuring)listSignature=''
 else updateROISelection()
}
if(modOn&&v.a&&e.button===0){
 e.preventDefault()
 v.c.setPointerCapture(e.pointerId)
 drag={model:true,pan:v.pan.slice(),x:e.offsetX,y:e.offsetY,id:e.pointerId}
 return
}
if(e.button===1&&(!measuring||!v.a)){
 e.preventDefault();v.c.setPointerCapture(e.pointerId)
 drag={pan:v.pan.slice(),x:e.offsetX,y:e.offsetY,id:e.pointerId}
 return
}
if(measuring&&v.a){if(document.activeElement?.matches('input'))document.activeElement.blur();beginMeasure(e,v);return}
if(e.button!==0)return
let x=e.offsetX,y=e.offsetY;v.c.setPointerCapture(e.pointerId);drag={id:e.pointerId,x,y,angle,b:copy(R)}
drag.point=P.slice();drag.vertical=e.shiftKey
drag.target=measuring||(!v.a&&e.altKey)?null:hit(v,x,y)
if(!v.a&&!drag.target){
 const f=!e.altKey&&planeHit(v,x,y)
 if(f){
  drag.plane=true;drag.axis=f.axis;drag.index=P[f.axis];drag.anchor=f.point
  v.hoverAxis=f.axis;v.c.style.cursor='grabbing';return
 }
 drag.orbit=true;drag.elevation=elevation;v.c.style.cursor='grabbing'
 return
}
if(draw&&v.a){
 R=copy(viewBox())
 if(v.a[2]===2&&items.length&&!zRange&&!draftBounds){
  const template=items[0].bounds
  R[0][2]=template[0][2];R[1][2]=template[1][2]
  if(P[2]<R[0][2]||P[2]>=R[1][2])P[2]=Math.floor((R[0][2]+R[1][2])/2)
 }
}
picked=crop||!!drag.target||insideROI(v,x,y)
if(drag.target||!v.a)render()
if(drag.target)return
if(v.a){drag.p=v.pos(x,y);if(!draw)move(e,v)}
}
function move(e,v){
 if(drag?.circle){if(drag.id===e.pointerId&&v.c.hasPointerCapture(e.pointerId))moveRing(e,v);return}
 if(drag?.plane){if(v.c.hasPointerCapture(e.pointerId))slidePlane(v,e);return}
 if(!drag&&!v.a&&v.faces?.length&&!ruler?.waiting&&!hit(v,e.offsetX,e.offsetY)){hoverPlane(v,e);return}
 if(drag?.paint){if(v.c.hasPointerCapture(e.pointerId))previewStroke(e,v);return}
 if(painting&&v.a&&!drag){brushCursor(v,e);v.c.style.cursor='crosshair';return}
 if(!drag&&measuring&&!v.a&&ruler?.space&&ruler.waiting){
  const point=depthPoint(v,e)
  if(point){if(point.some((x,i)=>x!==ruler.end[i])){ruler.end=point;render()}}
  else{ruler.end=ruler.start.slice();render();v.s.textContent='No visible sample'}
  return
 }
if(drag?.pan){
 if(v.c.hasPointerCapture(e.pointerId)){
  if(drag.model){
   if(!drag.moved&&Math.hypot(e.offsetX-drag.x,e.offsetY-drag.y)<3)return
   drag.moved=true
   if(modPinned)return
   v.followParticle=false;v.detail=false;v.manualDetail=true;v.c.style.cursor='grabbing'
  }
  v.pan=[drag.pan[0]+e.offsetX-drag.x,drag.pan[1]+e.offsetY-drag.y]
  const vi=views.indexOf(v);queueRender(vi>=0?(1<<vi):15)
 }
 return
}
if(measuring&&v.a){
 v.c.style.cursor=measureHit(v,e.offsetX,e.offsetY)?.cursor||'crosshair'
 if(samePlane(v)&&(ruler.waiting||(drag?.ruler&&v.c.hasPointerCapture(e.pointerId)))){
  changeMeasure(e,v);paintMeasure(v)
  const sceneView=views[2]
  if(sceneView.c.clientWidth){const {c,g}=sceneView;g.clearRect(0,0,c.width,c.height);g.save();scene(sceneView,c.width,c.height);drawMeasure(sceneView);g.restore()}
 }
 return
}
if(!drag){v.c.style.cursor=hit(v,e.offsetX,e.offsetY)?.cursor||(v.a?'crosshair':'grab');return}
if(!v.c.hasPointerCapture(e.pointerId))return
let x=e.offsetX,y=e.offsetY,{p,target}=drag
if(target){
 if(!drag.changed){if(Math.hypot(x-drag.x,y-drag.y)<2)return;remember();drag.changed=true}
 if(target.translate)moveBox(v,target,x-drag.x,y-drag.y)
 else resize(v,target,x-drag.x,y-drag.y)
 render();return
}
if(v.a){
 if(!draw){
  drag.crosshair=true
  updateCrosshair(v,x,y)
  if(!crossFrame)crossFrame=requestAnimationFrame(()=>{crossFrame=0;render()})
  return
 }
 if(!drag.made&&Math.hypot(x-drag.x,y-drag.y)<3)return
 drag.made=true
 const q=v.pos(x,y)
 v.a.slice(0,2).forEach((d,n)=>{
  const [lo,hi]=viewBox()
  R[0][d]=clamp(Math.min(q[n],p[n]),lo[d],hi[d]-1)
  R[1][d]=clamp(Math.max(q[n],p[n]),R[0][d]+1,hi[d])
  P[d]=Math.floor((R[0][d]+R[1][d])/2)
 })
}
else{
 if(!drag.moved&&Math.hypot(x-drag.x,y-drag.y)<3)return
 drag.moved=true
 angle=drag.angle+(x-drag.x)/145
 elevation=clamp(drag.elevation+(y-drag.y)/145,-Math.PI/2,Math.PI/2)
 queueRender(4);return
}
queueRender(15)}
for(let d=0;d<3;d++){$('#grid').insertAdjacentHTML('beforeend','<b>'+axes[d]+'</b>');for(let t=0;t<2;t++){let e=document.createElement('input');e.type='number';e.onchange=()=>{remember();face(t,d,Math.round(+e.value));render()};$('#grid').append(e)}}
const cycle=[0,1,3,2]
let pending=false,exporting=false,picked=false,removed=[],sequence=0
function roiName(...args){return features.roi.roiName(...args)}
function storeDraft(...args){return features.roi.storeDraft(...args)}
function saveNext(...args){return features.roi.saveNext(...args)}
function exitPicking(){
 if(pending&&document.activeElement.closest('#grid'))document.activeElement.blur()
 storeDraft()
 cancelROI();enabled=false;picked=false
 render()
}
function insideROI(...args){return features.roi.insideROI(...args)}
function removeROI(...args){return features.roi.removeROI(...args)}
// Compare edit stamps across the active tomogram, even after a tool or folder switch.
function latestUndo(...args){return features.history.latestUndo(...args)}
let items=[],current=-1,enabled=false,primary=0,selected=0
const visible=()=>enabled&&(!draw?pending||current>=0:!!drag?.made)
const metric=()=>volume?volume.spacing:[10,10,10]
const lengths=(box=R)=>box[1].map((n,i)=>n-box[0][i])

function distance(n,i){
 const a=metric()[i]
 return Science.distanceNm(n,a)
}
function sizeText(indices,box=R){
 const d=lengths(box)
 return [indices.map(i=>distance(d[i],i)).join(' × ')+' nm',indices.map(i=>d[i]).join(' × ')+' vox']
}
function selectView(i){
 selected=i;syncZoom()
 if(views[i].a){imageView=views[i];if(imageView.raw)refreshImagePanel()}
 if(painting)syncPaint()
 views.forEach((v,j)=>v.c.parentElement.classList.toggle('selected',j===i))
}
function arrangePlanes(i){
 primary=i
 views.forEach((v,n)=>v.c.parentElement.classList.toggle("primaryPlane",n===i))
 const order=[i,...cycle.filter(n=>n!==i)]
 order.forEach((j,k)=>views[j].c.parentElement.style.gridArea=k?k+' / 2 / '+(k+1)+' / 3':'1 / 1 / 4 / 2')
}
function promote(i){
 arrangePlanes(i)
 selectView(i);toggle(null)
}
function centerROI(...args){return features.roi.centerROI(...args)}
function activate(i){
 draftBounds=null
 if(crop&&!overlapsSlab(items[i].bounds)){
  $('#imageMessage').textContent='ROI outside slab · choose Full depth to open'
  return
 }
 $('#imageMessage').textContent=''
 if(!stackBusy)showTool('roiPanel')
 painting=false
 measuring=false;ruler=null
 pending=false;picked=true;const item=items[i];if(roiFolder!==item.folder){roiFolder=item.folder;roiAnchor=null;listItems()}current=i;R=item.bounds;historyROI=item.history
 draw=false;enabled=true
 if(crop)resetZoom()
 centerROI()
 if(oblique.on){const [lo,hi]=viewBox();oblique.pivot=P.map((n,k)=>clamp(n,lo[k],hi[k]-1));oblique.cursor=[0,0];oblique.offset=0}
 render()

}
function beginROI(...args){return features.roi.beginROI(...args)}
function cancelROI(...args){return features.roi.cancelROI(...args)}
function finish(e,v){
 if(!drag||drag.id!==e.pointerId)return
 if(drag.circle){moveRing(e,v,true);return}
 if(drag.paint){finishPaint(e,v);return}
 if(drag.plane){
  const d=drag
  if(e.type==='pointerup')slidePlane(v,e)
  if(e.type==='pointerup'&&!d.moved)P=d.anchor
  if(e.type==='pointercancel')P[d.axis]=d.index
  drag=null;v.c.style.cursor='move';render();return
 }
 if(drag.orbit){
  const d=drag;drag=null;v.c.style.cursor='grab'
  if(e.type==='pointerup'&&!d.moved&&Math.hypot(e.offsetX-d.x,e.offsetY-d.y)<3){
   const point=pickPlane(v,e.offsetX,e.offsetY)
   if(point){P=point;render()}
  }
  return
 }
 if(drag.crosshair){
  if(e.type==='pointerup')updateCrosshair(v,e.offsetX,e.offsetY)
  drag=null;render();return
 }
 if(drag.pan){
  const d=drag;drag=null
  if(d.model){
   v.c.style.cursor='crosshair'
   if(!d.moved&&e.type==='pointerup'&&Math.hypot(e.offsetX-d.x,e.offsetY-d.y)<3){
    modClick(e,v)
    if(!e.defaultPrevented){
     const q=v.pos(e.offsetX,e.offsetY),[lo,hi]=viewBox()
     v.a.slice(0,2).forEach((k,i)=>P[k]=clamp(q[i],lo[k],hi[k]-1))
     render()
    }
   }
  }
  return
 }
 if(drag.ruler){
  const before=drag.before
  if(e.type==='pointerup'){
   changeMeasure(e,v);drag=null;commitMeasure(before)
  }else{
   if(before)Object.assign(ruler,before)
   else ruler=null
   drag=null;render()
  }
  return
 }
 if(drag.made){
  if(e.type==='pointerup'){
   draw=false;pending=true;picked=true
   for(const d of v.a.slice(0,2))P[d]=Math.floor((R[0][d]+R[1][d])/2)
   render()
  }else{R=copy(full);drag=null;render()}
 }
 drag=null
}
function updatePanel(){
 $('#binVolume').disabled=!volume||$('#open').disabled||writing||exporting||capturing
 $('#slicer').disabled=!!(!oblique.on&&(draw||pending)||exporting)
 $('#slicer').title=draw||pending?'Finish ROI picking first':'Oblique slice · '+String.fromCharCode(92)
 const on=visible()
 $('#box').className=enabled?'on':''
 $('#box').setAttribute('aria-pressed',enabled)
 $('#box').textContent=enabled?'☑ ROI':'☐ ROI'
 $('#measure').className=measuring?'on':''
 $('#measure').setAttribute('aria-pressed',measuring)
 $('#roiPanel').hidden=!items.length&&!draw&&!pending&&roiFolders.length===1

 
 $('#create').textContent=draw||pending?'Exit picking':'+ Create ROI';$('#create').title=draw||pending?'Exit picking (Esc)':'Create ROI'
 $('#commit').hidden=!pending
 const focus=$('#focus')
 focus.disabled=!hasActiveROI()||!overlapsSlab(R)
 focus.title=hasActiveROI()&&!overlapsSlab(R)?'Outside active slab':'Virtual Crop'
 focus.classList.toggle('on',crop&&!focus.disabled)
 focus.setAttribute('aria-pressed',String(crop&&!focus.disabled))
 $('#exportMRC').disabled=$('#open').disabled||exporting||!volume||!picked||pending||draw||!on
 $('#batch').disabled=$('#open').disabled||exporting||!volume||!items.length||pending
 $('#batch').title=pending?'Save the draft with Enter first':!volume?'Open a real MRC volume':!items.length?'Save at least one ROI':'Export all saved regions and one coordinate file'
 $('#exportMRC').title=!volume?'Open a real MRC volume':pending?'Press Enter to save, then select an item':'Select a saved ROI'
 $('#state').textContent=painting?'SELECTION · ESC':measuring?'MEASURE · D':pending?'DRAFT':draw?'DRAW '+roiName(items.length):crop?'VIRTUAL CROP':''
 $('#create').className=draw||pending?'on':''
 $('#empty').hidden=roiRows().length>0&&!draw&&!pending
 $('#empty').textContent=pending?roiName(items.length):draw?'New ROI':'No regions'
 $('#details').hidden=!on||crop
 $('#details output').hidden=crop
 for(const id of ['#browse','#defaultPath'])$(id).disabled=exporting||writing||capturing
 $('#png').disabled=capturing||writing||exporting||!!(mainView().a&&barSpec(mainView()).error)
 $('#save').disabled=!items.length||exporting||writing
 if(writing||capturing){$('#exportMRC').disabled=true;$('#batch').disabled=true}
 const action=latestUndo()
 $('#undo').disabled=!action.type
 $('#undo').textContent=action.type==='deleted'?'↶ Restore ROI':action.type==='measure'&&measureUndo.at(-1).deleted?'↶ Restore measure':'↶ Undo'
 $('#nav').className=draw||measuring||painting?'':'on'

 const [nm,vox]=sizeText([0,1,2])
 $('output').textContent=nm+'\n'+vox

 const nChecked=roiSelected().length
 $('#batch').disabled=$('#open').disabled||exporting||writing||!volume||!nChecked||pending
 $('#batch').title=nChecked?'Export '+nChecked+' checked ROIs':'Check ROI rows to export'
 $('#save').disabled=!nChecked||writing||exporting
 displayMeasureItems()
 if(instanceScale!==metric().join()||instanceSource!==volume)queueInstances()
 if(!instanceQueued){
  for(const k of kinds){
   const m=activeInstance(k),row=$('#'+k+'Folders .instance[aria-current=true]')
   if(m!==displayedInstance[k]){queueInstances();break}
   if(row&&m&&!row.classList.contains("moving")&&!editingName){
    const value=k==='roi'?sizeText([0,1,2],m.bounds)[0]:measureText(m).split('↗ ').pop()
    const text=row.children[1].lastChild
    if(text.data!==value)text.data=value
   }
  }
 }
 if(capturing){for(const id of ['save','measureExport','batch'])$('#'+id).disabled=true}
 if(!on)$('#local').textContent=''
}
$('#commit').onclick=saveNext
$('#measure').onclick=()=>{if(draw||pending)exitPicking();measureMode(!measuring)}
$('#nav').onclick=()=>{showTool('');if(painting){paintMode(false);return}if(oblique.on){slicerMode(false);return}if(measuring){measureMode(false);return}if(draw||pending)exitPicking();else render()}
$('#create').onclick=()=>{if(draw||pending)exitPicking();else beginROI()}
$('#box').onclick=()=>{
 showTool(enabled?'':'roiPanel')
 measuring=false;ruler=null
 if(draw||pending)cancelROI()
 if(crop){crop=false;resetZoom()}
 picked=false;enabled=!enabled
 if(enabled&&current<0)beginROI()
 else{if(enabled&&current>=0)centerROI();render()}
}
function hasActiveROI(){
 return enabled&&picked&&!draw&&!pending&&!!items[current]&&items[current].bounds===R
}
$('#focus').onclick=()=>{
 if(!hasActiveROI()||!overlapsSlab(R))return
 if(!crop){
  crop=true
  activate(current)
 }else{
  crop=false;resetZoom();render()
 }
}
$('#undo').onclick=()=>{
 const {type,item:target}=latestUndo()
 if(!type)return
 if(type==='history'){
  const index=logbook.pos
  jump7(index-1)
  if(logbook.pos===index-1)Runtime.rememberRedo(items,sequence,()=>jump7(index))
  return
 }
 if(type==='spatial'){revertPaint();return}
 if(type==='preview'){finishMove(false);return}
 if(type==='point'){ruler=null;render();return}
 if(type==='draft'){beginROI();return}
 if(type==='manager'){managerUndo.pop().undo();refreshLists();return}
 if(type==='measure'){
  const action=measureUndo.at(-1),{m,before,deleted}=action
  const after=before?geometry(m):null,index=measures.indexOf(m)
  const length=measureUndo.length
  const group=deleted?measureUndo.filter(t=>t.stamp===action.stamp):[action]
  measuring=true;undoMeasure()
  Runtime.rememberRedo(items,sequence,()=>{
   if(measureUndo.length!==length-group.length)return
   if(deleted){
    for(const t of group){const i=measures.indexOf(t.m);if(i!==-1)measures.splice(i,1)}
    ruler=null
   }else if(before)Object.assign(m,after)
   else measures.splice(index,0,m)
   measureUndo.push(...group);listSignature=''
   if(!deleted)recallMeasure(m)
   else render()
  })
  return
 }
 if(type==='create'){
  const index=items.indexOf(target)
  Runtime.rememberRedo(items,sequence,()=>{items.splice(index,0,target);listItems();activate(index)})
  const active=items[current]
  items.splice(items.indexOf(target),1);rowSelection.roi.delete(target)
  current=items.indexOf(active)
  if(current<0&&!draw)resetROIView()
  refreshLists();return
 }
 if(type==='deleted'){
  const group=removed.filter(t=>t.stamp===removed.at(-1).stamp)
  Runtime.rememberRedo(items,sequence,()=>{
   for(const t of group){const i=items.indexOf(t.item);if(i!==-1)items.splice(i,1)}
   removed.push(...group);current=-1;resetROIView();refreshLists()
  })
  const {index,item,stamp}=removed.pop()
  items.splice(index,0,item)
  while(removed.at(-1)?.stamp===stamp){
   const t=removed.pop();items.splice(t.index,0,t.item)
  }
  listItems();activate(index);return
 }
 if(type==='geometry'){
  if(items[current]!==target||!picked||measuring||draw)activate(items.indexOf(target))
  historyROI=target.history
  const entry=historyROI.at(-1),bounds=copy(R),point=P.slice()
  Runtime.rememberRedo(items,sequence,()=>{
   target.history.push(entry);target.bounds=bounds;activate(items.indexOf(target));P=point;render()
  })
 }
 const prev=historyROI.pop()
 R=prev.box
 if(prev.point)P=prev.point
 if(target)target.bounds=R
 render()
}
$('#reset').onclick=()=>{resetZoom();measuring=false;ruler=null;cancelROI();P=D.map(n=>n>>1);if(crop)centerROI();angle=.61;elevation=.51;render()}

function source(){return volume?.name??'synthetic_TS_001'}
$('#save').onclick=()=>{
 const rows=roiSelected().map(({name,label,folder,bounds:[start,endExclusive]})=>({name,label,folder,start,endExclusive,parentStartXYZ:toParent(start),parentEndExclusiveXYZ:toParent(endExclusive),localToParentTranslation:toParent(start)}))
 if(!rows.length)return
 const data={source:source(),shapeXYZ:D,bin:volume?null:4,voxelSizeAngstrom:metric(),units:'zero-based voxels XYZ',...rows[0],count:rows.length,items:rows}
 if(chosen||local)return localCopy(source()+'.roi.json',new Blob([JSON.stringify(data,null,2)]),$('#report'),'ROI')
 let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)]))
 a.download=source()+'.roi.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
$('#restore').onclick=()=>$('#json').click()
$('#json').onchange=async e=>{
 const file=e.target.files[0];e.target.value='';if(!file)return
 try{
  const obj=JSON.parse(await file.text()),rows=obj.items??[obj]
  if(obj.source!==source()||JSON.stringify(obj.shapeXYZ)!==JSON.stringify(D)||!Array.isArray(rows)||!rows.length)throw Error()
  const added=rows.map(({start,endExclusive,label,folder='Common'},i)=>{
   if(!validFolder(folder))throw Error()
   if(![start,endExclusive].every(a=>Array.isArray(a)&&a.length===3&&a.every(Number.isInteger))||
      D.some((n,j)=>start[j]<0||endExclusive[j]>n||endExclusive[j]<=start[j]))throw Error()
   return {label:typeof label==="string"?label.slice(0,60):"",folder,checked:false,bounds:[start,endExclusive],history:[]}
  })
  for(const m of added)addPath(m.folder,roiFolders)
  const i=items.length;items=items.concat(added);listItems();activate(i)
 }catch{alert('Check the ROI file, volume name, dimensions and bounds.')}
}

function toggle(t){
 const target=t?.classList.contains('big')?null:t
 $('section').classList.toggle('max',!!target)
 document.querySelectorAll('article').forEach(a=>{
  a.classList.toggle('big',target===a);
  (a.querySelector('button.paneMaxBtn')||a.querySelector('button')).textContent=target===a?'Restore':'⛶';
 })
 render()
}
// Keep Tab within the current set of continuous controls, including reverse order.
appState.tools.shortcut('workspace',e=>{
 if(e.key!=='Tab'||e.ctrlKey||e.altKey||e.metaKey||e.target.closest('dialog,.editName,#densityTools,#spatialPanel,#layerGroup'))return
 e.preventDefault()
 const group=e.target.closest('#sliceRows,#adjust')
 if(!group||!e.target.matches('input[type=range],.level .number,#sliceRows input'))return
 const sliders=Array.from(group.querySelectorAll('input[type=range]:enabled')).filter(x=>x.getClientRects().length&&!x.closest('#densityTools,#spatialPanel'))
 if(!sliders.length)return
 const current=e.target.type==='range'?e.target:e.target.parentElement.querySelector('input[type=range]')
 const i=sliders.indexOf(current)
 if(i<0)return
 const next=sliders[(i+(e.shiftKey?-1:1)+sliders.length)%sliders.length]
 next.focus({preventScroll:true});next.scrollIntoView({block:'nearest'})
},true)
appState.tools.shortcut('navigation',e=>{
 if(polygonDraft&&!drag&&!e.target.matches('input,textarea')){
  if(e.key==='Escape'){e.preventDefault();polygonDraft=null;render();return}
  if(e.key==='Enter'){e.preventDefault();acceptPolygon();return}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){
   e.preventDefault();polygonDraft.points.pop();if(!polygonDraft.points.length)polygonDraft=null
   render();return
  }
 }
 if(painting&&e.key==='Escape'){
  e.preventDefault();if(drag?.paint)drag=null
  paintMode(false);return
 }
 if(editor.open||$('#question').open||drag)return
 if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.target.closest('input:not([type=range]),textarea,select,[contenteditable=true]')&&e.key.toLowerCase()==='m'){
  e.preventDefault()
  if(!e.repeat){
   if(draw||pending)exitPicking()
   if(measuring)measureMode(false)
   modelMode(!modOn)
  }
  return
 }
 if(!modOn&&!gallery.open&&!e.target.closest('dialog,textarea,input:not([type=range]):not([type=checkbox]),[contenteditable=true]')){
  if(Runtime.historyDirection(e)<0){
   e.preventDefault();if(!e.repeat)$('#undo').click();return
  }
  if(movePreview&&e.key==='Escape'){e.preventDefault();finishMove(false);return}
  if(movePreview&&e.key==='Delete'){e.preventDefault();return}
 }
 if(zoomKey(e))return
 if(!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&(e.code==='Backslash'||e.key===String.fromCharCode(92))&&!e.target.matches('textarea')){
  e.preventDefault();slicerMode(!oblique.on);return
 }
 if(oblique.on){
  if(axisKeys(e))return
  if(e.key==='Escape'&&!draw&&!pending&&!measuring){e.preventDefault();slicerMode(false);return}
  if(!['r','d','delete','escape','enter'].includes(e.key.toLowerCase())&&!((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'))return
 }
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'&&!e.target.matches('input,select,textarea')){
  e.preventDefault()
  if(lastPanel==='measure'&&!$('#measurePanel').hidden)markScope(!e.shiftKey)
  else selectROIs(!e.shiftKey)
  return
 }
 if(!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.target.matches('input:not([type=range]),select,textarea')&&!e.target.isContentEditable){
  const key=e.key.toLowerCase()
  if(key==='d'||key==='r'){
   e.preventDefault();if(e.repeat)return
   if(key==='d'){if(draw||pending)exitPicking();measureMode(!measuring)}
   else if(measuring&&(draw||pending))measureMode(false)
   else if(draw)exitPicking()
   else if(pending){picked=true;render()}
   else beginROI()
   return
  }
 }
 if(e.key==='Delete'&&!e.repeat&&!pending&&!draw&&!e.target.matches('input,select,textarea')&&listSelectionActive){e.preventDefault();deleteRows(lastPanel);return}
 if(measuring&&e.key==='Escape'){e.preventDefault();measureMode(false);return}
 if(measuring&&['Delete','Enter'].includes(e.key)&&!e.target.matches('input,select,textarea')){
  e.preventDefault();if(e.key==='Delete'&&!e.repeat)deleteMeasure();return
 }
 if(e.key==='Escape'){if(draw||pending){e.preventDefault();exitPicking()}else toggle(null);return}
 if(e.key==='Enter'&&(draw||pending)&&(!e.target.matches('input,select,textarea')||e.target.closest('#grid'))){
  e.preventDefault()
  if(!e.repeat&&pending){
   if(e.target.closest('#grid'))e.target.blur()
   saveNext()
  }
  return
 }
 if(e.target.matches('input,select,textarea')||e.target.isContentEditable)return
 if(e.key==='Delete'&&picked&&!draw&&!e.repeat){
  e.preventDefault();removeROI();return
 }
 if(e.ctrlKey&&['ArrowLeft','ArrowRight'].includes(e.key)){
  const order=$('section').classList.contains('tri')?cycle.slice(0,3):cycle
  e.preventDefault();promote(order[(order.indexOf(primary)+(e.key==='ArrowRight'?1:order.length-1))%order.length])
 }
})
const {chunk,voxel,binRow,binMRC,cropMRC,cropInfo}=Science
async function readMRC(file,progress,middle,maskSource){
 const provider=new Science.VolumeSource(file,Science)
 if(maskSource)return provider.getMask(maskSource,progress)
 if(middle)return provider.getPreview()
 return provider.getVolume(progress||(f=>$("#status").textContent="Reading "+Math.floor(100*f)+"% …"))
}
let levelRange,imageView=views[0],black,white,gamma,brightness,inverted
function setLevels(lo,hi,power=1){
 black=lo;white=hi;gamma=power
 syncSliders()
 $('#levelNote').textContent=''
}
function resetLevels(){
 const center=volume?.center??128,width=Math.max(volume?.width??255,Math.abs(center)*1e-12)
 levelRange=[Math.min(volume?.sampleMin??0,center-width*128/255),Math.max(volume?.sampleMax??255,center+width*127/255)]
 brightness=0
 setLevels(center-width*128/255,center+width*127/255)
 $('#bright').value=brightness=0
 $('#invert').checked=inverted=false
}
function syncSliders(){
 globalThis.Studio98?.link()
 const [lo,hi]=levelRange
 for(const [key,value] of Object.entries({black,white,gamma,bright:brightness??0})){
  const el=$('#'+key)
  if(key==='black'||key==='white'){
   el.min=Math.min(lo,black);el.max=Math.max(hi,white)
  }
  el.value=value
  el.title=String(value)
  const field=$('#'+key+'Read')
  field.title=String(value)
  if(document.activeElement!==field)field.value=+value.toPrecision(5)
 }
}
for(const key of ['black','white','gamma','bright']){
 const field=$('#'+key+'Read')
 field.onfocus=()=>{field.value=field.title;field.select()}
 field.onkeydown=e=>{
  e.stopPropagation()
  if(e.key==='Escape'){field.value=field.title;field.blur()}
  if(e.key==='Enter'){e.preventDefault();field.blur()}
 }
 field.onblur=()=>{
  const n=field.valueAsNumber
  let error=''
  if(!Number.isFinite(n))error='Enter a finite value.'
  else if(key==='black'||key==='white'){
   const lo=key==='black'?n:black,hi=key==='white'?n:white
   if(!(lo<hi&&Number.isFinite(hi-lo)))error='Black must be lower than White.'
   else {black=lo;white=hi}
  }else if(key==='gamma'){
   if(n<.1||n>10)error='Gamma must be between 0.1 and 10.'
   else gamma=n
  }else if(n < -150||n>150)error='Brightness must be between -150 and 150.'
  else brightness=n
  $('#levelNote').textContent=error
  syncSliders();render()
 }
}
function editLevels(e){
 $('#levelNote').textContent=''
 const gap=Math.min((levelRange[1]-levelRange[0])/65536,(white-black)/2)
 const n=e.target.valueAsNumber
 if(e.target.id==='black')black=Math.min(n,white-gap)
 if(e.target.id==='white')white=Math.max(n,black+gap)
 gamma=+$('#gamma').value
 brightness=+$('#bright').value;inverted=$('#invert').checked
 syncSliders();render()
}
for(const id of ['black','white','gamma','bright','invert'])$('#'+id).oninput=editLevels
$('#resetLevels').onclick=()=>{resetLevels();render()}

// Keep the original 128-centered linear mapping for the initial MRC window.
function grayFor(value){
 const t=clamp((value-black)/(white-black),0,1)
 const f=gamma===1?t:Math.pow(t,1/gamma)
 return clamp(brightness+255*(inverted?1-f:f),0,255)
}
function demoPlane(i,j,k){
 const m=document.createElement('canvas'),w=m.width=D[i],h=m.height=D[j]
 const g=m.getContext('2d'),im=g.createImageData(w,h)
 let r=353+P[k]
 for(let n=0;n<im.data.length;n+=4){
  r=(Math.imul(1664525,r)+1013904223)>>>0
  const f=146+((r>>>24)-128)*.48
  im.data[n]=im.data[n+1]=im.data[n+2]=f;im.data[n+3]=255
 }
 g.putImageData(im,0,0)
 for(const p of cells){
  const rr=p[3]**2-(p[k]-P[k]-.5)**2
  if(rr<=0)continue
  const radius=Math.sqrt(rr)
  g.beginPath();g.arc(p[i],h-p[j],radius,0,7);g.strokeStyle='rgba(15,20,25,.52)';g.lineWidth=5;g.stroke()
  g.fillStyle=p[3]>30?'#e0e6ee22':'#12141848';g.fill()
  if(radius>15){g.beginPath();g.arc(p[i],h-p[j],radius-5,0,7);g.stroke()}
 }
 const data=g.getImageData(0,0,w,h).data,raw=new Uint8Array(w*h)
 for(let n=0;n<raw.length;n++)raw[n]=data[4*n]
 return raw
}
function projectPlane(i,j,k,start,end,mode){
 if(!volume)return demoPlane(i,j,k)
 if(volume.streaming){
  const ax=k===2?'XY':k===1?'XZ':'YZ'
  const cached=volume._cache?.get(ax+'/'+start+'/0/Mean')||volume._lastPlane?.[k]
  return (cached&&cached.length===D[i]*D[j])?cached:new Float32Array(D[i]*D[j]).fill(volume.center||0)
 }
 const {stride:S,blocks,lut}=volume,raw=new Float32Array(D[i]*D[j])
 let p=0
 for(let y=D[j]-1;y>=0;y--){
  let base=y*S[j]+start*S[k]
  for(let x=0;x<D[i];x++,base+=S[i]){
   let result=mode==='Mean'?0:mode==='Min'?Infinity:-Infinity
   for(let z=start,index=base;z<end;z++,index+=S[k]){
    let value=blocks[index>>>23][index&(chunk-1)]
    if(lut)value=lut[value]
    result=mode==='Mean'?result+value:mode==='Min'?Math.min(result,value):Math.max(result,value)
   }
   raw[p++]=mode==='Mean'?result/(end-start):result
  }
 }
 return raw
}

// === Phase 2: Structured NavStore facade & centralized resetNavState() ===
const NavStore={
 get volume(){return volume},set volume(v){volume=v},
 get P(){return P},set P(v){P=v},
 get D(){return D},set D(v){D=v},
 get R(){return R},set R(v){R=v},
 get crop(){return crop},set crop(v){crop=v},
 get modOn(){return modOn},set modOn(v){modOn=v},
 get measuring(){return measuring},set measuring(v){measuring=v},
 get painting(){return painting},set painting(v){painting=v},
 get oblique(){return oblique},
 get views(){return views},
 get tone(){return {black,white,gamma,bright,invert}},
 queueRender,render,
};
window.NavStore=NavStore;
function resetNavState(loaded,handle,entry){
 if(_navRaf){cancelAnimationFrame(_navRaf);_navRaf=0;_navMask=0}
 if(typeof _histMemoKey!=='undefined'){_histMemoKey='';_histMemoRaw=null}
 if(typeof oblique!=='undefined'){
  oblique._obCtrl?.abort();oblique._obCtrl=null
  oblique._obInFlight=false;oblique._obPending=null;oblique._obKey=null;oblique.demo=null
 }
 movePreview=null;transfer=null
 if(typeof navServerRay!=='undefined'&&navServerRay){navServerRay.controller?.abort();navServerRay=null}
 _streamZProfKey=null
 if(typeof lastStream!=='undefined')lastStream=null
 if(!volume)$('#renderStyle').value='volume'
 for(const id of ['paintFade','dimOutside','rayOpacity'])$('#'+id).value=$('#'+id).defaultValue
 $('#paintTint').checked=$('#paintGate').checked=true
 $('#invert3D').checked=false;$('#rayPolarity').selectedIndex=0
 logbook=null;currentImage=null;imageStack=[];profile=null;zRange=null;slabIndex=-1;returnScope=draftBounds=null
 volume=loaded;volume.handle=handle;resetDensity();showVoxel()
 folded.clear();listSelectionActive=false;lastPanel='roi';objectSelected=false;modVertex=null
 $('#mode').value='Mean'
 $('#binStatus').textContent='';$('#binFactor').max=Math.min(...volume.shape)
}
