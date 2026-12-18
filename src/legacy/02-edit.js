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

function recallMeasure(m){
 if(!m)return
 if(draw||pending)exitPicking()
 if(oblique.on&&!m.sliceFrame)slicerMode(false)
 showTool('measurePanel')
 if(folder!==m.folder){folder=m.folder;anchor=null}
 const region=items.findIndex(item=>JSON.stringify(item.bounds)===JSON.stringify(m.region))
 if(!draw&&!pending){
  if(region>=0){roiFolder=items[region].folder;listItems();current=region;R=items[region].bounds;historyROI=items[region].history;crop=true}
  else crop=false
  if(crop){enabled=true;picked=true;resetZoom()}
 }
 measuring=true;ruler=m
 P=m.location.slice()
 if(m.sliceFrame){
  if(!oblique.on)slicerMode(true)
  if(!oblique.on)return
  measuring=true;ruler=m
  const f=m.sliceFrame
  Object.assign(oblique,{pivot:f.center.slice(),angles:f.angles.slice(),offset:0,cursor:[0,0],pan:[0,0],zoom:null})
  $('#slImg').value=m.thickness;$('#slMode').value=m.mode
  showTool('measurePanel');render();return
 }
 $('#depth').value=m.thickness;$('#mode').value=m.mode
 promote(views.indexOf(m.v))

}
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
function deleteMeasure(){
 const i=measures.indexOf(ruler)
 if(i!==-1){
  measureUndo.push({deleted:true,m:ruler,i,stamp:++sequence})
  measures.splice(i,1)
 }
 ruler=null;listSignature='';render()
}
function undoMeasure(){
 const action=measureUndo.pop()
 if(!action)return
 const {m,i,before,deleted}=action
 if(deleted){
  measures.splice(i,0,m)
  while(action.stamp&&measureUndo.at(-1)?.stamp===action.stamp){
   const t=measureUndo.pop();measures.splice(t.i,0,t.m)
  }
 }
 else if(before)Object.assign(m,before)
 else {measures.splice(measures.indexOf(m),1);ruler=null;listSignature='';render();return}
 listSignature='';recallMeasure(m)
}
function measureHit(v,px,py){
 if(!samePlane(v)||ruler.waiting)return null
 const {x,y,l,u}=v.transform,[i,j]=v.a
 if([ruler.start,ruler.end].some(([a,b])=>a<l[i]||a>u[i]||b<l[j]||b>u[j]))return null
 const points=[ruler.start,ruler.end].map(([a,b])=>[x(a),y(b)])
 const [[a,b],[c,d]]=points
 if(!ruler.box){
  const radius=Math.min(8,Math.hypot(c-a,d-b)*.28)
  const end=points.findIndex(([x,y])=>Math.hypot(px-x,py-y)<=radius)
  if(end>=0)return {end,cursor:'grab'}
  const t=clamp(((px-a)*(c-a)+(py-b)*(d-b))/((c-a)**2+(d-b)**2),0,1)
  if(Math.hypot(px-a-t*(c-a),py-b-t*(d-b))<6)return {move:true,cursor:'move'}
  return null
 }
 if(px<Math.min(a,c)-7||px>Math.max(a,c)+7||py<Math.min(b,d)-7||py>Math.max(b,d)+7)return null
 const edges=[px,py].map((p,k)=>{
  const first=points[0][k],last=points[1][k],d0=Math.abs(p-first),d1=Math.abs(p-last)
  if(Math.min(d0,d1)<=Math.min(7,Math.abs(last-first)*.26)||(p-first)*(p-last)>0)return d0<=d1?0:1
  return -1
 })
 const [ex,ey]=edges
 if(ex<0&&ey<0)return {move:true,cursor:'move'}
 return {edges,cursor:ex<0?'ns-resize':ey<0?'ew-resize':(points[ex][0]-points[1-ex][0])*(points[ey][1]-points[1-ey][1])>0?'nwse-resize':'nesw-resize'}
}
function changeMeasure(e,v){
 const p=measurePoint(e,v,true)
 if(!drag?.edit){ruler.end=p;return}
 const {edit,before,anchor}=drag
 const pts=[before.start.slice(),before.end.slice()],{l,u}=v.transform
 for(let k=0;k<2;k++){
  const d=v.a[k],a=pts[0][k],b=pts[1][k]
  const delta=p[k]-anchor[k]
  if(edit.move){
   const offset=clamp(delta,l[d]-Math.min(a,b),u[d]-Math.max(a,b))
   pts[0][k]+=offset;pts[1][k]+=offset
  }else{
   const index=edit.end??edit.edges[k]
   if(index>=0)pts[index][k]=clamp(pts[index][k]+delta,l[d],u[d])
  }
 }
 ;[ruler.start,ruler.end]=pts
}
function commitMeasure(before){
 const dx=Math.abs(ruler.end[0]-ruler.start[0]),dy=Math.abs(ruler.end[1]-ruler.start[1])
 const valid=(ruler.sliceFrame&&ruler.box?Math.min(...sliceExtents(ruler).map(Math.abs)):ruler.box?Math.min(dx,dy):Math.hypot(dx,dy,ruler.space?ruler.end[2]-ruler.start[2]:0))>1e-6
 if(!valid){
  if(before)Object.assign(ruler,before)
  else ruler=null
 }else if(before){
  if(JSON.stringify(before)!==JSON.stringify(geometry(ruler)))measureUndo.push({m:ruler,before,stamp:++sequence})
 }else{
  measures.push(ruler);measureUndo.push({m:ruler,stamp:++sequence})
 }
 listSignature='';render()
 if(!before&&valid)revealInstance('measure',ruler)
}
function beginMeasure(e,v){
 if(e.button!==0&&e.button!==1)return
 e.preventDefault()
 const edit=e.button===0?measureHit(v,e.offsetX,e.offsetY):null
 const p=measurePoint(e,v,!!edit)
 if(!p)return
 if(e.button===1&&samePlane(v)&&ruler.waiting){
  ruler.end=p;ruler.waiting=false;commitMeasure();return
 }
 if(!edit)ruler={folder,checked:false,v,start:p,end:p.slice(),depth:P[v.a[2]],box:e.button===0,waiting:e.button===1,
   location:P.slice(),region:crop?copy(R):null,bounds:copy(viewBox()),mode:$('#mode').value,thickness:+$('#depth').value}
 if(e.button===0){
  drag={id:e.pointerId,ruler:true,edit,anchor:p,before:edit?geometry(ruler):null}
  v.c.setPointerCapture(e.pointerId)
 }
 render()
}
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
function drawMeasure(v){
 if(measuring&&ruler&&(!v.a||ruler.space)){projectMeasure(v);return}
 if(!measuring||!v.a||!samePlane(v))return
 const {g,c,transform:{x,y,l,u},a:[i,j]}=v
 const {start:[a,b],end:[d,e],box,waiting}=ruler
 if([a,d].some(n=>n<l[i]||n>u[i])||[b,e].some(n=>n<l[j]||n>u[j]))return
 const x1=x(a),x2=x(d),y1=y(b),y2=y(e),left=Math.min(x1,x2),top=Math.min(y1,y2)
 const caption=measureText(ruler)
 v.readout=caption
 g.save();g.lineWidth=2;g.strokeStyle='#fa83ed';g.fillStyle='#fa83ed'
 g.shadowColor='#181022';g.shadowBlur=3
 if(box){
  g.fillStyle='#f77ee31c';g.fillRect(x1,y1,x2-x1,y2-y1)
  g.strokeRect(x1,y1,x2-x1,y2-y1)
 }
 if(box||waiting)g.setLineDash([5,4])
 g.beginPath();g.moveTo(x1,y1);g.lineTo(x2,y2);g.stroke()
 g.setLineDash([]);g.fillStyle='#ffabf3'
 for(const [px,py] of (box?[[x1,y1],[x1,y2],[x2,y1],[x2,y2]]:[[x1,y1],[x2,y2]])){g.beginPath();g.arc(px,py,4,0,Math.PI*2);g.fill()}
 g.shadowBlur=0;g.font='bold 12px Consolas, monospace'
 const width=g.measureText(caption).width+14
 const tx=clamp(box?left:(x1+x2-width)/2,3,c.width-width-3)
 const ty=clamp(box?(top>=27?top-25:top+6):(y1+y2)/2-25,3,c.height-23)
 g.fillStyle='#28152cf5';g.fillRect(tx,ty,width,20)
 g.fillStyle='#ffb0f4';g.fillText(caption,tx+7,ty+14)
 g.restore()
}

