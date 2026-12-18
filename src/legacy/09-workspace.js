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
 $('#box').textContent=enabled?'☑ ROI · R':'☐ ROI · R'
 $('#measure').className=measuring?'on':''
 $('#measure').setAttribute('aria-pressed',measuring)
 $('#roiPanel').hidden=!items.length&&!draw&&!pending&&roiFolders.length===1

 
 $('#create').textContent=draw||pending?'Exit picking · Esc':'+ Create ROI'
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
 $('#state').textContent=painting?'SELECTION · ESC':measuring?'MEASURE · D':pending?'DRAFT':draw?'DRAW '+roiName(items.length):crop?'VIRTUAL CROP':'PARENT VOLUME'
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
 else render()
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
  a.classList.toggle('big',target===a)
  a.querySelector('button').textContent=target===a?'Restore':'⛶'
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
function imageFor(v,i,j,k){
 const [l,u]=viewBox(),half=clamp(Math.floor(+$('#depth').value/2),0,50)
 const start=Math.max(l[k],P[k]-half),end=Math.min(u[k],P[k]+half+1)
 const mode=$('#mode').value,key=[start,end,mode,zRange?.start,zRange?.end].join()
 if(!v.raw||key!==v.planeKey){
  v.raw=projectPlane(i,j,k,start,end,mode)
  v.planeKey=key;v.histogram=null;v.realKey=null
 }
 return mappedPlane(v,D[i],D[j])
}
let activeFilter=null
const filterFields={
 low:[['Cutoff (cyc/px)',.18,.02,.49,.01]],
 high:[['Cutoff (cyc/px)',.06,.02,.49,.01]],
 band:[['Low (cyc/px)',.05,.02,.48,.01],['High (cyc/px)',.22,.03,.49,.01]],
 gaussian:[['Sigma (px)',.8,.2,6,.1]],
 wiener:[['Window (px)',5,3,15,2],['Strength (%)',70,0,100,5]]
}
const filterMode=$('#filterMode')
const frequencyMode=()=>['low','high','band'].includes(filterMode.value)
const calibrated=()=>metric().every(Science.validSpacing)
function filterSteps(v){
 const s=metric()
 if(v!==oblique)return v.a.slice(0,2).map(i=>s[i])
 return [v.right,v.up].map((basis,i)=>Math.hypot(...basis.map((x,k)=>x*s[k]))*(i?v.h/v.H:v.w/v.W))
}
function filterControls(){
 $('#filterError').textContent=''
 $('#filterParams').replaceChildren(...filterFields[filterMode.value].map(([caption,value,min,max,step])=>{
  const label=document.createElement('label'),input=document.createElement('input')
  if(frequencyMode()&&calibrated()){
   const pixel=Math.min(...metric())
   caption=(filterMode.value==='band'?(caption.startsWith('Low')?'High-pass':'Low-pass'):'Resolution')+' (Å)'
   value=Number((pixel/value).toPrecision(5));min=2*pixel;max=1e9;step='any'
  }
  label.textContent=caption
  Object.assign(input,{type:'number',min,max,step,value})
  label.append(input);return label
 }))
}
filterMode.onchange=filterControls;filterControls()
function setFilter(config){
 activeFilter=config?{...config,bounds:copy(viewBox())}:null
 $('#filterState').textContent=config?filterMode.selectedOptions[0].text:''
 $('#filterError').textContent=''
 for(const v of [...views,oblique]){v.processed=null;v.realKey=null}
 render()
}
$('#clearFilter').onclick=()=>setFilter(null)
$('#runFilter').onclick=()=>{
 const inputs=Array.from(document.querySelectorAll('#filterParams input'))
 for(const input of inputs)if(!Number.isFinite(input.valueAsNumber)||!input.validity.valid){
  $('#filterError').textContent='Range '+input.min+'–'+input.max+' · Step '+input.step;input.focus();return
 }
 const [a,b]=inputs.map(i=>i.valueAsNumber),mode=filterMode.value
 const angstrom=frequencyMode()&&calibrated()
 if(mode==='band'&&(angstrom?a<=b:a>=b)){
  $('#filterError').textContent=angstrom?'High-pass Å > Low-pass Å':'Low must be below High';return
 }
 setFilter({mode,a,b,angstrom})
}
// Estimate relative noise from a robust intensity span and adjacent differences.
// This is a display heuristic, not a measurement of physical resolution.
$('#autoFilter').onclick=()=>{
 const v=oblique.on?oblique:imageView
 if(!v?.raw){$('#filterError').textContent='No slice';return}
 const {bins,count,min,max}=sliceStats(v)
 const quantile=q=>{
  let total=0
  for(let i=0;i<bins.length;i++)if((total+=bins[i])>=count*q)return min+i*(max-min)/255
  return max
 }
 const span=quantile(.95)-quantile(.05)||max-min
 if(!count||!(span>0)){$('#filterError').textContent='No intensity variation';return}
 const width=v===oblique?v.W:D[v.a[0]],height=v.raw.length/width
 const [i,j]=v.a,[lo,hi]=v!==oblique?viewBox():[[0,0],[width,height]]
 const x0=v!==oblique&&(crop||zRange)?lo[i]:0,x1=v!==oblique&&(crop||zRange)?hi[i]:width
 const y0=v!==oblique&&(crop||zRange)?height-hi[j]:0,y1=v!==oblique&&(crop||zRange)?height-lo[j]:height
 const stride=Math.max(1,Math.ceil(Math.sqrt(count/60000))),diff=[]
 for(let y=y0;y<y1;y+=stride)for(let x=x0;x<x1;x+=stride){
  const n=y*width+x,c=v.raw[n]
  if(x+1<x1&&Number.isFinite(c-v.raw[n+1]))diff.push(Math.abs(c-v.raw[n+1]))
  if(y+1<y1&&Number.isFinite(c-v.raw[n+width]))diff.push(Math.abs(c-v.raw[n+width]))
 }
 diff.sort((a,b)=>a-b)
 const noise=clamp((diff[diff.length>>1]||0)*3.5/span,0,1)
 const low=.34-.2*noise,high=.025+.035*noise
 const values={low:[low],high:[high],band:[high,low],gaussian:[.4+.9*noise],wiener:[3+2*Math.round(3*noise),25+5*Math.round(13*noise)]}[filterMode.value]
 document.querySelectorAll('#filterParams input').forEach((el,k)=>{
  el.value=frequencyMode()&&calibrated()?Number((Math.min(...filterSteps(v))/values[k]).toPrecision(5)):Number(values[k].toFixed(filterMode.value==='gaussian'?1:2))
 })
 $('#runFilter').click()

}
// Normalized separable Gaussian or Hann-windowed sinc, with reflected boundaries.
function lowPlane(src,w,h,params,gaussian=false){
 const [px,py]=Array.isArray(params)?params:[params,params]
 const radiusFor=f=>gaussian?Math.ceil(3*f):Math.min(192,Math.max(24,Math.ceil(1.5/f)))
 const out=new Float32Array(src.length),line=new Float64Array(Math.max(w,h)+2*Math.max(radiusFor(px),radiusFor(py)))
 function pass(input,length,rows,stride,step,param){
  if(!gaussian&&param>=.5){if(input!==out)out.set(input);return}
  const radius=radiusFor(param)
  const kernel=new Float64Array(radius+1)
  let sum=0
  for(let i=0;i<=radius;i++){
   const x=Math.PI*i
   kernel[i]=gaussian?Math.exp(-.5*(i/param)**2):i?Math.sin(2*param*x)/x*(.5+.5*Math.cos(x/(radius+1))):2*param
   sum+=kernel[i]*(i?2:1)
  }
  for(let i=0;i<=radius;i++)kernel[i]/=sum
  for(let r=0;r<rows;r++){
   const base=r*step
   for(let x=0;x<length;x++)line[x+radius]=input[base+x*stride]
   for(let k=1;k<=radius;k++){
    line[radius-k]=line[radius+k-1]
    line[radius+length+k-1]=line[radius+length-k]
   }
   for(let x=0;x<length;x++){
    const center=x+radius
    let y=kernel[0]*line[center]
    for(let k=1;k<=radius;k++)y+=kernel[k]*(line[center-k]+line[center+k])
    out[base+x*stride]=y
   }
  }
 }
 pass(src,w,h,1,w,px);pass(out,h,w,w,1,py)
 return out
}
// Adaptive local Wiener estimate using sliding column moments.
