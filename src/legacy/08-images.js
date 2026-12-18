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
function jump7(i){
 const h=logbook,entry=h?.entries[i]
 if(!entry||drag||pending||draw||exporting||switching||i===h.pos)return
 rewinding=true
 const keep=painting,manual=segActive
 try{
  h.pos=i
  imageStack=entry.rows.map(snapshot7)
  const row=imageStack.find(r=>r.uid===entry.uid)
  drawStack();useImage(row,false)
  painting=keep&&!!activeLayer
  segActive=manual&&painting
  refreshHistory();render()
 }finally{rewinding=false}
}
function historyKey(e){
 if(!(e.ctrlKey||e.metaKey)||e.altKey||modOn||drag||e.target.closest('dialog,textarea,input:not([type=range]),[contenteditable=true]'))return
 const key=e.key.toLowerCase()
 if(key==='y'||key==='z'&&e.shiftKey){e.stopImmediatePropagation();e.preventDefault();if(logbook)jump7(logbook.pos+1)}
}
window.addEventListener('keydown',historyKey,true)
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

function showTool(id){
 for(const el of document.querySelectorAll('aside details:not(#adjust)'))el.open=el.id===id
 $('#adjust').open=$('#pinImage').checked||!id
}
for(const panel of document.querySelectorAll('aside details:not(#adjust)')){
 panel.querySelector('summary').addEventListener('click',e=>{
  e.preventDefault();showTool(panel.open?'':panel.id)
 })
}
$('#adjust>summary').onclick=e=>{e.preventDefault();showTool('')}