const rand=()=> (seed=seed*16807%2147483647)/2147483647
const cells=[[485,462,240,180],[745,768,283,132],[173,214,195,124],...Array.from({length:440},()=>[rand()*1024,rand()*1024,rand()*512,6+rand()*18])]
const views=[[0,1,2],[0,2,1],null,[1,2,0]].map((a,i)=>{
let t=document.createElement('article');t.innerHTML='<div class="bar"><b>'+['XY','XZ','3D','YZ'][i]+'</b><span></span></div><canvas></canvas>'; $('section').append(t)
let btn=document.createElement('button')
btn.textContent='⛶';btn.title='Maximize / restore (double-click title bar)'
t.firstChild.append(btn)
if(!a){
 t.classList.add('sceneView')
 btn.insertAdjacentHTML('beforebegin','<select id="renderStyle" aria-label="3D style"><option value="volume">Volume</option><option value="planes">Orthoslices</option></select><label title="Invert 3D grayscale only"><input type="checkbox" id="invert3D">Invert</label>')
 $('#invert3D').onchange=e=>{e.target.blur();render()}
}
if(i===0){
 const slider=document.createElement('input')
 slider.id='xyZ';slider.type='range';slider.step=1;slider.setAttribute('aria-label','XY Z slice')
 t.firstChild.insertBefore(slider,t.firstChild.querySelector('span'))
}
btn.onclick=()=>toggle(t);t.firstChild.ondblclick=e=>{if(!e.target.closest('button,label,select,input'))toggle(t)}
let c=t.querySelector('canvas'),v={a,c,g:c.getContext('2d'),s:t.querySelector('span')}
c.onpointerdown=e=>start(e,v);c.ondblclick=e=>{if(polygonDraft?.view===v){e.preventDefault();acceptPolygon()}};c.onpointermove=e=>move(e,v);c.onpointerup=c.onpointercancel=c.onlostpointercapture=e=>finish(e,v)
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
  v.zoom=after;render();return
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
const cx=Math.floor(x(P[i]+.5))+.5,cy=Math.floor(y(P[j]+.5))+.5
g.strokeStyle='#71ffe7';g.lineWidth=1;g.beginPath()
g.moveTo(cx,0);g.lineTo(cx,h);g.moveTo(0,cy);g.lineTo(w,cy);g.stroke()
v.rect=null
if(crop||!visible()||P[k]<R[0][k]||P[k]>=R[1][k]){g.restore();return}
g.strokeStyle=picked?'#ffb360':'#b8c6d2';g.lineWidth=picked?2:1;let rect=[x(R[0][i]),y(R[1][j]),(R[1][i]-R[0][i])*s,(R[1][j]-R[0][j])*s];g.strokeRect(...rect);g.fillStyle='#ffaf5618';g.fillRect(...rect);g.restore()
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