function render(){
if(workspaceMode()!==workspaceKey)applyLayout()
$('#modeBadge').textContent=modeText()
syncSlabs();trackImage()
densityControls()
syncPaint()
if(crossFrame){cancelAnimationFrame(crossFrame);crossFrame=0}
if(oblique.on){
 document.querySelectorAll('#grid input').forEach((e,n)=>e.value=R[n%2][n>>1])
 updatePanel();finishSlice();return
}
syncPlanes()
if(crop||zRange||draftBounds){
 const [l,h]=viewBox()
 P=P.map((n,i)=>clamp(n,l[i],h[i]-1))
}
views.forEach(v=>{
 const {c,g}=v,w=c.clientWidth,h=c.clientHeight
 if(!w||!h)return
 if(c.width!==w)c.width=w
 if(c.height!==h)c.height=h
 g.clearRect(0,0,w,h);g.beginPath();g.save()
 ;(v.a?slice:scene)(v,w,h);drawMeasure(v)
 if(v.a){modelOverlay(v);barOnScreen(v);drawPolygon(v);drawRings(v)}
 g.restore()
})
syncZoom();refreshImagePanel();updateScopeBar();drawGuides()
document.querySelectorAll('#grid input').forEach((e,n)=>e.value=R[n%2][n>>1])
$('output').textContent=R[1].map((x,i)=>x-R[0][i]).join(' × ')+' vox'
$('#world').textContent=volume?.offsetXYZ?'Crop XYZ '+P.join(' ')+'   ·   Parent XYZ '+P.map((x,i)=>x+volume.offsetXYZ[i]).join(' '):'Parent voxel   '+P.join('   ')
$('#local').textContent='ROI voxel   '+(P.every((n,i)=>n>=R[0][i]&&n<R[1][i])?P.map((n,i)=>n-R[0][i]).join('   '):'outside')
$('#state').textContent=crop?'VIRTUAL CROP':'PARENT VOLUME'
updatePanel()}
function remember(){historyROI.push({box:copy(R),stamp:++sequence,point:drag?.target?.translate?P.slice():null})}
function face(t,d,n){
 const [lo,hi]=viewBox()
 R[t][d]=t?clamp(n,R[0][d]+1,hi[d]):clamp(n,lo[d],R[1][d]-1)
}
function hit(v,x,y){
 if(crop||!visible()||draw||(v.a&&!v.rect))return
 if(v.a){
  if(crop)return
  const [l,t,w,h]=v.rect
  if(x<l-7||x>l+w+7||y<t-7||y>t+h+7)return
  const faces=[]
  if(Math.min(Math.abs(x-l),Math.abs(x-l-w))<=Math.min(7,w*.26)||x<l||x>l+w)faces.push([v.a[0],+(x>l+w/2)])
  if(Math.min(Math.abs(y-t),Math.abs(y-t-h))<=Math.min(7,h*.26)||y<t||y>t+h)faces.push([v.a[1],+(y<t+h/2)])
  if(faces.length)return {faces,scale:v.scale,cursor:faces.length===2?(faces[0][1]===faces[1][1]?'nesw-resize':'nwse-resize'):faces[0][0]===v.a[0]?'ew-resize':'ns-resize'}
  if(insideROI(v,x,y))return {translate:true,scale:v.scale,cursor:'move'}
 }else{
  if(!v.handles?.length)return
  const cx=(v.handles[0].x+v.handles[1].x)/2,cy=(v.handles[0].y+v.handles[1].y)/2
  if(Math.hypot(x-cx,y-cy)<5)return {translate:true,basis:v.basis,cursor:'move'}
  const dot=v.handles.find(h=>Math.hypot(x-h.x,y-h.y)<9)
  if(dot)return {dot,cursor:'grab'}
  let best=7,result
  for(const {p,q,faces} of v.edges){
   const a=q[0]-p[0],b=q[1]-p[1],u=clamp(((x-p[0])*a+(y-p[1])*b)/(a*a+b*b),0,1)
   const dist=Math.hypot(x-p[0]-a*u,y-p[1]-b*u)
   if(dist<best){best=dist;result={faces,basis:v.basis,cursor:'move'}}
  }
  return result||(insideROI(v,x,y)&&!planeHit(v,x,y)?{translate:true,basis:v.basis,cursor:'move'}:null)
 }
}
function resize(v,target,x,y){
 const {faces,basis,scale,dot}=target
 const set=([d,t],delta)=>face(t,d,Math.round(drag.b[t][d]+delta))
 if(dot){const {a,b,d,t}=dot;if(a*a+b*b<1e-10)return;set([d,t],(x*a+y*b)/(a*a+b*b));return}
 if(v.a){for(const f of faces)set(f,(f[0]===v.a[0]?x:-y)/scale);return}
 const [[a,b],[c,d]]=faces.map(([i])=>basis[i])
 const det=a*d-b*c
 if(Math.abs(det)<.12*Math.hypot(a,b)*Math.hypot(c,d)){
  const f=Math.hypot(a,b)>Math.hypot(c,d)?faces[0]:faces[1]
  const [u,w]=basis[f[0]];set(f,(x*u+y*w)/(u*u+w*w));return
 }
 set(faces[0],(x*d-y*c)/det);set(faces[1],(a*y-b*x)/det)
}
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
  render()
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
 })
}
else{
 if(!drag.moved&&Math.hypot(x-drag.x,y-drag.y)<3)return
 drag.moved=true
 angle=drag.angle+(x-drag.x)/145
 elevation=clamp(drag.elevation+(y-drag.y)/145,-Math.PI/2,Math.PI/2)
}
render()}
for(let d=0;d<3;d++){$('#grid').insertAdjacentHTML('beforeend','<b>'+axes[d]+'</b>');for(let t=0;t<2;t++){let e=document.createElement('input');e.type='number';e.onchange=()=>{remember();face(t,d,Math.round(+e.value));render()};$('#grid').append(e)}}
const cycle=[0,1,3,2]
let pending=false,exporting=false,picked=false,removed=[],sequence=0
function roiName(i){return 'ROI '+String(i+1).padStart(3,'0')}
function storeDraft(){
 if(!pending)return
 items.push({folder:roiFolder,checked:false,bounds:R,history:historyROI,created:++sequence})
 current=items.length-1
 listItems()
 revealInstance('roi',items[current])
}
function saveNext(){
 if(!pending)return
 storeDraft();beginROI()
}
function exitPicking(){
 if(pending&&document.activeElement.closest('#grid'))document.activeElement.blur()
 storeDraft()
 cancelROI();enabled=false;picked=false
 render()
}
function insideROI(v,x,y){
 if(!visible()||draw||!overlapsSlab(R))return false
 if(v.a){
  if(!v.rect)return false
  const [l,t,w,h]=v.rect
  return x>=l&&x<=l+w&&y>=t&&y<=t+h
 }
 // A projected box is the intersection of strips parallel to its three edge directions.
 return v.basis.every(([a,b])=>{
  const offsets=v.edges.flatMap(({p,q})=>[p,q]).map(([u,w])=>a*(w-y)-b*(u-x))
  return Math.min(...offsets)<=0&&Math.max(...offsets)>=0
 })
}
function removeROI(){
 if(pending){beginROI();return}
 if(!picked||!visible()||draw||current<0)return
 const [item]=items.splice(current,1)
 removed.push({item,index:current,stamp:++sequence})
 current=items.findIndex(m=>m.folder===roiFolder)
 picked=false;crop=false;enabled=current>=0
 cancelROI();listItems();render()
}
// Compare edit stamps across the active tomogram, even after a tool or folder switch.
function latestUndo(){
 if(movePreview)return {type:'preview'}
 if(measuring&&ruler?.waiting)return {type:'point'}
 if(pending)return {type:historyROI.length?'draftEdit':'draft'}
 let latest={stamp:0}
 function consider(type,stamp,item){
  if(stamp>latest.stamp)latest={type,stamp,item}
 }
 consider('manager',managerUndo.at(-1)?.stamp)
 if(logbook?.pos>0)consider('history',logbook.entries[logbook.pos].stamp)
 consider('spatial',paintUndo.at(-1)?.stamp)
 consider('measure',measureUndo.at(-1)?.stamp)
 consider('deleted',removed.at(-1)?.stamp)
 for(const m of items){
  consider('create',m.created,m)
  consider('geometry',m.history.at(-1)?.stamp,m)
 }
 return latest
}
let items=[],current=-1,enabled=false,primary=0,selected=0
const visible=()=>enabled&&(!draw?pending||current>=0:!!drag?.made)
const metric=()=>volume?volume.spacing:[10,10,10]
const lengths=(box=R)=>box[1].map((n,i)=>n-box[0][i])
