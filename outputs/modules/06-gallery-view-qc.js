function paintView(){
 viewFrame=0
 const s=tomos[browsing]?.stack
 if(!gallery.open||!s)return
 $('#rvCursor').hidden=true;$('#rvGuide').hidden=true;guideEdges=[]
 qualityControls()
 viewXY.style.opacity=''
 if(viewXY.frameMode!==viewMode)viewXY.frameStack=null
 const projection=viewMode===3
 $('#rvMag').textContent=+reviewZoom().toFixed(2)+'×'
 $('#rvVol').hidden=!projection
 if($('#rv3dInvert')){$('#rv3dInvert').hidden=!projection;$('#rv3dInvert').setAttribute('aria-pressed',String(!!volumeOptions().invert))}
 if(projection)for(const [key,value] of Object.entries(volumeOptions())){
  if(['low','high','opacity','invert'].includes(key))$('#vol'+key)[key==='invert'?'checked':'value']=value
 }
 depthBar.hidden=projection
 $('#rvMarks').hidden=viewMode!==4
 $('#rvAxes').hidden=viewMode!==4
 $('#rvTwo').parentElement.hidden=viewMode!==4
 $('#rvHelp').hidden=viewMode!==4
 if(imageCtl('barOn'))imageCtl('barOn').disabled=projection
 if(imageCtl('barUnit'))imageCtl('barUnit').disabled=projection
 if(typeof refreshViewScaleUI==='function')refreshViewScaleUI()
 $('#galleryView').classList.toggle('rotating',projection)
 if(viewMode===4){
  rvRender(s);reviewMarker();return
 }
 $('#rvRead').textContent=projection?'Volume · preview density 0–255':'Use Slicer for oblique sections'

 depthBar.min=0;depthBar.step=1
 if(projection){
  const rendered=reviewVolume(s,viewXY);qualityLabel(s,false)
  if(s.remote&&!rendered){$('#galleryPlane').textContent='3D · Rendering on server';return}
  if(s.remote&&(serverRay?.local||serverRay?.inFlight||orbitActive||orbit)){
   $('#galleryPlane').textContent='3D · '+(serverRay.local?(serverRay.label||'WebGL2 · motion'):serverRay.renderer||'Rendering')
   drawVolumeGuides();return
  }
  const im=viewXY.getContext('2d',{willReadFrequently:true}).getImageData(0,0,viewXY.width,viewXY.height)
  const raw=new Float32Array(im.width*im.height)
  for(let i=0;i<raw.length;i++)raw[i]=im.data[4*i+1]
  reviewPixels(raw,im);drawVolumeGuides();$('#galleryPlane').textContent='3D · '+(serverRay?.renderer||'Volume');return
 }
 const [i,j,k]=viewPlanes[viewMode]
 depthBar.max=s.shape[k]-1;depthBar.value=s.position[k]
 const box=$('#reviewStage'),aspect=s.shape[i]/s.shape[j]
 const width=Math.min(box.clientWidth,box.clientHeight*aspect)
 viewXY.style.width=width+'px';viewXY.style.height=width/aspect+'px'
 const localV=quality()!=='Preview'&&localDensity(tomos[browsing])
 const refined=!localV&&s.remote&&paintStreamPlane(s,viewMode)
 if(localV&&(quality()==='Original'||!s.full))localOriginal(s,viewMode,localV)
 else if(!refined&&(s.remote||quality()==='Original')){
  $('#densityRange').hidden=true
  if(s.remote){
   // Keep the previous slice crisp without dimming or blanking while scrolling.
   $('#galleryPlane').textContent=axes[i]+axes[j]+' · '+axes[k]+' '+s.position[k]+' / '+(s.shape[k]-1)+' · Loading'
   $('#qualityInfo').textContent='Waiting for server frame'
   return
  }
  if(viewXY.frameStack!==s||viewXY.frameMode!==viewMode){
   if(viewXY.width!==s.shape[i])viewXY.width=s.shape[i]
   if(viewXY.height!==s.shape[j])viewXY.height=s.shape[j]
  }
 }
 else if(!refined)planeImage(viewXY,s,viewMode,Math.ceil(Math.max(width,width/aspect)*devicePixelRatio))
 qualityLabel(s,refined)
 globalThis.Studio98?.overlay(tomos[browsing],viewXY.getContext('2d'),viewMode,s.position[k],[0,0,viewXY.width,viewXY.height])
 const zoom=reviewZoom()
 if(zoom!==1){
  const tmp=document.createElement('canvas'),W=tmp.width=viewXY.width,H=tmp.height=viewXY.height
  tmp.getContext('2d').drawImage(viewXY,0,0)
  const g=viewXY.getContext('2d');if(zoom<1)g.clearRect(0,0,W,H);g.imageSmoothingEnabled=reviewTone().high;g.imageSmoothingQuality='high';g.drawImage(tmp,W*(1-zoom)/2,H*(1-zoom)/2,W*zoom,H*zoom)
 }
 reviewMarker()
 if(typeof drawViewScaleBar==='function')drawViewScaleBar(viewXY.getContext('2d'),viewXY.width,viewXY.height,tomos[browsing],true)
 $('#galleryPlane').textContent=axes[i]+axes[j]+' · '+axes[k]+' '+s.position[k]+' / '+(s.shape[k]-1)+(refined?'':localV?' · Local':quality()==='Original'?' · Waiting':s.w<s.shape[0]?' · Preview '+s.w+'×'+s.h:'')
}
function queueView(){if(!viewFrame)viewFrame=requestAnimationFrame(paintView)}
function chooseView(mode){
 cineStop()
 if(mode!==3){serverRay?.controller.abort();serverRay=null}
 if(mode!==3)endFaceXZ()
 pointFit=rvDrag=null;alignHint()

 viewXY.style.cursor='';viewMode=mode;viewCinema.sync();guideDrag=orbit=null
 document.querySelectorAll('#viewTools button').forEach((b,i)=>b.classList.toggle('on',i===mode))
 if(typeof initReviewImage==='function'&&browsing>=0)initReviewImage()
 viewXY.style.width=viewXY.style.height=''
 queueView()
}
document.querySelectorAll('#viewTools button').forEach((b,i)=>b.onclick=()=>chooseView(i))
function setDepth(n){
 const s=tomos[browsing]?.stack
 if(!s||viewMode===3)return
 const k=viewPlanes[viewMode][2]
 s.position[k]=clamp(n,0,s.shape[k]-1)
 queueView()
}
let rvWheelActive=false,rvWheelTimer=0,orbitActive=false,orbitSettleTimer=0
function bumpRvWheel(){
 rvWheelActive=true
 clearTimeout(rvWheelTimer)
 rvWheelTimer=setTimeout(()=>{rvWheelActive=false;if(browsing>=0&&viewMode===4)queueView()},140)
}
function bumpOrbit(){
 orbitActive=true
 clearTimeout(orbitSettleTimer)
 orbitSettleTimer=setTimeout(()=>{orbitActive=false;if(browsing>=0&&viewMode===3)queueView()},160)
}
depthBar.oninput=()=>{
 cineStop()
 if(viewMode===4){bumpRvWheel();reviewNow().pose.offset=depthBar.valueAsNumber+Number(depthBar.dataset.origin);queueView()}
 else setDepth(depthBar.valueAsNumber)
}
$('#reviewStage').onwheel=depthBar.onwheel=e=>{
 if(viewMode===3||e.ctrlKey||e.metaKey){e.preventDefault();if(viewMode===3)bumpOrbit();zoomReview(-Math.sign(e.deltaY));return}
 if(viewMode===4&&tomos[browsing]?.stack){e.preventDefault();bumpRvWheel();rvWheel(e);return}
 e.preventDefault()
 const s=tomos[browsing]?.stack
 if(!s||viewMode===3)return
 const k=viewPlanes[viewMode][2]
 setDepth(s.position[k]+Math.sign(e.deltaY)*(e.shiftKey?10:1))
 cineLook(tomos[browsing],viewMode,s.position[k],Math.sign(e.deltaY),null)
}
viewXY.onpointerdown=e=>{
 if(viewMode===4)return rvDown(e)
 if(viewMode!==3||!tomos[browsing]?.stack)return
 viewXY.setPointerCapture(e.pointerId)
 const hit=pickGuide(e)
 if(hit&&Math.hypot(...hit.dz)>.0001){guideDrag={...hit,start:guidePoint(e)};return}
 orbit=[e.clientX,e.clientY];orbitActive=true;clearTimeout(orbitSettleTimer)
}
viewXY.onpointermove=e=>{
 if(viewMode===4)return rvMove(e)
 if(guideDrag&&viewXY.hasPointerCapture(e.pointerId)){
  const {start,dz,z,i}=guideDrag
  setReviewCut(i,z+qdot(qminus(guidePoint(e),start),dz)/qdot(dz,dz));return
 }
 if(viewMode===3&&!orbit)viewXY.style.cursor=pickGuide(e)?'move':'grab'
 if(!orbit||!viewXY.hasPointerCapture(e.pointerId))return
 const s=tomos[browsing].stack
 s.angles[0]+=(e.clientY-orbit[1])*.4;s.angles[1]+=(e.clientX-orbit[0])*.4
 orbit=[e.clientX,e.clientY];orbitActive=true;queueView()
}
viewXY.onlostpointercapture=()=>{
 const wasOrbit=!!orbit||orbitActive
 const wasRvDrag=!!rvDrag
 guideDrag=orbit=rvDrag=null;orbitActive=false
 if((wasOrbit&&viewMode===3)||(wasRvDrag&&viewMode===4))queueView()
}
window.addEventListener('resize',()=>{if(browsing>=0)queueView()})
function middleFile(...args){return features.gallery.middleFile(...args)}
function prepareMiddle(...args){return features.gallery.prepareMiddle(...args)}
function pngBlob(canvas){
 return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('PNG failed')),'image/png'))
}
// Decode, resample and build the rotation cache outside the UI thread.
function decodeGalleryStack(...args){return features.gallery.decodeGalleryStack(...args)}
let warmTask,applyingStart=false,startAnchor=null
const startSelection=new Set(),changes=new Map(),startMessage=$('#startMessage')
const mdocStem=name=>name.split(/[\\/]/).at(-1).replace(/(?:\.(?:mrc|rec|map|st|mdoc))+$/i,'').toLowerCase()
let mdocs=[],mdocPath='',mdocBusy=false
function matchMdoc(...args){return features.gallery.matchMdoc(...args)}
function inferredSpacing(...args){return features.gallery.inferredSpacing(...args)}
function applyMdocs(){
 let count=0
 for(const t of tomos){
  t.mdoc=matchMdoc(t)
  if(t.mdoc?.input)count++
 }
 refreshStart()
 startMessage.textContent=mdocs.length?'MDOC · '+count+' / '+tomos.length+' matched':''
}
async function loadMdocs(){
 if(mdocBusy)return false
 const path=$('#mdocPath').value.trim()
 mdocBusy=true
 try{
  const factors=binEdited?[binIn.value,binOut.value]:null
  mdocs=path?JSON.parse(await postLocal('/mdocs',path)):[]
  mdocPath=path
  applyMdocs()
  if(factors){if(factors[0])binIn.value=factors[0];binOut.value=factors[1];updateStartTools()}
  return true
 }catch(err){startMessage.textContent=err.message;return false}
 finally{mdocBusy=false}
}
$('#mdocMatch').onclick=loadMdocs
$('#mdocPath').onkeydown=e=>{if(e.key==='Enter')loadMdocs()}
$('#mdocClear').onclick=()=>{$('#mdocPath').value='';loadMdocs()}
$('#mdocBrowse').onclick=async()=>{
 try{
  const path=await postLocal('/pick/mdoc','')
  if(path){$('#mdocPath').value=path;await loadMdocs()}
 }catch(err){startMessage.textContent=err.message}
}
const startSpacing=t=>t===currentTomo?volume.spacing:t.state?.spacing||t.calibration||t.cover?.spacing||t.streamHeader?.spacing
const setupAxes=['#setupX','#setupY','#setupZ'].map($)
const binIn=$('#setupInput'),binOut=$('#setupTarget')
function binInfo(t){
 const hint=(t?.originalName||t?.name||'').match(/(?:^|[_. -])bin(?:ning)?[_ -]?(\d+)(?=[_. -]|$)/i)
 return t.factor||t.cover?.binTag||t.mdoc?.input||Number(hint?.[1])||0
}
// Older TSP files also record a recipe for a declaration such as Bin 4 -> 4.
function resampledGrid(t){
 const r=t?.binRecipe
 return !!t?.previous || !!r && !(Number.isSafeInteger(r.input)&&r.input>0&&r.input===r.target)
}
function binDescription(r){
 return r.input===r.target?'Input '+r.input+'× · No resampling':'Applied '+r.input+'× → '+r.target+'×'
}
function startDraft(t){return changes.get(t)||{}}
function drawStartRow(t,i){
 const row=$('#startRows').children[i]
 if(!row||row.querySelector('input'))return
 const d=startDraft(t),voxel=d.spacing||inferredSpacing(t,d)||startSpacing(t),factor=d.input||binInfo(t)
 const bin=d.restore?'↩ '+t.previous.name:factor?factor+'×'+(!d.input&&!t.factor&&!t.cover?.binTag&&!t.mdoc?.input?'?':''):'Unknown'
 const values=[String(i+1).padStart(3,'0'),d.name||t.name,(t.cover?.shape||t.streamHeader?.shape)?.join(' × ')||'—',
  voxel?.map(x=>Number.isFinite(x)&&x>0?Number(x.toPrecision(6)):'?').join(' × ')||'—',d.target?bin+' → '+d.target:bin]
 row.replaceChildren(...values.map(text=>{const span=document.createElement('span');span.textContent=text;span.title=text;return span}))
 if(t.mdoc){
  row.lastChild.title=t.mdoc.note
  row.lastChild.textContent+=t.mdoc.input?' · MDOC':' · Check'
 }
 originalRow(t,i)
 row.title=(t.label||t.originalName)+(t.binRecipe?' · '+binDescription(t.binRecipe):'')
 row.classList.toggle('chosen',startSelection.has(t))
 row.setAttribute('aria-selected',String(startSelection.has(t)))
}
let binEdited=false
$('#resampleGrid').onchange=()=>{
 if(!$('#resampleGrid').checked)binOut.value=''
 binEdited=true
 updateStartTools()
}
function syncStart(){
 binIn.disabled=binOut.disabled=!startSelection.size
 if(!startSelection.size)binIn.value=binOut.value=''
 $('#priorBin').hidden=![...startSelection].some(t=>t.previous)
 $('#startCount').textContent=startSelection.size+' / '+tomos.length
 $('#singleEdit').disabled=startSelection.size!==1
 for(const id of ['setNames','setBin','setVoxel','stageVoxel','restoreVoxel','editNames','originalNames'])$('#'+id).disabled=!startSelection.size
 const first=tomos.find(t=>startSelection.has(t))
 if(first){
  const d=startDraft(first),sp=d.spacing||inferredSpacing(first,d)||startSpacing(first)
  setupAxes.forEach((el,i)=>el.value=sp?.[i]>0?+sp[i].toPrecision(7):'')
  $('#setupLink').checked=!sp||sp.every(n=>n===sp[0])
  const factors=new Set([...startSelection].map(t=>startDraft(t).input||binInfo(t)))
  binIn.value=factors.size===1?[...factors][0]||'':''
  const targets=new Set([...startSelection].map(t=>startDraft(t).target||''))
  binOut.value=targets.size===1?[...targets][0]:''
 }
 $('#resampleGrid').checked=!!binOut.value
 updateStartTools()
}
function updateStartTools(){
 const resample=$('#resampleGrid')
 resample.disabled=!startSelection.size
 if(binOut.value)resample.checked=true
 $('#targetRow').hidden=!resample.checked
 binOut.disabled=resample.disabled||!resample.checked
 $('#setupLink').disabled=!startSelection.size
 $('#startTools').classList.toggle('noSelection',!startSelection.size)
 $('#startTools').querySelectorAll(':scope > details:not(:first-child)').forEach(el=>el.hidden=!startSelection.size)
 if($('#setupLink').checked)for(const el of setupAxes.slice(1))el.value=setupAxes[0].value
 for(const el of setupAxes.slice(1))el.disabled=$('#setupLink').checked
 if(local?.desktop===false||!libraryDesktop){
  $('#setVoxel').parentElement.hidden=true
  $('#diskNote').textContent='Session only · source headers are read-only here.'
 }
 $('#setupPreview').textContent=$('#setupBase').value.trim()?$('#setupBase').value.trim().replace(/_+$/,'')+'_'+String($('#setupFrom').valueAsNumber).padStart(3,'0'):''
 const recipe=startSelection.size===1&&[...startSelection][0].binRecipe
 $('#binPreview').textContent=recipe&&!binEdited&&!changes.has([...startSelection][0])?binDescription(recipe):binOut.value?((binIn.value||'?')+'× → '+binOut.value+'×'):resample.checked?'Enter target':'No resampling'
}
function pickStart(i,e){
 if(!flushBin())return
 const ctrl=e.ctrlKey||e.metaKey
 if(!ctrl)startSelection.clear()
 if(e.shiftKey&&startAnchor!==null){
  const targetLane=tomoLane(tomos[i]);for(const row of visualRange($('#startRows'),tomos[startAnchor],tomos[i]))if(tomoLane(row)===targetLane)startSelection.add(row)
 }else{
  const t=tomos[i];startAnchor=i
  if(ctrl&&startSelection.has(t))startSelection.delete(t);else startSelection.add(t)
 }
 refreshStart()
}
function tomoLane(t){return t?.lane==='standby'||t?.lane==='finished'?t.lane:'active'}
let _startDragItems=[]
function moveTomosToLane(items,lane){
 if(!items?.length)return
 const target=lane==='standby'||lane==='finished'?lane:'active'
 let changed=0
 for(const t of items){
  if(tomoLane(t)!==target){
   t.lane=target
   if(target!=='active')t.selected=false
   changed++
  }
 }
 if(!changed)return
 refreshStart()
 if(typeof filterCards==='function'&&gridXY.querySelectorAll(':scope > button').length===tomos.length)filterCards()
 if(typeof syncGallerySelection==='function')syncGallerySelection()
 touchProject()
 startMessage.textContent='Moved '+changed+' tomogram'+(changed>1?'s':'')+' to '+(target==='active'?'Import':target==='standby'?'Stand by':'Finished')
}
function bindStartDrag(el,t){
 el.draggable=true
 el.ondragstart=e=>{
  if(!startSelection.has(t)){
   startSelection.clear();startSelection.add(t);startAnchor=tomos.indexOf(t);refreshStart()
  }
  _startDragItems=tomos.filter(x=>startSelection.has(x))
  el.classList.add('dragging')
  try{e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',_startDragItems.map(x=>x.name).join(', '))}catch{}
 }
 el.ondragend=()=>{el.classList.remove('dragging');_startDragItems=[];document.querySelectorAll('.dragOver').forEach(n=>n.classList.remove('dragOver'))}
}
function initStartDropZones(){
 if(window._startDropBound)return
 window._startDropBound=true
 for(const zone of [$('#startTable'),$('#laneStandby'),$('#laneFinished')]){
  if(!zone)continue
  zone.addEventListener('dragover',e=>{e.preventDefault();try{e.dataTransfer.dropEffect='move'}catch{};zone.classList.add('dragOver')})
  zone.addEventListener('dragenter',e=>{e.preventDefault();zone.classList.add('dragOver')})
  zone.addEventListener('dragleave',e=>{if(!zone.contains(e.relatedTarget))zone.classList.remove('dragOver')})
  zone.addEventListener('drop',e=>{
   e.preventDefault();zone.classList.remove('dragOver')
   if(_startDragItems.length)moveTomosToLane(_startDragItems,zone.dataset.lane)
   _startDragItems=[]
  })
 }
}
function renderStartLanes(){
 initStartDropZones()
 const lanesEl=$('#startLanes'),sbEl=$('#standbyRows'),fnEl=$('#finishedRows')
 if(!lanesEl||!sbEl||!fnEl)return
 lanesEl.hidden=!tomos.length
 const sbList=[],fnList=[]
 tomos.forEach((t,i)=>{
  const ln=tomoLane(t)
  const mainRow=$('#startRows').children[i]
  if(mainRow){mainRow.hidden=ln!=='active';bindStartDrag(mainRow,t)}
  if(ln==='standby')sbList.push([t,i])
  else if(ln==='finished')fnList.push([t,i])
 })
 const makeLaneRow=([t,i])=>{
  const b=document.createElement('button')
  b.type='button';b.className='laneRow'+(startSelection.has(t)?' chosen':'')
  b.setAttribute('aria-selected',String(startSelection.has(t)))
  const d=startDraft(t)
  const num=document.createElement('span');num.className='lrNum';num.textContent=String(i+1).padStart(3,'0')
  const nm=document.createElement('span');nm.className='lrName';nm.textContent=d.name||t.name;nm.title=d.name||t.name
  const dim=document.createElement('span');dim.className='lrDim';dim.textContent=(t.cover?.shape||t.streamHeader?.shape)?.join('×')||'—'
  b.append(num,nm,dim)
  b.onclick=e=>pickStart(i,e)
  b.ondblclick=e=>{e.preventDefault();moveTomosToLane([t],'active')}
  b.title='Drag to Import / Stand by / Finished · Double-click to return to Import'
  bindStartDrag(b,t)
  return b
 }
 sbEl.replaceChildren(...sbList.map(makeLaneRow))
 fnEl.replaceChildren(...fnList.map(makeLaneRow))
 if($('#standbyCount'))$('#standbyCount').textContent=String(sbList.length)
 if($('#finishedCount'))$('#finishedCount').textContent=String(fnList.length)
}
function refreshStart(){
 tomos.forEach(drawStartRow);renderStartLanes();syncStart()
}
function editStartName(t,i){
 const cell=$('#startRows').children[i].children[1],input=document.createElement('input')
 input.value=startDraft(t).name||t.name;input.maxLength=110
 cell.replaceChildren(input);input.focus();input.select()
 input.onclick=input.ondblclick=e=>e.stopPropagation()
 input.onkeydown=e=>{
  if(e.isComposing)return
  if(e.key==='Escape'){input.value='';input.blur()}
  if(e.key==='Enter')input.blur()
 }
 input.onblur=()=>{
  const name=input.value.trim()
  if(name&&validTomoName(name)){
   changes.set(t,{...startDraft(t),restore:false,name})
   startMessage.textContent=changes.size+' pending'
  }
  else if(name)startMessage.textContent='Invalid name'
  cell.replaceChildren();drawStartRow(t,i)
 }
}
const validTomoName=name=>!!name&&!/[<>:"/\\|?*\x00-\x1f]|[. ]$/.test(name)
function startDirectory(){return chosen?.name||local?.path||''}
function startWorkspace(){
 if(!gallery.open)gallery.show()
 openStart()
}
$('#backStart').onclick=()=>tomos.length?showGallery():startWorkspace()
function openStart(){
 if(applyingStart||savingSummary||opening)return
 galleryMode(-1);gridXY.hidden=true
 $('#galleryTab').classList.remove('on');$('#startTab').classList.add('on')
 $('#gallerySelect').hidden=true;$('#startPage').hidden=$('#startFooter').hidden=false
 $('#startAll').before($('#galleryAdd'))
 updateStartTarget()
 const empty=!tomos.length
 $('#startEmpty').hidden=!empty
 for(const id of ['startAll','startNone','startReset','startConfirm','galleryTab'])$('#'+id).disabled=empty
 if(empty)$('#galleryAdd').focus()
 lockWorkspace()
 $('#mdocRow').hidden=!local
 for(const t of changes.keys())if(!tomos.includes(t))changes.delete(t)
 startMessage.textContent=changes.size?changes.size+' pending':''
 binEdited=false
 for(const t of startSelection)if(!tomos.includes(t))startSelection.delete(t)
 startAnchor=null
 $('#startRows').replaceChildren(...tomos.map((t,i)=>{
  const row=document.createElement('button');row.className='startCols'
  row.onclick=e=>{if(e.detail===2&&flushBin())editStartName(t,i);else pickStart(i,e)}
  return row
 }))
 refreshStart()
}
$('#startTab').onclick=()=>{if($('#startPage').hidden)openStart()}
$('#startBrowse').onclick=async()=>{
 await browse()
 setDestination()
 startMessage.textContent=$('#pathNote').textContent
}
$('#startAll').onclick=()=>{if(!flushBin())return;const active=tomos.filter(t=>tomoLane(t)==='active');(active.length?active:tomos).forEach(t=>startSelection.add(t));refreshStart()}
$('#startNone').onclick=()=>{if(!flushBin())return;startSelection.clear();startAnchor=null;refreshStart()}
$('#startReset').onclick=()=>{changes.clear();openStart();if(mdocs.length)applyMdocs()}
$('#startTools').oninput=e=>{
 if(e.target.id==='resampleGrid')return
 if(e.target===binIn||e.target===binOut)binEdited=true
 updateStartTools()
}
function stageStart(fn){
 try{
  const updates=tomos.filter(t=>startSelection.has(t)).map((t,i)=>[t,{...startDraft(t),restore:false,...(binEdited&&fn!==binDraft?binDraft(t):{}),...fn(t,i)}])
  for(const [t,d] of updates){
   changes.set(t,d)
   if(mdocs.length&&d.spacing)t.mdoc=matchMdoc(t)
  }
  binEdited=false
  refreshStart();startMessage.textContent=changes.size+' pending'
  return true
 }catch(err){startMessage.textContent=err.message;return false}
}
$('#stageVoxel').onclick=()=>stageStart(()=>{
 const spacing=setupAxes.map(el=>($('#setupLink').checked?setupAxes[0]:el).valueAsNumber)
 if(!spacing.every(x=>Number.isFinite(x)&&x>0&&x<1e9))throw Error('Enter positive voxel sizes')
 return {spacing}
})
$('#singleEdit').onclick=()=>{
 const t=[...startSelection][0]
 editStartName(t,tomos.indexOf(t))
}
$('#originalNames').onclick=()=>stageStart(t=>({name:t.originalName}))
$('#nameMode').onchange=e=>{
 $('#nameFind').placeholder=e.target.selectedIndex===4?'Index · 0 first':'Find'
 $('#nameText').hidden=e.target.selectedIndex===1
}
$('#editNames').onclick=()=>{
 let changed=0
 const find=$('#nameFind').value,text=$('#nameText').value,mode=$('#nameMode').selectedIndex
 const ok=stageStart(t=>{
  const current=startDraft(t).name||t.name,ext=current.match(/\.(mrc|map|rec|st)$/i)?.[0]||''
  const stem=current.slice(0,current.length-ext.length)
  if(!find)throw Error('Enter a match or index')
  let next,out
  if(mode===4){
   const i=Number(find),chars=Array.from(stem)
   if(!/^\d+$/.test(find)||i>chars.length)throw Error('Index outside '+stem)
   chars.splice(i,0,text);next=chars.join('');out=next+ext
  }else if(mode===0&&/\.(mrc|map|rec|st)$/i.test(find)){
   out=current.split(find).join(text)
   if(!validTomoName(out))throw Error('Invalid result · '+current)
  }else{
   next=stem.split(find).join([text,'',text+find,find+text][mode])
   if(!validTomoName(next))throw Error('Invalid result · '+current)
   out=next+ext
  }
  if(out!==current)changed++
  return {name:out}
 })
 if(ok){
  if(!changed)startMessage.textContent='No match for “'+find+'” in selected names'
  else{
   for(const t of tomos)if(startSelection.has(t)&&changes.get(t)?.name){
    t.name=changes.get(t).name;if(typeof syncRecord==='function')syncRecord(t)
   }
   if(typeof listTomos==='function')listTomos()
   refreshStart()
   startMessage.textContent='Renamed '+changed+' / '+startSelection.size+' selected'
  }
 }
}
$('#setNames').onclick=()=>stageStart((t,i)=>{
 const base=$('#setupBase').value.trim().replace(/_+$/,''),n=$('#setupFrom').valueAsNumber+i
 if(!validTomoName(base)||!Number.isSafeInteger(n)||n<0)throw Error('Invalid basename or index')
 return {name:base+'_'+String(n).padStart(3,'0')+(t.name.match(/\.(mrc|map|rec|st)$/i)?.[0]||'')}
})
$('#priorBin').onclick=()=>{
 binEdited=false
 for(const t of startSelection)if(t.previous)changes.set(t,{restore:true})
 refreshStart();startMessage.textContent=changes.size+' pending'
}
function flushBin(){
 if(!binEdited)return true
 return stageStart(binDraft)
}
$('#setBin').onclick=()=>{binEdited=true;flushBin()}
function binDraft(t){
 if(t.variant)throw Error("Select Original in Gallery before changing binning.")
 if($('#resampleGrid').checked&&!binOut.value)throw Error('Enter target binning or turn off Resample')
 if(binIn.validity.badInput||binOut.validity.badInput)throw Error('Invalid binning factor')
 if(!t.cover)throw Error('Slice unavailable · '+t.name)
 const input=binIn.value?binIn.valueAsNumber:startDraft(t).input||binInfo(t),target=binOut.value?binOut.valueAsNumber:input
 if(!Number.isSafeInteger(input)||input<1)throw Error('Set Input × for '+t.name)
 if($('#resampleGrid').checked&&target===input)throw Error('Use a larger target or turn off Resample')
 if(!Number.isSafeInteger(target)||target<input||target%input||target/input>Math.min(...t.cover.shape))throw Error('Target must be a whole multiple of Input within XYZ bounds')
 return {input,target:target>input?target:null}
}
for(const [input,button] of [[binOut,'setBin'],[$('#setupBase'),'setNames'],...setupAxes.map(el=>[el,'stageVoxel'])]){
 input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();$('#'+button).click()}}
}
async function applyDirectory(){
 await flushRecords()
 const path=$('#startPath').value.trim()
 if(path===startDirectory()){lockWorkspace();return}
 if(!local||!path)throw Error('Choose a working directory')
 const result=JSON.parse(await postLocal('/workspace/prepare',JSON.stringify({path})))
 importTarget=null;updateStartTarget();local.directory=result.key;pathReady=true
 $('#projectReceipt').textContent=$('#qcReceipt').textContent=''
 chosen=null;offline=false;local.path=result.path;directoryKey=result.key;setDestination()
 $('#startPath').value=local.path
 await registerSources(tomos.filter(t=>t.inGallery!==false))
 if(modSource===volume)changedModel()
}
const linkStatus=$('#linkStatus')
const volumeStem=name=>name.replace(/(?:\.(?:mrc|map|rec|st))+$/i,'').replace(/[_ -]bin\d+$/i,'')
async function linkVolume(t,stem,factor){
 try{
  if(!serverActive()||t.index==null&&!t.saved)throw Error('Open via desktop launcher to link volumes')
  const ref=t.index!=null?{index:t.index}:t.saved
  const kind=await postLocal('/volume-link',JSON.stringify({...ref,stem,factor}))
  if(kind==='hardlink'&&!linkStatus.title)linkStatus.textContent='Hard links · shared data'
 }catch(err){
  linkStatus.title+=t.name+' · '+err.message+'\n'
  linkStatus.textContent='Link skipped · '+err.message
 }
}
async function createBinned(t,d){return monitorRun("Bin · "+t.name,()=>runBinned(t,d))}
async function runBinned(t,d){
 const factor=d.target/d.input
 if(!Number.isSafeInteger(factor)||factor<2||!t.cover||factor>Math.min(...t.cover.shape))throw Error('Check binning for '+t.name)
 if(!chosen&&!serverActive())throw Error('Select a working directory')
 if(originalJob(t)&&!localDensity(t))await startOriginal(t,false,true)
 const v=localDensity(t)||await readMRC(await entryFile(t),()=>{})
 const sourceVolume={...v,spacing:d.spacing||startSpacing(t)||v.spacing}
 const blob=await binMRC(sourceVolume,factor,n=>startMessage.textContent=t.name+' · '+n+'%',d.target)
 const stem=volumeStem(d.name||t.name)
 const name=await saveLocal(stem+'_bin'+d.target+'.mrc',blob,'Volume')
 const file=new File([blob],name)
 if(t===currentTomo)rememberTomo()
 const sourceObjects=t.state?.model?.objects||t.annotationObjects
 const annotationObjects=sourceObjects?Runtime.rescaleObjects(sourceObjects,factor):null
 const next={file,name,originalName:name,annotationObjects,binRecipe:{input:d.input,target:d.target},factor:d.target,selected:t.selected,include:t.include,previous:t}
 if(sourceObjects?.length||t.relGrid){
  const g=relInfo(t),step=t.relGrid?.bin||d.input
  next.relGrid={...t.relGrid,name:g.name,bin:step*factor,size:t.relGrid?.size||g.dims.map(n=>n*step),pixel:t.relGrid?.pixel||sourceVolume.spacing[0]/step,
   offset:g.offset.map((v,i)=>v+step*((factor-1)/2+(g.sign[i]<0?g.dims[i]%factor:0))),confirmed:false}
 }
 if(serverActive())next.saved={key:directoryKey,saved:name}
 await linkVolume(t,stem,d.input)
 await linkVolume(next,stem,d.target)
 t.factor=d.input
 if(local?.streaming&&t.index!=null){
  const registered=await registerBin(t,name,factor,d.input)
  if(registered){
   const linked=await resolveGrid(t,name)
   shareGrid(t,linked)
   linked.name=d.name||t.name
   await prepareMiddle(linked,document.createElement('div'),new AbortController().signal)
   return linked
  }
 }
 const plate=document.createElement('div')
 await prepareMiddle(next,plate)
 return next
}
$('#startConfirm').onclick=confirmStart
async function confirmStart(){
 if(importPending){startMessage.textContent='Waiting for queued imports';return false}
 if(!tomos.length||applyingStart||mdocBusy)return false
 if($('#mdocPath').value.trim()!==mdocPath){
  if(!await loadMdocs())return false
 }
 if(!flushBin())return false
 for(const t of tomos){
  const d=startDraft(t)
  if(!t.variant&&t.mdoc?.input&&!d.restore){
   const input=d.input||binInfo(t)
   changes.set(t,{...d,input,spacing:d.spacing||inferredSpacing(t,d)})
  }
 }
 applyingStart=true
 $('#galleryTop').inert=$('#startPage').inert=$('#startFooter').inert=true
 try{
  await applyDirectory()
  const galleryEntries=tomos.filter(t=>tomoLane(t)!=='standby')
  linkStatus.title=linkStatus.textContent=''
  if([...changes.values()].some(d=>d.target||d.restore)){
   startMessage.textContent='Preparing volumes…'
   await warmTask
  }
  const names=new Set()
  for(const t of tomos){
   const d=startDraft(t)
   if(!d.name)continue
   const name=d.name.toLowerCase()
   if(names.has(name)||tomos.some(other=>other!==t&&(startDraft(other).name||other.name).toLowerCase()===name))throw Error('Duplicate name · '+d.name)
   names.add(name)
  }
  for(const t of galleryEntries)t.inGallery=true
  await registerSources(galleryEntries,importTarget||{})
  for(const [t,d] of changes){
   if(!tomos.includes(t)){changes.delete(t);continue}
   if(d.target||d.restore){
    const next=d.restore?await restorePrevious(t):await createBinned(t,d)
    if(d.restore&&t.variant){if(t===currentTomo)rememberTomo();await makeGridCopies(t);shareGrid(t,next)}
    if(t===currentTomo&&!(await switchTomo(next)))throw Error(tomoNote.textContent)
    if(d.spacing){
     t.calibration=d.spacing.slice()
     if(t.state)t.state.spacing=d.spacing.slice()
    }
    if(startSelection.delete(t))startSelection.add(next)
    next.selected=t.selected;next.include=t.include
    t.stack=null;tomos[tomos.indexOf(t)]=next
   }else{
    if(d.name)t.name=d.name
    if((d.name||d.input)&&t.cover&&(d.input||binInfo(t))){
     const stem=volumeStem(t.name)
     await linkVolume(t,stem,d.input||binInfo(t))
     for(let prior=t.previous;prior;prior=prior.previous)await linkVolume(prior,stem,prior.factor)
    }
    if(d.input){t.factor=d.input;if(!resampledGrid(t))t.binRecipe={input:d.input,target:d.input}}
    if(d.spacing){
     t.calibration=d.spacing.slice()
     if(t.state)t.state.spacing=d.spacing.slice()
    }
    if(t===currentTomo){
     volume.name=t.name;$('small').textContent=t.name
     if(d.spacing){volume.spacing=d.spacing.slice();volume.sessionCalibration=true;showVoxel();render()}
     if(modSource===volume)changedModel()
    }
    if(d.name&&t.state)t.state.star=''
   }
   if(d.name)syncRecord(t)
   changes.delete(t)
  }
  listTomos();tomos.forEach((t,i)=>galleryTitle(gridXY.children[i].querySelector('.galleryName'),i))
  showGallery()
  return true
 }catch(err){
  listTomos()
  const message=err.message
  if(tomos.some((t,i)=>gridXY.children[i]?.entry!==t)){
   applyingStart=false;showGallery();openStart()
  }
  startMessage.textContent=message;refreshStart()
 }
 finally{applyingStart=false;$('#galleryTop').inert=$('#startPage').inert=$('#startFooter').inert=false}
}
function tileStatus(...args){return features.gallery.tileStatus(...args)}
function warmGallery(...args){return features.gallery.warmGallery(...args)}
function chosenViews(){
 return galleryOrder().filter(i=>{const t=tomos[i];return tomoLane(t)==='active'&&t.selected&&t.stack})
}
function syncGallerySelection(){
 let count=0
 for(const tile of gridXY.children){
  if(!tile.entry)continue
  const ln=tomoLane(tile.entry)
  if(ln!=='active'&&tile.entry.selected)tile.entry.selected=false
  const picked=ln==='active'&&!!tile.entry.selected
  if(picked)count++
  tile.classList.toggle('picked',picked)
  tile.classList.toggle('lane-finished',ln==='finished')
  tile.setAttribute('aria-pressed',String(picked))
  tile.disabled=!tile.entry.cover
 }
 $('#gallerySelected').textContent=count+' selected'
 const delBtn=$('#galleryDelete');if(delBtn)delBtn.disabled=!count
 $('#viewTab').disabled=!chosenViews().length
 const sendBtn=$('#triageSummary')
 if(sendBtn){sendBtn.textContent=count?'Send to Summary ('+count+')':'Send to Summary';sendBtn.disabled=!count}
}
let galleryAnchor=null
function selectGallery(all){
 galleryAnchor=null
 for(const [i,t] of tomos.entries())t.selected=all&&tomoLane(t)==='active'&&!!t.cover&&!gridXY.children[i]?.hidden
 syncGallerySelection()
}
$('#galleryAll').onclick=()=>selectGallery(true)
$('#galleryNone').onclick=()=>selectGallery(false)
function bindGalleryTile(tile,i){
 const nav=document.createElement('span'),progress=document.createElement('span')
 progress.className='progress';nav.className='cardNav';nav.textContent='Navigate ↗';nav.setAttribute('role','button')
 nav.onclick=e=>{e.stopPropagation();if(tile.entry.stack)navigateXY(i)}
 nav.ondblclick=e=>e.stopPropagation()
 nav.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();e.stopPropagation();nav.click()}}
 tile.append(progress,nav)
 const mark=document.createElement('i');mark.className='pickMark';tile.append(mark)
 tile.title='Click to toggle selection · Double-click to review selection'
 let before
 tile.onclick=e=>{
  if(e.detail>1)return
  if(tomoLane(tile.entry)==='finished')return
  before=new Set(tomos.filter(t=>t.selected))
  const anchor=tomos.indexOf(galleryAnchor),add=e.ctrlKey||e.metaKey
  if(e.shiftKey&&anchor>=0){
   if(!add)for(const t of before)t.selected=false
   for(const row of visualRange(gridXY,tomos[i],galleryAnchor))if(tomoLane(row)==='active'&&!gridXY.children[tomos.indexOf(row)].hidden)row.selected=!!row.cover
  }else{
   tile.entry.selected=!tile.entry.selected
   galleryAnchor=tile.entry
  }
  syncGallerySelection()
 }
 tile.ondblclick=()=>{
  if(tomoLane(tile.entry)==='finished'){
   tile.entry.lane='active'
   tile.entry.selected=true
   if(typeof filterCards==='function')filterCards()
   syncGallerySelection()
   if(!$('#startPage').hidden)refreshStart()
   touchProject()
   return
  }
  if(!tile.entry.stack)return
  // The first click toggled the card. Restore the selection and include the target.
  for(const t of tomos)t.selected=tomoLane(t)==='active'&&(t===tile.entry||!!before?.has(t))
  syncGallerySelection()
  showXY(i)
 }
}
function galleryMode(i){
 releaseStream()
 viewRaw=null
 $('#galleryTab').disabled=!tomos.length;$('#viewTab').disabled=!chosenViews().length
 endFaceXZ()
 if(i<0)$('#galleryAll').before($('#galleryAdd'));else $('#galleryClose').before($('#galleryAdd'))
 $('#startPage').hidden=$('#startFooter').hidden=true
 $('#startTab').classList.remove('on')
 $('#gallerySelect').hidden=i>=0
 $('#summaryWorkspace').hidden=$('#summaryFooter').hidden=true
 $('#summaryTab').classList.remove('on')
 pointFit=rvDrag=null;alignHint();enterTime=null;browsing=i
 const view=i>=0
 $('#galleryTab').classList.toggle('on',!view);$('#viewTab').classList.toggle('on',view)
 if(!warming)$('#galleryTotal').textContent=tomos.length+' tomograms'
 gridXY.hidden=view;$('#galleryView').hidden=!view
 $('#toggleDock').hidden=$('#viewFocus').hidden=!view;$('#goNavigate').hidden=true;$('#galleryPlane').hidden=!view;$('#galleryPlane').textContent=view?'XY':''
 $('#galleryIndex').textContent=view?(i+1)+' / '+tomos.length:''
 $('#viewName').replaceChildren()
 $('#viewTools').hidden=!view
 cancelAnimationFrame(viewFrame);viewFrame=0;orbit=null
 if(typeof viewCinema!=='undefined')viewCinema.sync()
}
function appendGalleryTile(entry,i){
   const tile=document.createElement('button'),plate=document.createElement('div'),caption=document.createElement('div')
   plate.className='plate';plate.textContent='…';caption.className='galleryName'
   galleryTitle(caption,i)
   tile.entry=entry;tile.dataset.number=String(i+1).padStart(3,'0')
   tile.append(plate,caption);bindGalleryTile(tile,i);const fb=$('#galleryFinishedBar');if(fb&&fb.parentElement===gridXY)gridXY.insertBefore(tile,fb);else gridXY.append(tile)
}
function showGallery(){
 if(!tomos.length||opening||switching||savingSummary)return
 if(warming){
  if(warmAbort.signal.aborted){warmTask.then(showGallery);return}
  galleryMode(-1);syncGallerySelection()
  return
 }
 if(!gallery.open){gallery.show();gridScroll=0}
 const previous=browsing
 galleryMode(-1)
 const tileCount=gridXY.querySelectorAll(':scope > button').length
 if(tileCount!==tomos.length||tomos.some((t,i)=>gridXY.children[i]?.entry!==t)){
  gridXY.replaceChildren()
  tomos.forEach((entry,i)=>{
   appendGalleryTile(entry,i)
  })
 }
 const focus=previous>=0?previous:tomos.indexOf(currentTomo)
 for(const tile of gridXY.children){
  if(!tile.entry)continue
  tile.classList.toggle('current',tile===gridXY.children[focus])
  versionPicker(tile,tile.entry)
  const rv=tile.entry.review
  galleryQC(tile);tile.querySelector('.qcBadge')?.remove()
  tile.querySelector('.cardQcPill')?.remove();tile.querySelector('.cardThickPill')?.remove()
  const plateEl=tile.querySelector('.plate')
  if(plateEl&&rv?.decision){
   const qp=document.createElement('span')
   qp.className='cardQcPill dec-'+rv.decision.toLowerCase()
   qp.textContent=rv.decision
   plateEl.append(qp)
  }
  const thickTxt=slabText(tile.entry)
  const nmMatch=thickTxt&&thickTxt.match(/(\d+(?:\.\d+)?)\s*nm/i)
  if(plateEl&&nmMatch){
   const val=parseFloat(nmMatch[1])
   const tp=document.createElement('span')
   tp.className='cardThickPill'
   tp.textContent=(val>=10?Math.round(val):+val.toFixed(1))+' nm'
   plateEl.append(tp)
  }
  if(rv?.decision||rv?.marks.length||rv?.shots.length){
   const badge=document.createElement('span');badge.className='qcBadge'
   badge.textContent=[rv.decision,rv.marks.length?'◆ '+rv.marks.length:'',rv.shots.length?'▣ '+rv.shots.length:''].filter(Boolean).join('  ')
   badge.title=qcText(tile.entry);tile.append(badge)
  }

 }
 warmTask=warmGallery()
 filterCards()
 warmTask.then(()=>{if(!gridXY.hidden&&gallery.open)redrawCovers()})
 gridXY.scrollTop=gridScroll
 gridXY.children[focus]?.scrollIntoView({block:'nearest'})
}
let restoredView=null,viewSwitchToken=0
async function showXY(i){
 const token=++viewSwitchToken
 const tile=gridXY.children[i]
 if(tile?.pendingVersion)await tile.pendingVersion
 if(token!==viewSwitchToken)return
 const list=chosenViews(),pos=list.indexOf(i)
 if(pos<0||opening||switching)return
 const st=tomos[i].stack
 const switched=browsing!==i
 if(switched)visitVolume(tomos[i])
 const first=browsing<0
 if(first&&rvRotateOn)$('#rvRotate').click()
 if(first)gridScroll=gridXY.scrollTop
 galleryMode(i)
 galleryTitle($('#viewName'),i,list)
 $('#galleryIndex').textContent=(pos+1)+' / '+list.length
 $('#galleryPrev').disabled=pos===0;$('#galleryNext').disabled=pos===list.length-1
 const ready=!!tomos[i].stack
 $('#galleryMessage').textContent=ready?'':'Unavailable'
 viewXY.hidden=$('#goNavigate').disabled=$('#viewTools').hidden=!ready
 $('#reviewDock').hidden=$('#reviewPanel').hidden=$('#rvMarks').hidden=!ready
 if(!ready)return
 // Always reset zoom and pan to Fit when entering or switching tomograms in View (Slicer/XY/XZ/YZ/3D).
 if(switched){
  const rv=reviewOf(tomos[i])
  rv.magnification=1
  if(rv.pose){rv.pose.zoom=1;rv.pose.pan=[0,0]}
 }
 reviewInit(tomos[i],true)
 chooseView(first?([0,1,2,3,4].includes(restoredView?.mode)?restoredView.mode:(st.remote?0:4)):viewMode)
 if(first&&restoredView?.rotate&&!rvRotateOn)$('#rvRotate').click()
 restoredView=null
 // Defer secondary profile/slab/original work past first paint to eliminate switching lag.
 setTimeout(()=>{
  if(token!==viewSwitchToken||browsing!==i||!gallery.open)return
  const t=tomos[i]
  if(!t?.stack)return
  const r=reviewOf(t)
  if(!t.qProfile&&!t.stack.remote)t.qProfile=t.stack.rawProfile||reviewProfile(t.stack)
  if(t.stack.remote)prepareSide(t)
  if(!r.slab)autoSlab(t)
  drawReviewSlab();rvList();qualityControls()
 },40)
}
function closeGallery(){
 if(appState.project.pending?.startFirst)return
 if(opening||savingSummary||applyingStart)return
 releaseStream()
 if(warming)warmAbort.abort()
 pointFit=rvDrag=null;alignHint();cancelAnimationFrame(viewFrame);viewFrame=0;browsing=-1;viewXY.width=1
 viewRaw=null;endFaceXZ();projectMenu(false);gallery.close()
}
async function navigateXY(i=browsing,fullVolume=false){
 lastStream=null
 const tile=gridXY.children[i]
 if(tile?.pendingVersion)await tile.pendingVersion
 if(opening||i<0||switching)return
 const entry=tomos[i]
 const message=$(browsing<0?'#galleryTotal':'#galleryMessage')
 if(!entry.stack)return
 if(browsing===i)rvFlush()
 releaseStream()
 opening=true
 message.textContent='Opening…'
 try{
  if(entry!==currentTomo&&!(await switchTomo(entry,true,f=>message.textContent='Full analysis · '+Math.round(f*100)+'%'))){
   message.textContent=tomoNote.textContent;return
  }
  if(oblique.on)slicerMode(false)
  if(modOn)modelMode(false)
  if(measuring)measureMode(false)
  if(draw||pending){message.textContent='Finish ROI first';return}
  P=entry.stack.position.slice()
  enabled=false;crop=false;picked=false;promote(0)
  opening=false;closeGallery()
 }finally{opening=false}
}
function stepGallery(delta){
 const list=chosenViews()
 showXY(list[list.indexOf(browsing)+delta])
}
function galleryKeys(e){
 if(rapidKey(e))return
 if(e.target.closest(".versionPicker"))return
 if(e.target.id==='rvTags'||e.target.closest('.marginPair'))return
 const direction=Runtime.historyDirection(e)
 if(direction&&browsing>=0&&!lockedReview()&&!e.target.closest('input,textarea,select,[contenteditable=true]')&&$('#summaryWorkspace').hidden){
  e.preventDefault()
  if(Runtime.stepRating(reviewNow(),direction>0)){changeReview();reviewGrade()}
  return
 }
 if(e.key==='Escape'&&pointFit){e.preventDefault();startFit(true,0);return}
 if(browsing>=0&&(e.ctrlKey||e.metaKey)&&e.code==='KeyS'){e.preventDefault();$('#rvSave').click();return}
 if(e.target.closest('#reviewPanel input,#reviewPanel textarea,#reviewPanel select')&&e.key==='Enter'&&e.target.tagName!=='TEXTAREA'){e.preventDefault();e.target.blur();return}
 if(applyingStart){e.preventDefault();return}
 if(!$('#startPage').hidden){
  if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey&&(e.code==='KeyZ'||e.key.toLowerCase()==='z')&&!e.target.closest('input,textarea,select,[contenteditable=true]')){
   e.preventDefault();e.stopImmediatePropagation();sessionHistory(false);return
  }
  if(e.key==='Delete'&&!e.repeat&&!e.target.closest('input,textarea,select,[contenteditable=true]')){
   e.preventDefault();removeStartRows();return
  }
  if(e.key==='Escape'&&!e.target.matches('input')){e.preventDefault();showGallery()}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'&&!e.target.matches('input')){
   e.preventDefault();$(e.shiftKey?'#startNone':'#startAll').click()
  }
  return
 }
 if(e.key==='Tab')return
 if(!$('#summaryWorkspace').hidden){
  if(e.key==='Escape'){e.preventDefault();showGallery()}
  return
 }
 if(e.key==='Escape'){e.preventDefault();if(!opening){if(browsing>=0)showGallery();else closeGallery()}return}
 if(browsing<0)return
 if(e.target.closest('input:not([type=range]),select,textarea,[contenteditable]'))return
 if(reviewKeys(e)){e.preventDefault();return}
 if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&['KeyB','KeyS'].includes(e.code)){
  e.preventDefault();if(!e.repeat)$(e.code==='KeyB'?'#rvBookmark':'#vipng').click();return
 }
 if(e.key==='Enter'){
  e.preventDefault()
  if(e.repeat||e.isComposing)return
  const now=performance.now()
  if(enterTime!==null&&now-enterTime<=650){enterTime=null;navigateXY()}
  else enterTime=now
 }else if(e.key==='1'||e.key==='2'){
  e.preventDefault();enterTime=null;stepGallery(e.key==='1'?-1:1)
 }else enterTime=null
}
// Same voxel-center convention and rotation matrix in both slicers.
let pointFit=null
const qdot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0)
const qminus=(a,b)=>a.map((x,i)=>x-b[i])
const qcross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x]
function qunit(p){
 const length=Math.hypot(...p)
 if(length<1e-6)throw Error('Points overlap or are collinear. Pick again.')
 return p.map(x=>x/length)
}
function pointPlane(points,angles){
 const [a,b,c]=points,right=qunit(qminus(b,a)),[,up,normal]=sliceBasis(angles)
 // With two points choose the plane closest to the original orientation.
 let v=c?qcross(right,qminus(c,a)):qcross(normal,right)
 if(!c&&Math.hypot(...v)<1e-6)v=qcross(up,right)
 const vertical=c?qunit(qcross(qunit(v),right)):qunit(v)
 const n=qcross(right,vertical)
 const y=Math.asin(clamp(right[2],-1,1)),pole=Math.abs(Math.cos(y))<1e-8
 const z=pole?0:Math.atan2(-right[1],right[0])
 const x=pole?Math.atan2(n[1],vertical[1]):Math.atan2(-vertical[2],n[2])
 return {angles:[x,y,z].map(a=>a*180/Math.PI),center:a.map((_,i)=>points.reduce((s,p)=>s+p[i],0)/points.length)}
}
function alignHint(error=''){
 for(const [view,ids] of [[true,['rvTwo','rvThree']],[false,['slTwo','slThree']]]){
  const active=pointFit?.view===view?pointFit:null
  ids.forEach((id,i)=>$('#'+id).classList.toggle('on',active?.count===i+2))
  $(view?'#rvHelp':'#slAlignHint').textContent=active?(error||'Pick '+(active.points.length+1)+' / '+active.count+' · Scroll between points · Esc cancels'):view?($('#rvRotate').getAttribute('aria-pressed')==='true'?'Drag rotate · Right roll':'Drag pan')+' · Ctrl + wheel zoom · Ctrl + click bookmark':'2 points → horizontal · 3 points → plane'
 }
}
function startFit(view,count){
 const same=pointFit?.count===count&&pointFit.view===view
 pointFit=null
 if(!same&&count){
  if(view&&viewMode!==4){chooseView(4);cancelAnimationFrame(viewFrame);paintView()}
  if(!view&&(draw||pending||measuring||modOn)){ $('#slAlignHint').textContent='Finish ROI, Measure or Model first.';return }
  pointFit={view,count,points:[]}
 }
 alignHint()
 if(view)queueView();else if(oblique.on)paintSlicer(true)
}
function fitPick(view,p,angles){
 const fit=pointFit
 if(!fit||fit.view!==view)return
 const [lo,hi]=view?[[0,0,0],tomos[browsing].stack.shape]:viewBox()
 if(p.some((x,i)=>x<lo[i]-.5||x>=hi[i]-.5)){alignHint('Outside volume · pick again');return}
 fit.points.push(p)
 if(fit.points.length===fit.count){
  let result
  try{result=pointPlane(fit.points,angles)}catch(e){fit.points.pop();alignHint(e.message);return}
  pointFit=null
  if(view){
   Object.assign(reviewNow().pose,{pivot:result.center,angles:result.angles,offset:0,pan:[0,0]})
  }else{
   Object.assign(oblique,{pivot:result.center,angles:result.angles,offset:0,cursor:[0,0],pan:[0,0]})
   P=result.center.map((v,i)=>clamp(Math.round(v),lo[i],hi[i]-1))
   setAxis(3);finishSlice()
  }
 }
 alignHint()
 if(view)queueView();else if(pointFit)paintSlicer(true)
}
function fitMarkers(view,g,project){
 if(pointFit?.view!==view)return
 g.save();g.font='bold 14px Consolas';g.lineWidth=2
 pointFit.points.forEach((p,i)=>{
  const [x,y]=project(p)
  g.strokeStyle=g.fillStyle='#ffbe50';g.beginPath();g.arc(x,y,6,0,Math.PI*2);g.stroke();g.fillText(i+1,x+8,y-5)
 })
 g.restore()
}
for(const [i,id] of ['slTwo','slThree','rvTwo','rvThree'].entries())$('#'+id).onclick=()=>startFit(i>=2,2+i%2)
appState.tools.shortcut('gallery',e=>{
 if(e.key==='Escape'&&pointFit){e.stopImmediatePropagation();e.preventDefault();startFit(pointFit.view,0)}
},true)
alignHint()

let rvAxis=3
function focusReviewAxis(i){
 rvAxis=i
 Array.from($('#rvAxes').children).forEach((row,j)=>row.classList.toggle('active',j===i))
}
function changeReviewAxis(i,value){
 const pose=reviewNow().pose,bar=$('#rv'+'XYZP'[i])
 focusReviewAxis(i)
 bumpRvWheel()
 value=clamp(value,+bar.min,+bar.max)
 if(i===3)pose.offset=value
 else pose.angles[i]=value
 queueView()
}
function nudgeReview(i,delta){
 const pose=reviewNow().pose
 changeReviewAxis(i,delta===null?0:(i===3?pose.offset:pose.angles[i])+delta)
}
for(const [i,axis] of [...'XYZP'].entries()){
 const row=document.createElement('div')
 row.innerHTML='<label for="rv'+axis+'">'+axis+'</label><input type="range" step="any" id="rv'+axis+'"><input type="number" step="any" aria-label="'+axis+' value">'
 const [bar,num]=row.querySelectorAll('input')
 $('#rvAxes').append(row)
 bar.onfocus=num.onfocus=()=>focusReviewAxis(i)
 bar.oninput=num.oninput=e=>{if(Number.isFinite(e.target.valueAsNumber))changeReviewAxis(i,e.target.valueAsNumber)}
 bar.onchange=()=>{rvWheelActive=false;clearTimeout(rvWheelTimer);if(browsing>=0&&viewMode===4)queueView()}
 num.onblur=()=>{rvWheelActive=false;clearTimeout(rvWheelTimer);queueView()}
 row.addEventListener('wheel',e=>{e.stopImmediatePropagation();e.preventDefault();nudgeReview(i,-Math.sign(e.deltaY)*(e.shiftKey?.01:1))},{capture:true,passive:false})
 row.ondblclick=()=>nudgeReview(i,null)
 moveSlider(bar,null)
}
function reviewKeys(e){
 if(e.ctrlKey||e.altKey||e.metaKey)return false
 if(['+','=','-'].includes(e.key)){zoomReview(e.key==='-'?-1:1);return true}
 if(e.code==='Backslash'){chooseView(viewMode===4?0:4);return true}
 if(e.key.toLowerCase()==='g'){showGallery();return true}
 if(e.key.toLowerCase()==='f'){if(e.shiftKey)zoomReview(0);else $('#viewFocus').click();return true}
 if(viewMode!==4)return false
 const k='XYZP'.indexOf(e.key.toUpperCase()),p=reviewNow().pose
 if(k>=0){$('#rv'+'XYZP'[k]).focus();focusReviewAxis(k);return true}
 if(e.key==='['||e.key===']'){p.img=clamp((p.img||1)+(e.key===']'?1:-1),1,99);queueView();return true}
 if(e.key==='0'&&!e.shiftKey){nudgeReview(rvAxis,null);return true}
 if(e.code.startsWith('Numpad')){
  const code=e.code.slice(6),turn={4:[0,-1,0],6:[0,1,0],2:[-1,0,0],8:[1,0,0],9:[0,0,1],3:[0,0,-1]}
  if(e.shiftKey&&turn[code]){rotateView(...turn[code],p);return true}
  const steps={0:null,1:-15,3:15,2:-.5,8:.5,4:-.1,6:.1}
  if(Object.hasOwn(steps,code)){nudgeReview(rvAxis,steps[code]);return true}
 }
 if(['ArrowLeft','ArrowRight','ArrowDown','ArrowUp'].includes(e.key)){
  nudgeReview(rvAxis,(['ArrowLeft','ArrowDown'].includes(e.key)?-1:1)*(e.shiftKey?.01:.1));return true
 }
 return false
}
let editReview=null
const lockedReview=()=>reviewNow().done&&editReview!==reviewNow()
const qcChoices=[
 ['thicknessRating','Thickness',['Bad','Medium','Good']],
 ['quality','Alignment',['Unsatisfactory','Marginal','Satisfactory']],
 ['ice','Ice damage',['Severe','Moderate','Not visible']],
 ['decision','Decision',['Exclude','Revisit','Keep']]
]

function changeReview(...args){features.review.changeReview(...args);syncRecord(tomos[browsing])}
function syncReviewLock(){
 const r=reviewNow(),locked=lockedReview()
 $('#reviewDock').classList.toggle('locked',!!locked)
 $('#rvDone').disabled=!!r.done||rvBusy||($('#rapidQC')?.classList.contains('on')&&$('#requireRatings').checked&&(qcChoices.some(([k])=>!r[k])||!r.grade))
 $('#rvDone').textContent=r.done?'✓ Done':'Done'
 $('#rvLock').textContent=locked?'✓ Locked · Double-click to edit':r.done?'Editing · Change to reopen':''
 $('#rvLock').hidden=!r.done
 for(const el of document.querySelectorAll('#qcFields button,#rvNote,#gradeBar [data-grade],#rvLo,#rvHi,#rvAuto'))el.disabled=!!locked
 $('#rvSlab').classList.toggle('locked',!!locked)
 for(const b of document.querySelectorAll('#qcFields button'))b.setAttribute('aria-pressed',r[b.dataset.key]===b.value)
 $('#oldIce').hidden=r.ice!=='Mild'
}
for(const [key,label,options] of qcChoices){
 const row=document.createElement('div'),title=document.createElement('div')
 title.textContent=label;row.append(title)
 if(key==='thicknessRating'){const size=document.createElement('span');size.id='qcThickness';title.append(size)}
 for(const value of options){
  const b=document.createElement('button')
  b.value=value;b.dataset.key=key;b.textContent=value;b.title=label+' · '+value
  b.onclick=()=>{
   if(lockedReview())return
   const r=reviewNow()
   Runtime.toggleRating(r,key,value);changeReview();syncReviewLock()
  }
  row.append(b)
 }
 $('#qcFields').append(row)
}
$('#rvNote').oninput=e=>{
 if(lockedReview())return
 if((reviewNow().note||'')!==e.target.value){reviewNow().note=e.target.value;changeReview()}
}
function editCompleted(){
 if(!lockedReview())return
 editReview=reviewNow();syncReviewLock();drawReviewSlab()
}
$('#qcBody').ondblclick=$('#rvLock').ondblclick=editCompleted
$('#qcBox summary').ondblclick=()=>{$('#qcBox').open=true;editCompleted()}
$('#rvDone').onclick=e=>{
 if(e.detail>1||reviewNow().done||rvBusy)return
 reviewNow().done=true;syncRecord(tomos[browsing]);flushRecords().catch(err=>$('#rvStatus').textContent=err.message);editReview=null;touchProject();syncReviewLock()
 if(rapidMode.classList.contains('on')){if($('#autoNext').checked)rapidNext(1);return}
 const list=chosenViews(),i=list.indexOf(browsing)
 if(i>=0&&i+1<list.length)showXY(list[i+1])
}
function reviewGrade(...args){return features.review.reviewGrade(...args)}
for(const b of document.querySelectorAll('#gradeBar [data-grade]'))b.onclick=()=>{
 if(lockedReview())return
 const r=reviewNow();Runtime.toggleRating(r,'grade',b.textContent)
 changeReview();reviewGrade()
}
function galleryQC(...args){return features.review.galleryQC(...args)}

function freshPose(...args){return features.review.freshPose(...args)}
function reviewOf(...args){return features.review.reviewOf(...args)}
const reviewNow=()=>reviewOf(tomos[browsing])
let rvFrame=null,rvDrag=null,rvBusy=false
const rvRound=n=>+n.toFixed(3)
function reviewInit(t,deferHeavy=false){
 rapidIndex=-1;rapidHighlight()
 const r=reviewOf(t)
 editReview=null
 $('#rvTags').value=(t.tags||[]).join(', ')
 if(typeof hideTagSuggestions==='function')hideTagSuggestions()
 $('#rvNote').value=r.note||''
 initReviewImage()
 $('#rvContrast').value=r.contrast??1
 $('#rvStatus').textContent=''
 reviewGrade()
 if(!deferHeavy){
  if(!t.qProfile&&!t.stack.remote)t.qProfile=t.stack.rawProfile||reviewProfile(t.stack)
  if(t.stack.remote)prepareSide(t)
  if(!r.slab)autoSlab(t)
  if(!t.qProfile){$('#rvLo').value=$('#rvHi').value=''}
  drawReviewSlab();rvList()
 }else{
  if(!t.qProfile){$('#rvLo').value=$('#rvHi').value=''}
 }
 alignHint()
}
function rvRender(s){
 const t=tomos[browsing],pose=reviewNow().pose,[w,h,d]=s.shape
 const r=reviewNow()
 $('#rvPin').setAttribute('aria-pressed',!!r.pin)
 const [u,v,n]=sliceBasis(pose.angles)
 let min=0,max=0
 for(let i=0;i<3;i++){
  const a=-pose.pivot[i]*n[i],b=(s.shape[i]-1-pose.pivot[i])*n[i]
  min+=Math.min(a,b);max+=Math.max(a,b)
 }
 pose.offset=clamp(pose.offset,min,max)
 depthBar.min=0;depthBar.max=max-min;depthBar.dataset.origin=min;depthBar.step=.01;depthBar.value=pose.offset-min
 for(const [i,row] of [...$('#rvAxes').children].entries()){
  for(const el of row.querySelectorAll('input')){
   el.min=i===3?min:-180;el.max=i===3?max:180
   if(el.type==='range'||document.activeElement!==el)el.value=rvRound(i===3?pose.offset:pose.angles[i])
  }
 }
 focusReviewAxis(rvAxis)
 const center=pose.pivot.map((a,i)=>a+pose.offset*n[i]+pose.pan[0]*u[i]+pose.pan[1]*v[i])
 const stage=$('#reviewStage'),aspect=w/h,width=Math.max(1,Math.min(stage.clientWidth,stage.clientHeight*aspect))
 const interactive=!!rvDrag||!!rvWheelActive
 const maxDim=interactive?Math.min(1024,Math.floor(Math.sqrt(2200000/(pose.img||1)))):(quality()==="Original"?1800:1024)
 const scale=Math.min(pose.zoom,quality()==="Original"&&!interactive?1:Math.max(1,width*devicePixelRatio)/w,maxDim/Math.max(w,h))
 const W=Math.max(1,Math.round(w*scale)),H=Math.max(1,Math.round(h*scale))
 const fx=w/W/pose.zoom,fy=h/H/pose.zoom,cx=W/2-.5+(w%2?0:.5/fx),cy=H/2-.5-(h%2?0:.5/fy)
 const point=(x,y)=>center.map((a,i)=>a+(x-cx)*fx*u[i]+(cy-y)*fy*v[i])
 rvFrame={point,center,u,v,n,fx,fy,cx,cy,W,H}
 const sourceQuality=quality(),full=sourceQuality==="Preview"?s.full:localDensity(t),[sx,sy,sz]=full?full.stride:[1,s.w,s.w*s.h]
 const count=pose.img||1
 let native=null
 const isAxisAlignedXY=!full&&s.remote&&count===1&&Math.abs(center[0]-Math.floor(w/2))<1e-5&&Math.abs(center[1]-Math.floor(h/2))<1e-5&&Math.abs(center[2]-Math.round(center[2]))<1e-6&&center[2]>=0&&center[2]<d&&pose.zoom===1&&Math.abs(pose.pan[0])<1e-4&&Math.abs(pose.pan[1])<1e-4&&pose.angles.every(a=>Math.abs(a)<1e-4)
 const zInt=Math.round(center[2])
 if(isAxisAlignedXY&&Math.abs(center[2]-zInt)<1e-3&&zInt>=0&&zInt<d){
  s.position[2]=zInt
  const xyFrame=exactPlane(s,0)
  if(xyFrame){
   const {w:fw,h:fh,data:fdata,low:flow,high:fhigh}=xyFrame
   const out=new Float32Array(W*H)
   const isF=fdata instanceof Float32Array
   const mScale=isF?s.gain:((fhigh-flow)*s.gain)/255
   const mBias=((isF?0:flow)-s.lo)*s.gain
   for(let y=0;y<H;y++){
    const syIdx=clamp(Math.floor(((H-1-y)+.5)*fh/H),0,fh-1)*fw
    for(let x=0;x<W;x++){
     const sxIdx=clamp(Math.floor((x+.5)*fw/W),0,fw-1)
     out[y*W+x]=fdata[syIdx+sxIdx]*mScale+mBias
    }
   }
   native=out
  }
 }
 if(!native&&!isAxisAlignedXY)native=!full&&s.remote&&refineSection(s,rvFrame,count,interactive)
 qualityLabel(s,native)
 if(!native&&s.remote&&!full){
  // Only present arrived images, never apply the new pose to the previous slice.
  const ready=completedSection
  if(ready&&ready.t===t&&ready.stack===s&&ready.id!==presentedSection){
    presentedSection=ready.id
    drawMotionSection(ready)
  }
  const mc=$('#rvMarks');if(mc.width!==W)mc.width=W;if(mc.height!==H)mc.height=H
  mc.style.width=width+'px';mc.style.height=width/aspect+'px'
  mc.getContext('2d').clearRect(0,0,W,H)
  viewXY.style.width=width+'px';viewXY.style.height=width/aspect+'px'
  $('#galleryPlane').textContent='Slicer · Z '+rvRound(center[2])+' · '+rvRound(pose.zoom)+'×'

  return
 }
 for(const c of [viewXY,$('#rvMarks')]){
  if(c.width!==W)c.width=W
  if(c.height!==H)c.height=H
  c.style.width=width+'px';c.style.height=width*h/w+'px'
 }
 $('#rvMarks').getContext('2d').clearRect(0,0,W,H)
 const g=viewXY.getContext('2d',{willReadFrequently:true}),image=g.createImageData(W,H),data=image.data
 const raw=native||new Float32Array(W*H),high=reviewTone().high
 const sample=full?i=>(voxel(full,i)-s.lo)*s.gain:i=>s.data[i]
 const dx=u[0]*fx,dy=u[1]*fx,dz=u[2]*fx
 if(!native&&quality()==="Original"&&!full)raw.fill(NaN)
 else if(!native)for(let y=0,k=0;y<H;y++){
  let [X,Y,Z]=point(0,y)
  for(let x=0;x<W;x++,X+=dx,Y+=dy,Z+=dz,k+=4){
   data[k+3]=255
   let total=0,sum=0
   for(let l=0;l<count;l++){
    const t=l-(count-1)/2,px=X+n[0]*t,py=Y+n[1]*t,pz=Z+n[2]*t
    if(full&&(sourceQuality==="Original"||full!==s.full)){const val=triDensity(full,px,py,pz);if(Number.isFinite(val)){sum+=(val-s.lo)*s.gain;total++}continue}
    if(px<-.5||py<-.5||pz<-.5||px>=w-.5||py>=h-.5||pz>=d-.5)continue
    const a=clamp((px+.5)*s.w/w-.5,0,s.w-1),b=clamp((py+.5)*s.h/h-.5,0,s.h-1),c=clamp(pz,0,d-1)
    const i=Math.round(a),j=Math.round(b),z=Math.round(c),base=i*sx+j*sy+z*sz
    const mid=sample(base)
    if(!Number.isFinite(mid))continue
    let gray=mid
    if(high){
     if(i!==a)gray+=reviewCurve(i?sample(base-sx):mid,mid,i+1<s.w?sample(base+sx):mid,a-i)
     if(j!==b)gray+=reviewCurve(j?sample(base-sy):mid,mid,j+1<s.h?sample(base+sy):mid,b-j)
     if(z!==c)gray+=reviewCurve(z?sample(base-sz):mid,mid,z+1<d?sample(base+sz):mid,c-z)
    }
    sum+=gray;total++
   }
   raw[k>>2]=total?sum/total:NaN
  }
 }
 if(interactive&&native&&!reviewTone().filter&&!reviewTone().relative)motionPixels(raw,image)
 else reviewPixels(raw,image)
 if(!interactive&&t.studio98)globalThis.Studio98?.overlay(t,viewXY.getContext('2d'),0,0,[0,0,W,H],{w:W,h:H,basis:point(0,0).map((p,i)=>[u[i]*fx,-v[i]*fy,n[i],p])})
 if(typeof drawViewScaleBar==='function')drawViewScaleBar(viewXY.getContext('2d'),W,H,t,true)
 const overlay=$('#rvMarks').getContext('2d')
 fitMarkers(true,overlay,p=>[cx+.5+qdot(qminus(p,center),u)/fx,cy+.5-qdot(qminus(p,center),v)/fy])
 s.position=center.map((a,i)=>clamp(Math.round(a),0,s.shape[i]-1))
 $('#galleryPlane').textContent='Slicer · Z '+rvRound(center[2])+' · '+rvRound(pose.zoom)+'×'+(native?'':full?' · Local':quality()==='Original'?' · Waiting':' · Preview')

 $('#rvRead').textContent=(s.remote&&!isAxisAlignedXY&&detailJob?.timing?detailJob.timing+' · ':'')+'XYZ '+center.map(rvRound).join(' / ')+' · Img '+(pose.img||1)


}
let rvRotateOn=false
$('#rvRotate').onclick=()=>{
 rvRotateOn=!rvRotateOn
 $('#rvRotate').classList.toggle('on',rvRotateOn)
 $('#rvRotate').setAttribute('aria-pressed',rvRotateOn)
 alignHint()
}
$('#rvReset').onclick=()=>{
 const s=tomos[browsing].stack;s.position=s.shape.map(n=>n>>1)
 reviewNow().pin=false;reviewNow().cursorXYZ=null;reviewNow().pose=freshPose(s);chooseView(4)
}
function rvWheel(e){
 const p=reviewNow().pose,d=Math.sign(e.deltaY)
 if(e.ctrlKey||e.metaKey)p.zoom=clamp(p.zoom*2**(-d/4),.25,32)
 else p.offset+=d*(e.shiftKey?.1:1)
 queueView()
}
function rvDown(e){
 if(viewMode!==4||!rvFrame)return
 const r=viewXY.getBoundingClientRect()
 if((pointFit||e.ctrlKey||e.metaKey)&&e.button===0){
  const p=rvFrame.point((e.clientX-r.left)*viewXY.width/r.width-.5,(e.clientY-r.top)*viewXY.height/r.height-.5)
  if(pointFit)fitPick(true,p,reviewNow().pose.angles)
  else if(p.every((a,i)=>a>=-.5&&a<tomos[browsing].stack.shape[i]-.5)){
   const pose=reviewNow().pose
   if(reviewNow().pin)placeReviewPoint(p)
   else pose.pan=[rvFrame.u,rvFrame.v].map((axis,i)=>pose.pan[i]+qdot(axis,qminus(p,rvFrame.center)))
   queueView();$('#rvBookmark').click()
  }
  return
 }
 viewXY.setPointerCapture(e.pointerId)
 rvDrag={x:e.clientX,y:e.clientY,mode:!rvRotateOn||e.button===1||e.shiftKey?'pan':e.button===2?'roll':'turn'}
}
function rvMove(e){
 if(!rvDrag||!viewXY.hasPointerCapture(e.pointerId))return
 const p=reviewNow().pose,dx=e.clientX-rvDrag.x,dy=e.clientY-rvDrag.y
 rvDrag.x=e.clientX;rvDrag.y=e.clientY
 if(rvDrag.mode==='pan'){
  if(reviewNow().pin)return
  const f=rvFrame.fx*viewXY.width/viewXY.clientWidth
  p.pan[0]-=dx*f;p.pan[1]+=dy*f
 }else{
  const delta=rvDrag.mode==='roll'?[0,0,-dx]:[dy,dx,0]
  p.angles=p.angles.map((n,i)=>(n+delta[i]*.35+540)%360-180)
 }
 queueView()
}
viewXY.oncontextmenu=e=>e.preventDefault()
function reviewProfile(s){
 const [w,h,d]=s.shape
 if(d<3)return null
 const v=s.full,[sx,sy,sz]=v?v.stride:[1,s.w,s.w*s.h]
 return densityProfile([0,0,0],s.shape,(x,y,z)=>v?voxel(v,x*sx+y*sy+z*sz):s.data[Math.floor((x+.5)*s.w/w)+s.w*Math.floor((y+.5)*s.h/h)+z*sz])
}
function autoSlab(t){return features.review.autoSlab(t,slabMargin)}
function slabText(...args){return features.review.slabText(...args)}
function drawReviewSlab(){
 const t=tomos[browsing],p=t.qProfile,r=reviewOf(t),c=$('#rvChart'),g=c.getContext('2d')
 slabMini();drawVolumeGuides();g.clearRect(0,0,c.width,c.height)
 $('#qcThickness').textContent=$('#rvThickness').textContent=slabText(t)
 $('#rvLo').disabled=$('#rvHi').disabled=!p||!!lockedReview()
 if(!p)return
 const [a,b]=r.slab.cuts,k=c.width/p.hi
 $('#rvLo').value=a;$('#rvHi').value=b-1
 $('#rvLo').max=b-1;$('#rvHi').min=a;$('#rvHi').max=p.hi-1
 g.fillStyle='#56bfb632';g.fillRect(a*k,0,(b-a)*k,c.height)
 for(const arr of [p.mean,p.spread]){
  const l=Math.min(...arr),h=Math.max(...arr)
  g.beginPath();arr.forEach((v,i)=>g.lineTo((i+.5)*k,96-(v-l)*86/(h-l||1)))
  g.strokeStyle=arr===p.mean?'#76dace':'#9aafcf';g.lineWidth=2;g.stroke()
 }
 g.fillStyle='#ffb764'
 for(const x of [a,b])g.fillRect(x*k-2,0,4,c.height)
}
function setReviewCut(...args){features.review.setReviewCut(...args);syncSlabFromReview(tomos[browsing])}
function syncSlabFromReview(t){
 const slab=t?.review?.slab
 if(!slab)return
 const active=t===currentTomo, state=t.state
 const pr=active?profile:state?.profile
 if(!pr||pr.lo!==0||pr.hi!==t.stack?.shape[2]||(active?crop:state.crop))return
 pr.cuts=slab.cuts.slice();pr.manual=slab.method==='Manual'
 const range=active?zRange:state.zRange
 if(range&&range.scope===pr.scope){
  const edges=[pr.lo,...pr.cuts,pr.hi],i=range.index
  if(edges[i]>=edges[i+1]){
   if(active){slabIndex=-1;zRange=null}else{state.slabIndex=-1;state.zRange=null}
  }else{
   Object.assign(range,{cuts:pr.cuts.slice(),start:edges[i],end:edges[i+1],manual:pr.manual})
   const point=active?P:state.P
   point[2]=clamp(point[2],range.start,range.end-1)
  }
 }
 if(active){drawSlabs();render()}
}
$('#rvAuto').onclick=()=>{if(lockedReview())return;const prev=JSON.stringify(reviewNow().slab);autoSlab(tomos[browsing]);if(prev!==JSON.stringify(reviewNow().slab)){changeReview();syncSlabFromReview(tomos[browsing])}drawReviewSlab()}
$('#rvLo').onchange=e=>setReviewCut(0,e.target.valueAsNumber)
$('#rvHi').onchange=e=>setReviewCut(1,e.target.valueAsNumber+1)
let rvCut=null
function rvCutEvent(e){
 const slab=reviewNow().slab,c=e.currentTarget
 if(!slab)return
 const value=(c.id==='rvXZ'?1-e.offsetY/c.clientHeight:e.offsetX/c.clientWidth)*tomos[browsing].stack.shape[2]
 if(e.type==='pointerdown'){
  c.setPointerCapture(e.pointerId)
  rvCut=value<(slab.cuts[0]+slab.cuts[1])/2?0:1
 }
 if(c.hasPointerCapture(e.pointerId))setReviewCut(rvCut,value)
}
$('#rvXZ').onpointerdown=$('#rvXZ').onpointermove=rvCutEvent
$('#rvChart').onpointerdown=$('#rvChart').onpointermove=rvCutEvent

function rvState(...args){return features.review.rvState(...args)}
function rvTitle(...args){return features.review.rvTitle(...args)}
function rvAngles(...args){return features.review.rvAngles(...args)}
function rvRecall(m){
 if(m.image){reviewNow().image=structuredClone(m.image);initReviewImage()}
 const s=tomos[browsing].stack
 if(m.volumeSettings)reviewNow().volume=structuredClone(m.volumeSettings)
 if(m.mode!==4)reviewNow().magnification=m.zoom
 reviewNow().pose=structuredClone(m.pose);s.position=m.cursor.slice();s.angles=m.projection.slice()
 chooseView(m.mode)
}
function rvList(){
 const root=$('#rvMarksList'),r=reviewNow()
 root.replaceChildren()
 for(const item of [...r.marks,...r.shots]){
  const row=document.createElement('div'),jump=document.createElement('button'),name=document.createElement('input'),remove=document.createElement('button')
  row.className='line';name.value=item.name;name.maxLength=80;name.setAttribute('aria-label','Label')
  name.oninput=()=>item.name=name.value
  name.onkeydown=e=>{if(e.key==='Enter')name.blur()}
  jump.textContent=(item.png?'▣ ':'◆ ')+rvRound(item.meta.xyz[2]);jump.title=rvTitle(item.meta);jump.onclick=()=>rvRecall(item.meta)
  remove.textContent='×';remove.title='Remove from list'
  remove.onclick=()=>{
   const list=item.png?r.shots:r.marks,i=list.indexOf(item)
   list.splice(i,1);rvList()
   const undo=document.createElement('button');undo.textContent='Undo removal'
   undo.onclick=()=>{list.splice(i,0,item);rvList();undo.remove()}
   root.prepend(undo)
  }
  row.append(jump,name,remove)
  if(item.png){
   const pin=deskButton(item.cover?'★':'☆',()=>{const prior=item.cover;for(const x of r.shots)x.cover=false;item.cover=!prior;touchProject();rvList()})
   pin.title='Set as Gallery cover';row.append(pin)
  }
  root.append(row)
 }
}
function rvFlush(){
 if(viewFrame){cancelAnimationFrame(viewFrame);paintView()}
}
$('#rvBookmark').onclick=()=>{
 rvFlush()
 const r=reviewNow()
 r.marks.push({name:'Mark '+(r.marks.length+1),meta:rvState(tomos[browsing])})
 rvList();touchProject()
}
async function pngWithMeta(canvas,meta){
 const png=await pngBlob(canvas)
 const payload=new Blob(['iTXtTomoSpace\0\0\0\0\0',JSON.stringify(meta)])
 const number=x=>{const a=new DataView(new ArrayBuffer(4));a.setUint32(0,x);return a.buffer}
 return new Blob([png.slice(0,-12),number(payload.size-4),payload,number(await crc32(payload)),png.slice(-12)],{type:'image/png'})
}
function rvCapture(m){
 const c=document.createElement('canvas'),g=c.getContext('2d'),w=c.width=Math.max(960,viewXY.width),h=Math.round(viewXY.height*w/viewXY.width)
 const fs=Math.ceil(w/60),line=fs+7
 c.height=h+3*line+14
 g.fillStyle='#111922';g.fillRect(0,0,w,c.height)
 m.quality={mode:quality(),source:qualitySource,width:viewXY.width,height:viewXY.height}
 m.image=structuredClone(reviewTone())
 g.save();g.filter=viewXY.style.filter||'none';g.drawImage(viewXY,0,0,w,h);g.restore()
 if(typeof drawViewScaleBar==='function'&&imageCtl('barOn')?.checked&&viewMode!==3){
  const spec=viewBarSpec(tomos[browsing])
  if(spec.error)throw Error(spec.error)
  // Redraw clean un-barred canvas first or draw scaled bar on snapshot
  const drawn=drawViewScaleBar(g,w,h,tomos[browsing],false)
  if(drawn)m.scale={length:parseFloat(drawn.label),unit:drawn.label.split(' ')[1]||'',pixels:drawn.pixels}
 }
 g.textAlign='left';g.font='600 '+fs+'px Consolas';g.fillStyle='#83e0d2'
 g.fillText('Tomo '+m.index+'    '+m.tomo,15,h+line,w-30)
 g.fillStyle='#edf3fb';g.fillText(rvTitle(m),15,h+2*line,w-30);g.fillText(rvAngles(m),15,h+3*line,w-30)
 m.outputImageSize=[w,h];return c
}
function qcText(...args){return features.review.qcText(...args)}
$('#rvExport').onclick=async()=>{
 $('#qcReceipt').textContent='Saving…'
 $('#rvExport').disabled=true
 try{
  const rows=tomos.map((t,i)=>{
   const r=t.review||{},z=startSpacing(t)?.[2],s=r.slab
   return {tags:t.tags,library:t.library,index:i+1,tomo:t.name,source:t.originalName,spacing:startSpacing(t),slab:s,thicknessNm:s&&s.method!=='Check'&&z>0?(s.cuts[1]-s.cuts[0])*z/10:null,
    done:!!r.done,grade:r.grade,thicknessRating:r.thicknessRating,alignment:r.quality,iceDamage:r.ice,decision:r.decision,note:r.note,bookmarks:r.marks,snapshots:r.shots?.map(({name,meta})=>({name,meta}))}
  })
  const blob=new Blob([JSON.stringify({format:'TomoSpace-QC-1',coordinates:'0-based XYZ voxel centers, cuts end exclusive',rows},null,2)],{type:'application/json'})
  let result
  if(serverActive()||chosen)result=saveReceipt('Summary',await saveLocal('Review.json',blob,'Summary'))
  else{downloadBlob('Review.json',blob);result='Browser download · Review.json'}
  $('#qcReceipt').textContent=$('#rvStatus').textContent=result
 }catch(e){$('#qcReceipt').textContent=$('#rvStatus').textContent=e.message}
 finally{$('#rvExport').disabled=false}
}
$('#rvSave').onclick=async()=>{
 if(appState.project.busy)return
 if(!projectField.value&&!appState.project.name)projectField.value='Review '+new Date().toISOString().slice(0,19).replace(/[T:]/g,'-')
 $('#projectReceipt').textContent='Saving…'
 const ok=await projectTask(()=>writeProject(),true)
 $('#projectReceipt').textContent=$('#projectStatus').textContent
}


let sumPageIndex=0,sumRevision=0,savingSummary=false
const summaryTools=$('#summaryTools')
const today=new Date()
$('#sumDate').value=new Date(+today-today.getTimezoneOffset()*60000).toISOString().slice(0,10)
// Older projects can contain TomoSpace's uncompressed RGB TIFF inside shot.png.
async function snapshotPreview(shot){
 const bytes=shot.png
 if(bytes[0]===73&&bytes[1]===73&&bytes[2]===42){
  const header=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const w=header.getUint32(18,true),h=header.getUint32(30,true)
  if(!w||!h||w*h>32000000||bytes.length!==152+3*w*h)throw Error('Invalid TIFF capture')
  const c=document.createElement('canvas')
  c.width=w;c.height=h
  const g=c.getContext('2d'),im=g.createImageData(w,h)
  for(let p=0,i=152;i<bytes.length;p+=4,i+=3){
   im.data[p]=bytes[i];im.data[p+1]=bytes[i+1];im.data[p+2]=bytes[i+2];im.data[p+3]=255
  }
  g.putImageData(im,0,0)
  return pngBlob(c)
 }
 return new Blob([bytes],{type:bytes[0]===255?'image/jpeg':bytes[0]===82?'image/webp':'image/png'})
}
function syncSummaryOptions(){
 const off=$('#sumUnits').value==='off'
 $('#sumLength').disabled=off||$('#sumUnits').value==='auto'
 for(const id of ['sumPos','sumStyle','sumLabel']){
  const el=$('#'+id)
  el.disabled=off
  el.parentElement.hidden=off
 }
}
function summaryRows(){
 const rows=$('#sumSource').value==='custom'?tomos.flatMap((t,i)=>(t.review?.shots||[]).map(shot=>({t,i,shot}))):tomos.map((t,i)=>({t,i,shot:t.review?.shots?.find(s=>s.summaryPick)})).filter(row=>row.t.cover||row.shot)
 const direction=[0,1,-1][$('#sumOrder').selectedIndex]
 if($('#sumOrder').selectedIndex===3){
  const rank=new Map(galleryOrder().map((idx,n)=>[idx,n]))
  rows.sort((a,b)=>rank.get(a.i)-rank.get(b.i))
 }
 if(direction)rows.sort((a,b)=>direction*a.t.name.localeCompare(b.t.name,undefined,{numeric:true}))
 return rows
}
function sumList(){
 const root=$('#summaryItems'),q=$('#sumFind').value.trim().toLowerCase()
 root.replaceChildren()
 const custom=$('#sumSource').value==='custom'
 syncSummaryOptions()
 const allShots=summaryRows().every(r=>r.shot)
 $('#sumUnits').closest('details').hidden=custom||allShots
 $('#sumTip').textContent=custom||allShots?'Snapshots retain captured scale bars.':'Scale settings apply only to center slices. Snapshots keep their own annotations.'
 for(const {i,t,shot} of summaryRows()){
  if(![t.name,shot?.name,t.review?.note].join(' ').toLowerCase().includes(q))continue
  const item=custom?shot:t
  const label=document.createElement('label'),check=document.createElement('input')
  check.type='checkbox';check.checked=item.include!==false
  check.onchange=()=>{item.include=check.checked;touchProject();sumPageIndex=0;previewSummary()}
  label.append(check)
  if(shot){
   const img=document.createElement('img')
   snapshotPreview(shot).then(blob=>{
    const url=URL.createObjectURL(blob)
    img.onload=img.onerror=()=>URL.revokeObjectURL(url);img.src=url
   }).catch(()=>img.alt='Preview unavailable')
   label.append(img)
  }
  label.append((i+1)+' · '+t.name+(shot?' · '+shot.name:''));label.title=shot?rvTitle(shot.meta):t.label||t.name;root.append(label)
  check.entry=item
  if(!custom&&t.review?.shots?.length){
   const select=document.createElement('select')
   select.className='summaryPick';select.setAttribute('aria-label','Image for '+t.name)
   select.add(new Option('Center slice',''))
   t.review.shots.forEach((s,n)=>select.add(new Option((n+1)+' · '+s.name,String(n))))
   select.value=shot?String(t.review.shots.indexOf(shot)):''
   select.onchange=()=>{
    t.review.shots.forEach((s,n)=>s.summaryPick=select.value===String(n));touchProject()
    const index=sumConfig().rows.findIndex(row=>row.t===t)
    if(index>=0)sumPageIndex=Math.floor(index/Number($('#sumLayout').value))
    touchProject();const y=root.scrollTop;sumList();root.scrollTop=y;previewSummary()
   }
   root.append(select)
  }
 }
}
function sumConfig(){
 const rows=summaryRows().filter(r=>($('#sumSource').value==='custom'?r.shot:r.t).include!==false)
 return {rows,qc:$('#sumQC').checked,custom:$('#sumSource').value==='custom',title:$('#sumTitle').value.trim()||'Tomogram summary',date:$('#sumDate').value,
 notes:$('#sumNotes').value.trim(),meta:$('#sumMeta').checked,units:$('#sumUnits').value,
 length:$('#sumLength').valueAsNumber,left:$('#sumPos').selectedIndex===1,
 outline:!$('#sumStyle').selectedIndex,label:$('#sumLabel').checked,per:+$('#sumLayout').value}
}
function summaryInfo({t,i,shot},cfg){
 const qc=cfg.qc?qcText(t):''
 if(shot)return {shot,title:(i+1)+' · '+t.name+' · '+shot.name,caption:[rvTitle(shot.meta),rvAngles(shot.meta),cfg.meta&&t.stack?('Source '+t.stack.shape.join(' × ')+' vox · '+(startSpacing(t)||[0,0,0]).map(n=>n>0?+n.toPrecision(5):'?').join(' × ')+' Å/vox'):'',qc].filter(Boolean).join(' · ')}
 const {shape,z}=t.cover
 const spacing=startSpacing(t)
 const x=spacing[0],known=Number.isFinite(x)&&x>0
 let unit=cfg.units,n=cfg.length
 if(unit==='auto'){
  unit=known?'nm':'px'
  const target=shape[0]*(known?x/10:1)*.22
  const base=10**Math.floor(Math.log10(target))
  n=[5,2,1].find(k=>k*base<=target)*base
  n=unit==='px'?Math.max(1,Math.round(n)):Number(n.toPrecision(5))
 }
 if(unit==='nm'&&!known)throw Error(t.name+' · Missing voxel size')
 const fraction=unit==='off'?0:n*(unit==='nm'?10/x:1)/shape[0]
 if(unit!=='off'&&(!Number.isFinite(fraction)||fraction<=0||fraction>.9))throw Error(t.name+' · Invalid bar length')
 const title=String(i+1).padStart(3,'0')+'   '+t.name
 const voxelText=spacing.map(a=>Number.isFinite(a)&&a>0?+a.toPrecision(5):'?').join(' × ')
 const meta=['XY · Z '+z]
 if(cfg.meta)meta.push(shape.join(' × ')+' vox',voxelText+' Å/vox')
 if(fraction)meta.push('Bar '+n+' '+unit)
 if(t.label&&tomos.some(o=>o!==t&&o.name===t.name))meta.push(t.label.split(/[\\/]/).slice(-2,-1).join(''))
 if(qc)meta.push(qc)
 return {title,caption:meta.join('   ·   '),fraction,label:n+' '+unit}
}
async function summaryCanvas(t,info,cfg){
 const bitmap=await createImageBitmap(info.shot?await snapshotPreview(info.shot):t.cover.blob)
 const canvas=document.createElement('canvas'),scale=Math.max(1,Math.min(900/bitmap.width,1800/Math.max(bitmap.width,bitmap.height)))
 const w=canvas.width=Math.round(bitmap.width*scale),h=canvas.height=Math.round(bitmap.height*scale)
 const g=canvas.getContext('2d')
 g.drawImage(bitmap,0,0,w,h);bitmap.close()
 if(info.fraction){
  const width=w*info.fraction,pad=Math.min(w*.045,h*.065),height=Math.max(1,Math.min(w*.009,h*.04))
  const left=cfg.left?pad:w-pad-width,top=h-pad-height
  g.fillStyle='#fff';g.strokeStyle='#000';g.lineWidth=Math.max(1,height*.52);g.lineJoin='round'
  if(cfg.outline)g.strokeRect(left,top,width,height)
  g.fillRect(left,top,width,height)
  if(cfg.label){
   g.font='600 '+Math.min(w*.037,h*.19)+'px Arial';g.textAlign='center'
   const half=g.measureText(info.label).width/2
   const x=clamp(left+width/2,pad+half,w-pad-half),y=top-height
   if(cfg.outline)g.strokeText(info.label,x,y)
   g.fillText(info.label,x,y)
  }
 }
 return canvas
}
function summarySub(cfg,page){
 return [cfg.date,cfg.notes,cfg.rows.length+(cfg.custom?' snapshots':' tomograms'),'Page '+(page+1)+' / '+Math.ceil(cfg.rows.length/cfg.per)].filter(Boolean).join('   ·   ')
}
async function previewSummary(){
 const rev=++sumRevision,cfg=sumConfig(),count=cfg.rows.length,pages=Math.ceil(count/cfg.per)
 sumPageIndex=clamp(sumPageIndex,0,Math.max(0,pages-1))
 const start=sumPageIndex*cfg.per,grid=$('#sumCards')
 $('#sumHeading').textContent=cfg.title;$('#sumSubtitle').textContent=count?summarySub(cfg,sumPageIndex):''
 $('#sumPageNumber').textContent=(count?sumPageIndex+1:0)+' / '+pages
 $('#sumCount').textContent=count+' selected'
 $('#sumPrev').disabled=sumPageIndex===0;$('#sumNext').disabled=sumPageIndex>=pages-1
 $('#sumExport').disabled=true
 const omitted=tomos.filter(t=>!t.cover).length
 $('#sumStatus').textContent=cfg.custom&&!count?'Select snapshots captured in View':omitted?omitted+' unavailable':''
 grid.style.gridTemplateColumns=cfg.per===4?'1fr 1fr':'1fr'
 grid.style.setProperty('--cap',cfg.per===1?'640px':'306px')
 grid.replaceChildren()
 try{
  const infos=cfg.rows.map(row=>summaryInfo(row,cfg))
  for(let i=start;i<Math.min(count,start+cfg.per);i++){
   const info=infos[i],canvas=await summaryCanvas(cfg.rows[i].t,info,cfg)
   if(rev!==sumRevision)return
   const box=document.createElement('figure'),name=document.createElement('strong'),caption=document.createElement('figcaption')
   name.textContent=info.title;caption.textContent=info.caption
   box.append(canvas,name,caption);grid.append(box)
  }
  if(rev===sumRevision)$('#sumExport').disabled=!count||savingSummary
 }catch(err){if(rev===sumRevision)$('#sumStatus').textContent=err.message}
}
$('#summaryTab').onclick=async()=>{
 if(savingSummary||opening)return
 if(!$('#startPage').hidden&&!await confirmStart())return
 galleryMode(-1);gridXY.hidden=true
 $('#galleryTab').classList.remove('on');$('#summaryTab').classList.add('on')
 $('#gallerySelect').hidden=true;$('#summaryWorkspace').hidden=$('#summaryFooter').hidden=false
 sumPageIndex=0;sumList();previewSummary()
}
$('#sumPrev').onclick=()=>{sumPageIndex--;previewSummary()}
$('#sumNext').onclick=()=>{sumPageIndex++;previewSummary()}
$('#sumAll').onclick=$('#sumNone').onclick=e=>{
 for(const box of document.querySelectorAll('#summaryItems input'))box.entry.include=box.checked=e.target.id==='sumAll'
 touchProject();sumPageIndex=0;previewSummary()
}
summaryTools.oninput=e=>{
 if(e.target.id==='sumFind'){sumList();return}
 if(e.target.closest('#summaryItems'))return
 if(['sumSource','sumOrder'].includes(e.target.id))sumList()
 syncSummaryOptions()
 sumPageIndex=0;previewSummary()
}

function wordEscape(value){
 return String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
}
async function summaryWord(cfg){
 const zip=roiArchive(''),xml=(path,s)=>zip.add(path,new Blob(['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',s]))
 const office='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
 const drawing='http://schemas.openxmlformats.org/drawingml/2006/'
 const rels=body=>'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+body+'</Relationships>'
 await xml('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
 await xml('_rels/.rels',rels('<Relationship Id="rId1" Type="'+office+'/officeDocument" Target="word/document.xml"/>'))
 const cols=cfg.per===4?2:1,cell=5100*(2/cols)
 const paragraph=(text,size,color,bold=false,space=70,br=false)=>
  '<w:p><w:pPr>'+(br?'<w:pageBreakBefore/>':'')+'<w:spacing w:before="0" w:after="'+space+'"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>'+(bold?'<w:b/>':'')+'<w:color w:val="'+color+'"/><w:sz w:val="'+size+'"/></w:rPr><w:t xml:space="preserve">'+wordEscape(text)+'</w:t></w:r></w:p>'
 const body=[],links=[]
 for(let start=0;start<cfg.rows.length;start+=cfg.per){
  body.push(paragraph(cfg.title,32,'15394A',true,60,start>0),paragraph(summarySub(cfg,start/cfg.per),19,'137A72',false,220))
  body.push('<w:tbl><w:tblPr><w:tblW w:w="10200" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="50" w:type="dxa"/><w:left w:w="90" w:type="dxa"/><w:bottom w:w="100" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>'+('<w:gridCol w:w="'+cell+'"/>').repeat(cols)+'</w:tblGrid>')
  const end=Math.min(cfg.rows.length,start+cfg.per)
  for(let i=start;i<end;i++){
   const id=i+1,row=cfg.rows[i],info=summaryInfo(row,cfg)
   $('#sumStatus').textContent='Writing '+id+' / '+cfg.rows.length
   const canvas=await summaryCanvas(row.t,info,cfg)
   const ratio=Math.min((cell-200)/canvas.width,(cfg.per===1?11600:4900)/canvas.height)
   const size='cx="'+Math.round(canvas.width*ratio*635)+'" cy="'+Math.round(canvas.height*ratio*635)+'"'
   const file='media/xy'+id+'.png'
   await zip.add('word/'+file,info.shot?.png?.[0]===137?await snapshotPreview(info.shot):await pngBlob(canvas))
   canvas.width=1
   links.push('<Relationship Id="rId'+id+'" Type="'+office+'/image" Target="'+file+'"/>')
   if(i%cols===0)body.push('<w:tr><w:trPr><w:cantSplit/></w:trPr>')
   body.push('<w:tc><w:tcPr><w:tcW w:w="'+cell+'" w:type="dxa"/></w:tcPr>',
    '<w:p><w:pPr><w:spacing w:after="90"/><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline><wp:extent '+size+'/><wp:docPr id="'+id+'" name="XY '+id+'"/><a:graphic><a:graphicData uri="'+drawing+'picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="'+id+'" name="Slice '+id+'"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId'+id+'"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext '+size+'/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>',
    paragraph(info.title,21,'15394A',true),paragraph(info.caption,17,'476174',false,120),'</w:tc>')
   if(id%cols===0)body.push('</w:tr>')
   else if(id===end)body.push('<w:tc><w:p/></w:tc></w:tr>')
  }
  body.push('</w:tbl>')
 }
 await xml('word/_rels/document.xml.rels',rels(links.join('')))
 await xml('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="'+office+'" xmlns:wp="'+drawing+'wordprocessingDrawing" xmlns:a="'+drawing+'main" xmlns:pic="'+drawing+'picture"><w:body>'+body.join('')+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="850" w:right="850" w:bottom="850" w:left="850" w:header="360" w:footer="360" w:gutter="0"/></w:sectPr></w:body></w:document>')
 return new Blob([zip.finish()],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'})
}
$('#sumExport').onclick=async()=>{
 if(savingSummary)return
 const cfg=sumConfig(),status=$('#sumStatus')
 if(!cfg.rows.length)return
 try{cfg.date=VolumeAPI.isoDate(cfg.date)}catch(e){status.textContent=e.message;return}
 const name=(cfg.title.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,80)+'_'+cfg.date+'.docx').replace(/ +/g,'_')
 savingSummary=true;$('#galleryTop').inert=summaryTools.inert=$('#summaryFooter').inert=true
 try{
  const doc=await summaryWord(cfg)
  if(chosen||serverActive())status.textContent='Saved · Summary/'+await saveLocal(name,doc,'Summary')
  else{downloadBlob(name,doc);status.textContent=name}
 }catch(err){status.textContent='Export failed · '+err.message}
 finally{savingSummary=false;$('#galleryTop').inert=summaryTools.inert=$('#summaryFooter').inert=false}
}
gallery.oncancel=e=>{e.preventDefault();closeGallery()}
const _openGal=()=>tomos.length?showGallery():$('#open').click();$('#galleryBtn').onclick=_openGal;if($('#tomoGallery'))$('#tomoGallery').onclick=_openGal
appState.tools.shortcut('summary',e=>{
 if(document.querySelector('dialog[open]')||e.target.closest('textarea,select,[contenteditable],input:not([type=range]):not([type=checkbox])'))return
 if(e.key==='Enter'&&(movePreview||selectionPending)){
  e.preventDefault();e.stopImmediatePropagation()
  if(movePreview)finishMove(true);else settleSelectionMove(true)
 }else if(!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.key.toLowerCase()==='g'){
  e.preventDefault();e.stopImmediatePropagation();$('#galleryBtn').click()
 }
},true)
function cancelPartialMeasure(e){
 if(!measuring||!e.target.matches('article canvas,#sliceCanvas')||!(ruler?.waiting||drag?.ruler||drag?.sliceMeasure))return
 if(e.type==='mousedown'&&e.button!==2)return
 e.preventDefault();e.stopImmediatePropagation()
 if(drag?.before)Object.assign(ruler,drag.before)
 else ruler=null
 if(drag?.ruler||drag?.sliceMeasure)drag=null
 render()
}
window.addEventListener('pointerdown',e=>{if(e.button===2)cancelPartialMeasure(e)},true)
window.addEventListener('mousedown',cancelPartialMeasure,true)
window.addEventListener('contextmenu',e=>{
 if(measuring&&e.target.matches('article canvas,#sliceCanvas'))e.preventDefault()
 cancelPartialMeasure(e)
},true)
$('#galleryTab').onclick=()=>$('#startPage').hidden?showGallery():confirmStart()
$('#viewTab').onclick=async()=>{
 if(!$('#startPage').hidden){
  if(!await confirmStart())return
  if(!chosenViews().length)return
  if(!gallery.open||!$('#startPage').hidden||browsing>=0)return
 }
 const list=chosenViews()
 if(list.length)showXY(list[0])
}
$('#galleryNext').onclick=()=>stepGallery(1)
$('#galleryPrev').onclick=()=>stepGallery(-1)
$('#galleryClose').onclick=closeGallery
$('#viewFocus').onclick=()=>{
 $('#galleryView').classList.remove('hideTools','hideReviewLabels')
 setReviewDock(true)
 const on=$('#galleryView').classList.toggle('viewFocus')
 $('#viewFocus').textContent=on?'Panels':'Focus';queueView()
}
$('#goNavigate').onclick=()=>navigateXY()
$('#galleryAdd').onclick=e=>window.triggerAddTomos(e)
$('#addFirst').onclick=e=>window.triggerAddTomos(e)
let importTail=Promise.resolve(),importPending=0
function enqueueImport(load){
 const dir=directoryKey,project=appState.project.id,target=importTarget&&{...importTarget}
 const note=$('#batchNote')
 const report=()=>{note.textContent=importPending?importPending+' batches queued':''}
 if(!importPending)note.title=''
 importPending++;report()
 const run=async()=>{
  const valid=()=>dir===directoryKey&&project===appState.project.id
  try{
   if(!valid())throw Error('Workspace changed. Re-add this batch.')
   const entries=await load()
   if(!valid())throw Error('Workspace changed. Check the original Library.')
   if(entries.length)await appendTomos(entries,target)
  }catch(e){note.title+=(note.title?' · ':'')+e.message}
  finally{importPending--;report();if(!importPending&&note.title)note.textContent=note.title}
 }
 importTail=importTail.then(run,run)
 return importTail
}
function addTomos(entries){return enqueueImport(()=>entries)}
async function appendTomos(entries,target){
 const keys=new Set(tomos.map(t=>sourceGrid(t).label).filter(Boolean))
 const before=entries.length
 entries=entries.filter(t=>{if(!t.label)return true;if(keys.has(t.label))return false;keys.add(t.label);return true})
 if(before!==entries.length){const msg=(before-entries.length)+' duplicate paths skipped · '+entries.length+' new';startMessage.textContent=msg;deskTask('Import').finish(msg)}
 if(!entries.length)return
 if(switching||applyingStart)throw Error('Finish the active operation and retry this batch.')
 const inStart=gallery.open&&!$('#startPage').hidden
 if(warming&&warmAbort.signal.aborted)await warmTask
 for(const t of entries){
  t.originalName??=t.name
  if(inStart)t.inGallery=false
  else if(t.inGallery===undefined)t.inGallery=true
 }
 const dir=directoryKey,project=appState.project.id
 if(!inStart)await registerSources(entries,target||{})
 if(dir!==directoryKey||project!==appState.project.id)throw Error('Workspace changed. Check the original Library.')
 if(warming&&warmAbort.signal.aborted)await warmTask
 const offset=tomos.length
 for(const t of entries)tomos.push(t)
 qualityControls()
 if(warming)entries.forEach((entry,i)=>appendGalleryTile(entry,offset+i))
 if(entries.length>1)showTool('')
 listTomos()
 if(inStart&&offset&&gridXY.querySelectorAll(':scope > button').length===tomos.length&&warming){
  for(let i=offset;i<tomos.length;i++){
   const row=document.createElement('button'),t=tomos[i];row.className='startCols'
   row.onclick=e=>{if(e.detail===2&&flushBin())editStartName(t,i);else pickStart(i,e)}
   $('#startRows').append(row);drawStartRow(t,i)
  }
  syncGallerySelection();return
 }
 showGallery()
 if(inStart)openStart()
 else if(offset===0&&entries.length===1){
  const first=tomos[0]
  first.selected=true
  if(!first.stack){
   try{
    if((await inspectInput(first))?.large)await compactCover(first,new AbortController().signal)
    else await warmTask
   }catch{}
  }
  syncGallerySelection()
  if(gallery.open&&first.stack&&tomos[0]===first&&browsing<0)showXY(0)
 }
}
window.triggerAddTomos=async e=>{
 if(opening)return
 const cleanTarget=importTarget?{...importTarget,project:String(importTarget.project||'').split(' · ')[0].trim()}:importTarget
 if(local?.desktop===false&&window!==window.top&&window.parent?.pickForStart){
  window.parent.pickForStart(directoryKey,cleanTarget);return
 }
 if(local&&!e?.shiftKey){
  try{
   const entries=JSON.parse(await postLocal('/pick/volumes',''))
   await addTomos(entries);return
  }catch(err){
   tomoNote.textContent=err.message
   if(window!==window.top&&window.parent?.pickForStart){
    window.parent.pickForStart(directoryKey,cleanTarget);return
   }
  }
 }
 if(!window.showOpenFilePicker)return $('#file').click()
 try{
  const handles=await window.showOpenFilePicker({multiple:true,types:[{description:'MRC volume',accept:{'application/octet-stream':['.mrc','.rec','.map','.st']}}]})
  await addTomos(handles.map(handle=>({name:handle.name,handle})))
 }catch(err){if(err.name!=='AbortError')$('#file').click()}
}
$('#open').onclick=e=>window.triggerAddTomos(e)
$('#file').onchange=e=>{
 const files=Array.from(e.target.files);e.target.value=''
 addTomos(files.map(file=>({name:file.name,file})))
}
$('#tomoAdd').onclick=e=>window.triggerAddTomos(e)
tomoList.onchange=()=>switchTomo(tomos[tomoList.selectedIndex])
$('#tomoPrev').onclick=()=>switchTomo(tomos[tomos.indexOf(currentTomo)-1])
$('#tomoNext').onclick=()=>switchTomo(tomos[tomos.indexOf(currentTomo)+1])
$('#tomoRemove').onclick=()=>{
 const old=currentTomo,i=tomos.indexOf(old)
 if(i<0||tomos.length<2)return
 ask('Remove '+old.name+' and its session annotations from the list? Files stay on disk.','Remove',async()=>{
  if(currentTomo!==old)return
  if(await switchTomo(tomos[i+1]||tomos[i-1])){tomos.splice(i,1);listTomos()}
 })
}
async function switchTomo(entry,navigate=false,progress=null){
 if(!entry||switching||entry===currentTomo)return false
 if(drag||draw||pending||ruler?.waiting||exporting||writing||capturing){
  tomoNote.textContent='Finish the current operation first';listTomos();return false
 }
 const keepModel=modOn&&!navigate
 if(typeof oblique!=='undefined'){oblique._obCtrl?.abort();oblique._obCtrl=null;oblique._obKey=null;oblique._obInFlight=false;oblique._obPending=null}
 switching=true;$('#voxel').disabled=$('#open').disabled=true
 $('main').inert=$('header').inert=true
 tomoNote.textContent='Loading · '+entry.name
  try{
   let loaded=entry.resumeVolume||localDensity(entry)
   let handle=entry.handle||null
   if(!loaded&&local?.streaming&&entry.index==null&&entry.library?.id&&typeof catalogCall==='function'){
    try{const opened=await catalogCall('open',{items:[{id:entry.library.id}]});if(opened?.[0]?.index!=null)entry.index=opened[0].index;}catch{}
   }
   if(!loaded&&local?.streaming&&entry.index!=null){
    if(progress)progress(.2)
    const hdr=await inspectInput(entry)
    if(hdr?.shape?.length===3){
     const [nx,ny,nz]=hdr.shape
     const midZ=Math.floor(nz/2)
     if(progress)progress(.5)
     const mid=cachedPlane(cineKey(entry,0,midZ,'float'))||
       (quality()!=='Original'&&cachedPlane(cineKey(entry,0,midZ,'display')))||
       await getPlane(entry,0,midZ,new AbortController().signal,quality()==='Original'?'float':'display')
     const low=Number.isFinite(mid?.low)?mid.low:0
     const high=Number.isFinite(mid?.high)&&mid.high>low?mid.high:low+1
     const cache=new Map()
     let firstXY=null
     if(mid?.data&&mid.data.length===nx*ny){
      firstXY=flipStreamPlane(mid.data,nx,ny,mid.low,mid.high)
      cache.set('XY/'+midZ+'/0/Mean',firstXY)
     }
     loaded={
      streaming:true,entry,shape:[nx,ny,nz],stride:[1,nx,nx*ny],
      mode:hdr.mode??2,
      le:hdr.le??true,
      order:(hdr.order||[1,2,3]).slice(),
      header:hdr.headerBytes?new DataView(hdr.headerBytes):new DataView(new ArrayBuffer(1024)),
      disk:(hdr.disk||hdr.spacing||[1,1,1]).slice(),
      grid:(hdr.grid||[nx,ny,nz]).slice(),
      origin:(hdr.origin||[0,0,0]).slice(),
      spacing:(hdr.spacing||[1,1,1]).slice(),
      min:low,max:high,sampleMin:low,sampleMax:high,
      center:(low+high)/2,width:Math.max(high-low,1e-6),
      blocks:[],file:{name:entry.name,size:hdr.size||entry.size||0},
      _cache:cache,_bytes:planeCost(firstXY),_inflight:[null,null,null],_pendingKey:[null,null,null],
      _lastPlane:[null,null,firstXY]
     }
     if(progress)progress(1)
    }
   }
   if(!loaded){
    const f=await entryFile(entry,undefined,progress ? fraction=>progress(fraction*.8) : undefined)
    loaded=await readMRC(f,progress ? fraction=>progress(.8+fraction*.2) : undefined)
   }
  if(dirtyModel){await flushModel();if(dirtyModel)throw Error('Model not saved')}
  slicerMode(false)
  rememberTomo()
  resetAutosave()
  if(modOn)modelMode(false)
  modSource=undefined;objects=[];modHistory=[];obj=null;instance=-1;singleInstance();endClassify()
  releaseRenderers()
  currentTomo=entry;if(typeof showNavMarks==='function')showNavMarks()
   if(!loaded.streaming&&local?.streaming&&entry.index!=null&&!originalJob(entry)&&loaded.file.size>=streamThreshold){
    originals.set(entry,{t:entry,stamp:entry.stamp,volume:loaded,file:loaded.file,done:true,
     bytes:(loaded.blocks||[]).reduce((n,b)=>n+b.byteLength,0),used:performance.now(),controller:new AbortController(),ready:Promise.resolve()})
   }
  trimOriginals()
  if(entry.state)loaded.spacing=entry.state.spacing.slice()
  if(entry.calibration&&!entry.state)loaded.spacing=entry.calibration.slice()
  loaded.sessionCalibration=!!entry.calibration;loaded.name=entry.name
  resetNavState(loaded,handle,entry)
  closeStar();exportMenu(false);$('#starTomo').value=''
  D.splice(0,3,...volume.shape)
  for(const v of views){v.realKey=null;v.real=null;v.raw=null;v.planeKey=null;v.densitySlice=null;v.histogram=null;v.processed=null}
  $('small').textContent=entry.name+(entry.variant?' · '+gridTitle(entry):'')
  if(typeof navCinema!=='undefined')navCinema.sync()
  $('#dims').textContent=D.join(' × ')+' vox'
  $('#controls').hidden=false
  $('#status').textContent=(volume.streaming?'Stream · On-demand':'Mode '+volume.mode)+(entry.calibration?' · Session only':' · File header')
  $('#depth').value=$('#slImg').value=1;$('#slMode').value='Mean';resetLevels();imageView=views[0]
  roiFolders=['Common'];roiFolder='Common';roiAnchor=null;$('#roiScope').value='folder'
  rowSelection.measure.clear();rowSelection.roi.clear()
  resetFolders();measures=[];measureUndo=[];managerUndo=[];listSignature='';$('#measureStatus').replaceChildren()
  crop=false;items=[];current=-1;enabled=false;removed=[];pending=false;picked=false;$('#report').replaceChildren();listItems();$('#reset').click();toggle(null)
  const state=entry.state
  if(!state){arrangePlanes(0);selectView(0)}
  restoreTomo(state);if(state?.renderStyle)$('#renderStyle').value=state.renderStyle;entry.state=null;entry.failed=false
  if(state?.imageStack){
   logbook=state.logbook;imageStack=state.imageStack;nextImage=state.nextImage;refreshHistory()
   ;({zRange,slabIndex,profile,returnScope}=state)
   drawStack();useImage(state.currentImage,false);drawSlabs()
  }else{
   if(entry.annotationLabels?.length){layers=entry.annotationLabels;activeLayer=layers[0];paintRevision++;paintList()}
   initStack()
  }
  delete entry.annotationLabels
  if(!state?.model&&entry.annotationObjects){
   modSource=volume;objects=entry.annotationObjects;obj=objects[0]||null;instance=-1;singleInstance()
  }
  delete entry.annotationObjects
  applyGridCopies(entry)
  if(keepModel)modelMode(true)
  if(state)views.forEach((v,i)=>Object.assign(v,state.planes[i]))
  render()
  document.documentElement.classList.add('hasTomo')
  tomoNote.textContent=''
  return true
 }catch(err){
  entry.failed=true
  showTool('tomoPanel')
  tomoNote.textContent=$('#status').textContent='Open failed · '+entry.name+' · '+err.message
  if(entry!==currentTomo){
   const drop=document.createElement('button')
   drop.textContent='Remove '+entry.name
   drop.onclick=()=>ask('Remove '+entry.name+' from the list? Files stay on disk.','Remove',()=>{
    if(tomos.includes(entry)&&entry!==currentTomo)tomos.splice(tomos.indexOf(entry),1)
    tomoNote.textContent='';listTomos()
   })
   tomoNote.append(drop)
  }
  return false
 }finally{
  switching=false;$('main').inert=$('header').inert=false
  $('#open').disabled=false;$('#voxel').disabled=false;listTomos();updatePanel()
 }
}
$('#depth').onchange=e=>{e.target.value=clamp(2*Math.floor(+e.target.value/2)+1,1,101);render()}
$('#mode').onchange=render



// Reduce complete cubes in storage order; scalar binning commutes with axis permutations.


$('#binVolume').onclick=async()=>{
 const status=$('#binStatus'),factor=$('#binFactor').valueAsNumber
 if(!volume||exporting||writing||capturing||$('#open').disabled)return
 if(!Number.isInteger(factor)||factor<2||factor>Math.min(...D)){
  status.textContent='Integer · 2–'+Math.min(...D);return
 }
 exporting=true;$('#open').disabled=$('#voxel').disabled=true;updatePanel()
 try{
  status.textContent='Binning…'
  await new Promise(done=>setTimeout(done,0))
  const blob=await monitorRun('Bin · '+volume.name,()=>binMRC(volume,factor,n=>status.textContent='Binning '+n+'%'))
  const name=modelStem()+'_bin'+factor+'.mrc'
  status.textContent='Saving…'
  if(chosen||serverActive()){
   const saved=await saveLocal(name,blob,'Volume')
   status.textContent='Saved · Volume/'+saved
   if(currentTomo&&!currentTomo.variant&&await registerBin(currentTomo,saved,factor,binInfo(currentTomo)||1))status.textContent+=' · Available in Gallery'
  }
  else{downloadBlob(name,blob);status.textContent=name}
 }catch(err){status.textContent='Bin failed · '+err.message}
 finally{exporting=false;$('#open').disabled=$('#voxel').disabled=false;updatePanel()}
}

$('#exportMRC').onclick=async()=>{
 if(exporting||!volume||!picked||!visible()||draw||pending)return
 const report=$('#report')
 exporting=true;$('#exportMRC').disabled=true;$('#open').disabled=true;$('#voxel').disabled=true
 try{
  const info={...cropInfo(volume,copy(R),items[current].name),folder:items[current].folder,label:items[current].label}
  report.textContent='Preparing '+info.file
  const blob=await monitorRun('Crop · '+volume.name,()=>cropMRC(volume,info,n=>report.textContent='Cropping '+n+'%'))
  if(chosen||local){
   try{
   const actual=await saveLocal(info.file,blob)
   info.file=actual
   const meta=await saveLocal(actual.slice(0,-4)+'.roi.json',new Blob([JSON.stringify(info,null,2)]))
   report.textContent='Saved · ROI/'+actual+' + '+meta
   return
   }catch(err){
    report.textContent='Export incomplete · '+err.message
    for(const [label,name,data] of [['Download MRC',info.file,blob],['Download JSON',info.file.slice(0,-4)+'.roi.json',new Blob([JSON.stringify(info,null,2)])]]){
     const btn=document.createElement('button');btn.textContent=label;btn.onclick=()=>downloadBlob(name,data);report.append(btn)
    }
    return
   }
  }
  const link=document.createElement('a')
  link.href=URL.createObjectURL(blob);link.download=info.file;link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),60000)
  const json=document.createElement('a')
  json.href='data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(info,null,2))
  json.download=info.file.replace(/\.mrc$/,'.roi.json');json.textContent='Download coordinates · JSON'
  report.replaceChildren(info.file+' · Start XYZ ['+info.start.join(', ')+']',document.createElement('br'),json)
 }catch(err){report.textContent='Export failed · '+err.message}
 finally{exporting=false;$('#open').disabled=false;$('#voxel').disabled=false;updatePanel()}
}

// A single stored ZIP keeps the ROI directory intact on browsers without directory access.
const crcTable=Uint32Array.from({length:256},(_,x)=>{
 for(let k=0;k<8;k++)x=(x>>>1)^((x&1)?0xedb88320:0)
 return x
})

async function crc32(blob){
 let c=0xffffffff
 for(let p=0;p<blob.size;p+=4194304){
  const part=new Uint8Array(await blob.slice(p,p+4194304).arrayBuffer())
  for(let i=0;i<part.length;i++)c=(c>>>8)^crcTable[(c^part[i])&255]
 }
 return (~c)>>>0
}
function record(...fields){
 const buf=new ArrayBuffer(fields.reduce((n,[size])=>n+size,0)),d=new DataView(buf)
 let pos=0
 for(const [size,value] of fields){
  if(size===8)d.setBigUint64(pos,BigInt(value),true)
  else if(size===4)d.setUint32(pos,value,true)
  else d.setUint16(pos,value,true)
  pos+=size
 }
 return buf
}
function roiArchive(prefix='ROI/'){
 const files=[],directory=[],limit=0xffffffff,now=new Date()
 const time=(now.getHours()<<11)|(now.getMinutes()<<5)|(now.getSeconds()>>1)
 const date=((now.getFullYear()-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate()
 let offset=0
 return {
  async add(file,blob){
   const path=new TextEncoder().encode(prefix+file),large=blob.size>=limit,wide=offset>=limit,crc=await crc32(blob)
   const bytes=Math.min(limit,blob.size)
   const info=[[2,wide||large?45:20],[2,2048],[2,0],[2,time],[2,date],[4,crc],[4,bytes],[4,bytes],[2,path.length]]
   const sizes=large?[[8,blob.size],[8,blob.size]]:[]
   const localExtra=large?record([2,1],[2,16],...sizes):new ArrayBuffer(0)
   const local=record([4,0x04034b50],...info,[2,localExtra.byteLength])
   const fields=wide?[...sizes,[8,offset]]:sizes
   const extra=fields.length?record([2,1],[2,fields.length*8],...fields):new ArrayBuffer(0)
   const central=record([4,0x02014b50],[2,45],...info,[2,extra.byteLength],[2,0],[2,0],[2,0],[4,0],[4,wide?limit:offset])
   directory.push(new Blob([central,path,extra]))
   files.push(local,path,localExtra,blob)
   offset+=local.byteLength+path.length+localExtra.byteLength+blob.size
  },
  finish(){
   const n=directory.length,cd=new Blob(directory),wide=n>=65535||offset>=limit||cd.size>=limit
   files.push(cd)
   if(wide)files.push(record([4,0x06064b50],[8,44],[2,45],[2,45],[4,0],[4,0],[8,n],[8,n],[8,cd.size],[8,offset]),
    record([4,0x07064b50],[4,0],[8,offset+cd.size],[4,1]))
   files.push(record([4,0x06054b50],[2,0],[2,0],[2,Math.min(65535,n)],[2,Math.min(65535,n)],
    [4,Math.min(limit,cd.size)],[4,Math.min(limit,offset)],[2,0]))
   return new Blob(files,{type:'application/zip'})
  }
 }
}
async function freshFolder(root){
 for(let i=1;i<=9999;i++){
  const name='Batch_'+String(i).padStart(3,'0')
  try{
   const dir=await root.getDirectoryHandle(name,{create:true})
   if((await dir.keys().next()).done)return dir
  }catch(e){if(e.name!=='TypeMismatchError')throw e}
 }
 throw Error('Choose another parent folder.')
}
async function writeNew(dir,name,blob){
 try{
  await dir.getFileHandle(name)
  throw Error('File already exists: '+name)
 }catch(e){if(e.name!=='NotFoundError')throw e}
 const h=await dir.getFileHandle(name,{create:true})
 const w=await h.createWritable({mode:'exclusive'})
 try{await w.write(blob);await w.close()}catch(err){try{await w.abort()}catch{}throw err}
 if((await h.getFile()).size!==blob.size)throw Error('Size check failed: '+name)
}
async function exportAll(zipOnly=false){
 if(!volume||exporting||!roiSelected().length||pending||$('#open').disabled)return
 const v=volume,report=$('#report'),stem=v.name.replace(/\.[^.]+$/,'')
 const useServer=!!serverActive()&&!zipOnly
 const zip=zipOnly||(!local&&!chosen&&!window.showDirectoryPicker)?roiArchive():null
 let dir=null,done=0
 exporting=true;$('#open').disabled=true;$('#voxel').disabled=true
 updatePanel()
 try{
  const rows=roiSelected().map(m=>({index:items.indexOf(m)+1,folder:m.folder,label:m.label,...cropInfo(v,copy(m.bounds),m.name)}))
  const manifest={source:v.name,shapeXYZ:v.shape,voxelSizeAngstrom:v.disk,units:rows[0].units,
   formula:rows[0].formula,count:rows.length,items:rows}
  const jsonName=stem+'_ROIs.json'
  if(useServer)dir={name:await postLocal('/batch',null)}
  else if(!zip){
   report.textContent='Choose a parent folder for ROI…'
   const root=chosen||await window.showDirectoryPicker({mode:'readwrite',id:'tomospace-output'})
   if(!chosen){chosen=root;setDestination();$('#outputSettings').open=false}
   dir=await freshFolder(await root.getDirectoryHandle('ROI',{create:true}))
  }
  const save=(name,blob)=>useServer?saveLocal(name,blob,dir.name):zip?zip.add(name,blob):writeNew(dir,name,blob)
  for(const row of rows){
   const show=n=>{report.textContent=(done+1)+' / '+rows.length+' · '+row.file+' · '+n+'%'}
   show(0)
   const blob=await cropMRC(v,row,show)
   show(100)
   await save(row.file,blob)
   done++
  }
  await save(jsonName,new Blob([JSON.stringify(manifest,null,2)],{type:'application/json'}))
  if(zip){
   const a=document.createElement('a')
   a.href=URL.createObjectURL(zip.finish());a.download=stem+'_ROI.zip'
   a.textContent='Download ZIP again';a.click()
   report.replaceChildren(done+' MRC files + '+jsonName+' in ROI/ · ',a)
   setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},300000)
  }else report.textContent='ROI/'+dir.name+'/ · '+done+' MRC files + '+jsonName
 }catch(err){
  if(!dir&&err.name==='AbortError'){report.textContent='Folder selection cancelled.';return}
  report.textContent=(dir?dir.name+'/ · '+done+' complete. Batch incomplete. ':'Export failed. ')+err.message
  if(!zip){
   const retry=document.createElement('button')
   retry.textContent='Download all as ZIP';retry.onclick=()=>exportAll(true)
   report.append(retry)
  }
 }finally{exporting=false;$('#open').disabled=false;$('#voxel').disabled=false;updatePanel()}
}
$('#batch').onclick=()=>exportAll()

$('#browse').onclick=browse
$('#defaultPath').onclick=()=>{chosen=null;directoryKey='';if(local)local.path=defaultRoot;offline=false;setDestination();if(modSource===volume)changedModel();$('#outputSettings').open=false;$('#pathNote').replaceChildren()}
setDestination()
// Explicit zoom is CSS pixels per source pixel. Null keeps the view fitted.
function zoomTarget(){
 if(oblique.on)return oblique
 return views.find(v=>v.c.parentElement.classList.contains('big'))||views[selected]
}
function currentScale(v){
 return v.zoom??v.fit??1
}
function syncZoom(){
 const bar=oblique.on?$('#sliceViewport .bar'):($('article.big .bar')||views[0].c.parentElement.firstChild)
 const tools=$('#zoomTools')
 if(tools.parentNode!==bar)bar.append(tools)

 const v=zoomTarget(),field=$('#zoomValue')
 $('#zoomTarget').textContent=v===oblique?'Slicer':v.a?planeName(v):'3D'
 if(document.activeElement!==field)field.value=+currentScale(v).toPrecision(5)
 $('#zoomFit').title='Fit and recenter all views';$('#zoomFit').classList.toggle('on',views.every(t=>t.zoom==null&&!t.pan.some(Boolean))&&(!oblique.on||v.zoom==null))
}
function resetZoom(){
 for(const v of [...views,oblique]){v.zoom=null;v.pan=[0,0];v.linkRatio=null;v.manualAboveLimit=false;v.detail=v.manualDetail=v.followParticle=false}
}
function changeZoom(next){
 const v=zoomTarget()
 if(next!==null&&(!Number.isFinite(next)||next<=0)){syncZoom();return}
 const before=currentScale(v)
 if(modOn&&v!==oblique&&v!==views[primary])v.manualDetail=true
 v.detail=false
 v.zoom=next==null?null:clamp(next,.001,512)
 const after=currentScale(v)
 if(modOn&&v===views[0]&&obj?.shown&&!obj.type&&obj.items[instance]){
  followParticle()
  for(const aux of views.filter(a=>a.followParticle)){
   if(aux.manualAboveLimit)continue
   // Keep the unclipped ratio so reversing XY zoom doesn't prematurely shrink a capped plane.
   aux.linkRatio??=currentScale(aux)/before
   aux.zoom=next==null?null:clamp(aux.linkRatio*after,.001,8)
   if(next==null)aux.linkRatio=null
   aux.manualDetail=true;aux.detail=false
  }
 }
 if(v===views[1]||v===views[3]){
  v.linkRatio=null
  v.manualAboveLimit=next!=null&&after>8
 }
 if(next==null)v.pan=[0,0]
 else{
  // Keep the point under the crosshair stationary while zooming.
  const pan=v.pan
  let u=0,t=0
  if(v===oblique){
   u=v.cursor[0]+Math.floor(v.w/2)+.5-v.w/2
   t=-(v.cursor[1]+Math.floor(v.h/2)+.5-v.h/2)
  }else if(v.a){
   const [i,j]=v.a,[lo,hi]=viewBox()
   u=P[i]+.5-(lo[i]+hi[i])/2;t=(lo[j]+hi[j])/2-P[j]-.5
  }
  v.pan=[u,t].map((d,i)=>{
   const anchor=pan[i]+d*before,limit=(i?v.c.height:v.c.width)/2
   return Math.abs(anchor)<limit?anchor-d*after:pan[i]*after/before
  })
 }
 syncZoom()
 if(v===oblique){
  finishSlice(true)
 }else render()
}
function stepZoom(sign){
 const z=currentScale(zoomTarget())
 const steps=[.001,.002,.005,.01,.02,.04,.0625,.1,.125,.2,.25,1/3,.5,2/3,.8,1,1.25,1.5,2,2.5,3,4,5,6,8,10,12,16,24,32,48,64,96,128,192,256,384,512]
 changeZoom(sign>0?steps.find(n=>n>z*1.00001)??512:steps.reverse().find(n=>n<z*.99999)??.001)
}
$('#zoomIn').onclick=()=>stepZoom(1)
$('#zoomOut').onclick=()=>stepZoom(-1)
$('#zoomFit').onclick=()=>{resetZoom();render()}
const zoomField=$('#zoomValue')
zoomField.onfocus=()=>zoomField.select()
zoomField.onblur=()=>{
 const n=zoomField.valueAsNumber
 if(Number.isFinite(n)&&n>0&&n!==+currentScale(zoomTarget()).toPrecision(5))changeZoom(n)
 else syncZoom()
}
zoomField.onkeydown=e=>{
 e.stopPropagation()
 if(e.key==='Enter'||e.key==='Escape'){
  e.preventDefault()
  if(e.key==='Escape')zoomField.value=''
  zoomField.blur()
 }
}
function zoomKey(e){
 if(e.ctrlKey||e.metaKey||e.altKey||e.target.matches('input:not([type=range]):not([type=checkbox]),textarea,select')||e.target.isContentEditable)return false
 const sign=['+','='].includes(e.key)||e.code==='NumpadAdd'?1:e.key==='-'||e.code==='NumpadSubtract'?-1:0
 if(!sign)return false
 e.preventDefault();stepZoom(sign);return true
}
function barOnScreen(v){
 scaleBar(v,v.g,0,v.c.height,v.transform.s)
}


// Native files use zero-based voxel centers on every axis.
const modelStatus=$('#modelStatus'),modelAuto=$('#modelAuto')

function modelStem(...args){return features.model.modelStem(...args)}
function particleCoordinates(...args){return features.model.particleCoordinates(...args)}
function nativeModel(...args){return features.model.nativeModel(...args)}
function validateModel(...args){return features.model.validateModel(...args)}
// IMOD V1.2 big endian. X/Y pixel centers are half-integers in IMOD.
function encodeMod(...args){return features.model.encodeMod(...args)}
function decodeMod(...args){return features.model.decodeMod(...args)}


let saveTimer=0,autoQueue=Promise.resolve(),modelRevision=0,dirtyModel=false,autoName=''
const recoveryKey=()=>JSON.stringify([source(),D,volume?.offsetXYZ,volume?.file.size,volume?.file.lastModified,currentTomo?.label])
// Both v1 variants used the same name but created only one store.
function recoveryTransaction(store,key,value,remove=false){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open('TomoSpaceRecovery',2)
  let blocked=false
  req.onupgradeneeded=()=>{
   for(const name of ['sessions','models'])
    if(!req.result.objectStoreNames.contains(name))req.result.createObjectStore(name)
  }
  req.onerror=()=>reject(req.error)
  req.onblocked=()=>{blocked=true;reject(Error('Close other TomoSpace tabs to upgrade recovery storage.'))}
  req.onsuccess=()=>{
   const db=req.result
   if(blocked){db.close();return}
   db.onversionchange=()=>db.close()
   try{
    const tx=db.transaction(store,!remove&&value===undefined?'readonly':'readwrite'),st=tx.objectStore(store)
    const result=remove?st.delete(key):value!==undefined?st.put(value,key):key==null?st.getAllKeys():st.get(key)
    tx.oncomplete=()=>resolve(result.result)
    tx.onabort=()=>reject(tx.error||Error('Recovery transaction failed.'))
   }catch(e){reject(e)}finally{db.close()}
  }
 })
}
function recoveryStore(key,text){return recoveryTransaction('models',key,text)}
function changedModel(){
 if(modSource!==volume)return
 touchProject()
 dirtyModel=true;modelRevision++
 modelAuto.textContent='Pending'
 if(!saveTimer)saveTimer=setTimeout(flushModel,600)
}
function flushModel(){
 clearTimeout(saveTimer);saveTimer=0
 if(!dirtyModel||modSource!==volume)return autoQueue
 const key=recoveryKey(),text=nativeModel(false),rev=modelRevision,dir=chosen,server=serverActive(),destination=directoryKey
 if(!autoName)autoName=modelStem()+'.'+crypto.randomUUID().slice(0,12)+'.autosave.json'
 const name=autoName
 autoQueue=autoQueue.then(async()=>{
  let disk=false,browser=false
  try{
   if(dir){
    const folder=await dir.getDirectoryHandle('Model',{create:true})
    const file=await folder.getFileHandle(name,{create:true})
    const out=await file.createWritable()
    try{await out.write(text);await out.close()}catch(err){await out.abort().catch(()=>{});throw err}
    disk=true
   }else if(server){
    await postLocal('/autosave/Model/'+encodeURIComponent(name),new Blob([text]),destination);disk=true
   }
  }catch(err){if(rev===modelRevision)modelStatus.textContent='Autosave · '+err.message}
  if(!disk&&!dir&&!server)try{await recoveryStore(key,text);browser=true}catch{}
  if(rev!==modelRevision)return
  dirtyModel=!(disk||browser)
  modelAuto.textContent=disk?'Autosaved':browser?'Browser copy':'Save failed'
  modelAuto.title=disk?'Model/'+name:''
 })
 return autoQueue
}
function resetAutosave(){
 modelRevision++;dirtyModel=false;autoName='';clearTimeout(saveTimer);saveTimer=0
 modelAuto.textContent='Auto';modelAuto.title='';modelStatus.textContent=''
}
window.addEventListener('beforeunload',e=>{
 if(dirtyModel){flushModel();e.preventDefault();e.returnValue=''}
})
document.addEventListener('visibilitychange',()=>{if(document.hidden&&dirtyModel)flushModel()})
// Coordinate STAR interchange, without fabricating acquisition or refinement metadata.
function starSpacing(...args){return features.model.starSpacing(...args)}
function starValue(...args){return features.model.starValue(...args)}
function encodeStar(...args){return features.model.encodeStar(...args)}
function readStar(...args){return features.model.readStar(...args)}
function starModel(...args){return features.model.starModel(...args)}
let pendingStar=null
function closeStar(){pendingStar=null;$('#starPick').hidden=true}
$('#starCancel').onclick=closeStar
$('#starLoad').onclick=()=>{
 const request=pendingStar
 closeStar()
 if(request&&request.volume===volume)openModel(request.file,request.star,$('#starNames').value)
}
async function saveModel(format){
 if(!['mod','native'].includes(format))throw Error('Use Particle exchange');
 if(format!=='native'){
  const a=Workspace99.audit(objects)
  if(a.rejected&&!confirm(a.exported+' included particles, including '+a.rejected+' rejected reviews. Continue?'))return
 }
 const name=modelStem()+({mod:'.mod',native:'.model.json'})[format],rev=modelRevision
 try{
  const blob=format==='mod'?encodeMod(Workspace99.exportModels(objects),$('#modHalf').checked):new Blob([nativeModel()],{type:'application/json'})
  const coords=format!=='native'&&items.length?particleCoordinates():null
  const companion=file=>new Blob([JSON.stringify({...coords,modelFile:file})],{type:'application/json'})
  if(!chosen&&!serverActive()){
   if(coords){
    const zip=roiArchive('Model/')
    await zip.add(name,blob)
    await zip.add(name+'.roi.json',companion(name))
    downloadBlob(name+'.zip',zip.finish())
   }else downloadBlob(name,blob)
   modelStatus.textContent=name+(coords?'.zip':'');return
  }
  const file=await saveLocal(name,blob,'Model')
  if(coords){
   try{
    const extra=await saveLocal(file+'.roi.json',companion(file),'Model')
    modelStatus.textContent='Model/'+extra+' · '+file
   }catch(err){modelStatus.textContent='Saved '+file+' · ROI export failed · '+err.message;return}
  }else modelStatus.textContent='Model/'+file
  if(format==='native'&&rev===modelRevision&&dirtyModel)await flushModel()
 }catch(err){modelStatus.textContent='Save failed · '+err.message}
}
async function openModel(file,star=null,tomo=null){
 const sourceVolume=volume
 try{
  closeStar()
  if(file&&/\.star$/i.test(file.name)&&!star){
   const contents=await file.text()
   if(volume!==sourceVolume||!modOn)return
   if(/_rln(?:TomoSubtomogramRot|AngleRot|TomoSizeX|TomoParticlesFile|TomoTomogramsFile|Origin[XYZ])/i.test(contents)){
    if(!obj||obj.type){modelStatus.textContent='Select a particle object first';return}
    $('#annPanel').open=$('#relPanel').open=true
    await relRead([file]);$('#relPanel').scrollIntoView({block:'nearest'});return
   }
   star=readStar(contents)
   if(volume!==sourceVolume||!modOn)return
   if(star.groups.size>1){
    const names=$('#starNames')
    names.replaceChildren(...Array.from(star.groups.keys(),n=>new Option(n,n)))
    const match=Array.from(star.groups.keys()).find(n=>n.split(/[\\/]/).pop().replace(/\.[^.]+$/,'')===modelStem())
    if(match)names.value=match
    pendingStar={volume,file,star};$('#starPick').hidden=false;return
   }
   tomo=star.groups.keys().next().value
  }
  const data=validateModel(star?starModel(star,tomo):file?(/\.mod$/i.test(file.name)?decodeMod(await file.arrayBuffer(),$('#modHalf').checked):JSON.parse(await file.text())):
    JSON.parse(await recoveryStore(recoveryKey())||await recoveryStore(JSON.stringify([source(),D,volume?.offsetXYZ]))||'null'))
  if(volume!==sourceVolume||!modOn)return
  const apply=async()=>{
   await flushModel()
   if(dirtyModel||sourceVolume!==volume||!modOn)return
   modRemember();resetAutosave()
   if(star)$('#starTomo').value=tomo
   if(data.relGrid&&currentTomo&&!mismatch)currentTomo.relGrid=data.relGrid
   objects=data.objects;folded.clear();$('#modSearch').value=''
   const o=objects[data.active]||objects[0]||null
   modChoose(o,o?.items[data.instance]?data.instance:-1,false)
   modelStatus.textContent=[file?.name||'Recovered',...(Array.isArray(data.notes)?data.notes:[])].join(' · ')
   changedModel()
  }
  const mismatch=data.source&&(data.source!==source()||JSON.stringify(data.offset)!==JSON.stringify(volume?.offsetXYZ??null)||JSON.stringify(data.spacing)!==JSON.stringify(metric()))
  if(star||mismatch||objects.length)ask((star?data.notes.join(' · ')+'. ':'')+(mismatch?'Volume reference differs. Keep voxel coordinates? ':'')+'Replace '+objects.length+' objects with '+data.objects.length+'?','Open',apply)
  else await apply()
 }catch(err){modelStatus.textContent=file?'Open failed · '+err.message:'No browser copy'}
}
$('#modelOpen').onclick=()=>$('#modelFile').click()
$('#modelFile').onchange=e=>{
 const files=[...e.target.files];e.target.value='';
 if(!volume&&files.length===1)return openModel(files[0]);
 importExchange(files).catch(e=>{modelStatus.textContent=e.message;relMsg(e.message)})
}
$('#modelSave').onclick=()=>saveModel('native')
function exportMenu(open){
 $('#exportFormats').hidden=!open
 $('#modelExport').setAttribute('aria-expanded',String(open))
 $('#starTomo').parentElement.hidden=!!volume;
 if(open&&!$('#starTomo').value)$('#starTomo').value=modelStem()
}
$('#modelExport').onclick=()=>exportMenu($('#exportFormats').hidden)
for(const [id,format] of [['exportMod','mod'],['exportR3','r3'],['exportR5','r5']]){
 $('#'+id).onclick=async()=>{
   exportMenu(false);
   if(format==='mod')return saveModel(format);
   for(const [key,v] of Object.entries({relScope:'one',relVersion:format==='r3'?'3':'5',ioLayout:'normal',ioMode:'auto',ioMissing:'split',relQC:''}))$('#'+key).value=v;
   revealExchange();
   await saveRelionSelection(null);
   modelStatus.textContent=$('#relStatus').textContent;
 }
}
$('#modelRecover').onclick=()=>openModel(null)


// Geometry stays in XYZ voxel coordinates.
const modKinds=['Particle','Filament','Membrane']
// Amber against mint, glacier cyan against coral, soft apricot against blue.
const typeColors=['#56eed0','#ffbd66','#77bcff']
const highlightFor=o=>o.highlight||'#ff0000'
function demoObject(name,type,color,size,items=[]){
 const o={name,type,color,size:type?12:size,width:type?size:2,items,shown:true,locked:false,expanded:false}
 resetNames(o)
 return o
}
function demoModels(){
 if(volume)return [demoObject('Particles',0,typeColors[0],10)]
 const dots=cells.slice(3).filter(p=>Math.abs(p[2]-256)<p[3]&&p[0]>60&&p[0]<960).slice(0,9).map(([x,y])=>[[x,y,256]])
 const rings=cells.slice(0,3).map(([x,y,z,r])=>Array.from({length:48},(_,k)=>{
  const t=k*Math.PI/24,d=Math.sqrt(r*r-(z-256.5)**2)
  return [x+d*Math.cos(t),y+d*Math.sin(t),256]
 }))
 return [demoObject('Ribosome',0,'#58f5cc',17,dots),demoObject('Landmarks',0,'#ffbd66',13,[[[373,768,256]],[[721,355,256]]]),
 demoObject('Microtubule',1,'#f7849a',3,[[[90,625,256],[185,665,256],[289,721,256],[398,779,256],[518,808,256]],[[601,112,256],[690,160,256],[758,230,256],[812,306,256]]]),
 demoObject('Vesicles',2,'#77bcff',2,rings)]
}
let modPinned=false,modOn=false,modSource,objects=[],obj,instance=-1,adding=false,drawingModel=false,oldMax,modHistory=[],oldPanels
const modId=(o,i)=>o.names[i]
const numbered=(base,n)=>base+'_'+String(n).padStart(3,'0')
function resetNames(o,base=['PT','FL','MB'][o.type]){
 o.base=base;o.next=1
 o.names=o.items.map(()=>numbered(base,o.next++))
}
function appendInstance(o,importing=false){
 let name
 do{name=numbered(o.base,o.next++)}while(!importing&&o.names.includes(name))
 o.names.push(name)
 return o.items.push([])-1
}
// Only a deliberate tree selection makes Delete target an entire object.
let objectSelected=false,modSelection=new Set(),modAnchor=null,modTransfer=null
function singleInstance(){
 modAnchor=obj?.items[instance]??null
 modSelection=new Set(modAnchor?[modAnchor]:[])
}
function selectedEntries(){
 return objects.flatMap(o=>o.items.flatMap((a,i)=>modSelection.has(a)?[{o,a,i}]:[]))
}
function removeEntries(entries){
 for(const {o,i} of entries.reverse()){
  o.records?.splice(i,1);o.items.splice(i,1);o.names.splice(i,1)
 }
}
function selectRows(e,row,o,i){
 const a=o.items[i],toggle=e.ctrlKey||e.metaKey
 const rows=Array.from(document.querySelectorAll('#modTree .instance')).filter(b=>b.getClientRects().length)
 const start=rows.findIndex(b=>b.points===modAnchor),end=rows.indexOf(row)
 if(e.shiftKey&&start>=0){
  if(!toggle)modSelection.clear()
  for(const b of rows.slice(Math.min(start,end),Math.max(start,end)+1))modSelection.add(b.points)
 }else{
  if(!toggle)modSelection.clear()
  if(toggle&&modSelection.has(a))modSelection.delete(a)
  else modSelection.add(a)
  modAnchor=a
 }
 const active=modSelection.has(a)?row:rows.find(b=>modSelection.has(b.points))
 if(!active){modChoose(o);return}
 modChoose(active.owner,active.index,true,active,true)
}
function canClassify(target){
 return modTransfer&&target.shown&&!target.locked&&modTransfer.every(({o})=>o.type===target.type&&!o.locked&&o.shown)&&modTransfer.some(({o})=>o!==target)
}
function endClassify(){
 modTransfer=null
 document.querySelectorAll('.dropHere,.dropBlocked').forEach(r=>r.classList.remove('dropHere','dropBlocked'))
}
function classify(target){
 if(!canClassify(target))return
 const moving=modTransfer.filter(({o})=>o!==target)
 modRemember()
 const names=new Set(target.names)
 for(const {o,a,i} of moving){
  let name=o.names[i]
  while(names.has(name))name=numbered(target.base,target.next++)
  Runtime.identify(target).records.push(Runtime.identify(o).records[i]);target.items.push(a);target.names.push(name);names.add(name)
 }
 removeEntries(moving)
 endClassify()
 target.expanded=true
 $('#modSearch').value=''
 folded.delete(['Particles','Filaments','Membranes'][target.type])
 modAnchor=target.items.at(-1)
 modChoose(target,target.items.length-1,false,null,true)
 $('#modTree .instance.chosen')?.scrollIntoView({block:'nearest'})
}
function bindTarget(row,o){
 row.ondragover=e=>{
  if(!modTransfer)return
  const ok=canClassify(o)
  row.classList.add(ok?'dropHere':'dropBlocked')
  if(ok){e.preventDefault();e.dataTransfer.dropEffect='move'}
 }
 row.ondragleave=e=>{if(!row.contains(e.relatedTarget))row.classList.remove('dropHere','dropBlocked')}
 row.ondrop=e=>{e.preventDefault();classify(o)}
}
function bindInstance(b,o,i){
 b.owner=o;b.index=i;b.points=o.items[i];b.draggable=!o.locked&&o.shown
 b.ondragstart=e=>{
  if(!modSelection.has(b.points))modChoose(o,i,false,b)
  modTransfer=selectedEntries()
  if(modTransfer.some(({o})=>o.locked||!o.shown)){endClassify();e.preventDefault();return}
  e.dataTransfer.effectAllowed='move'
  e.dataTransfer.setData('application/x-tomospace-instances',String(modTransfer.length))
 }
 b.ondragend=endClassify
}
function deleteObject(){
 if(!obj||obj.locked)return
 const i=objects.indexOf(obj)
 if(i<0)return
 modRemember()
 objects.splice(i,1)
 modChoose(objects[Math.min(i,objects.length-1)]??null)
}
function deleteInstance(){
 const entries=selectedEntries()
 if(!entries.length||entries.some(({o})=>o.locked||!o.shown))return
 modRemember()
 removeEntries(entries)
 modChoose(obj)
}
function renameInstance(value){
 const name=value.trim()
 if(!obj.locked&&obj.items[instance]&&name&&name!==modId(obj,instance)){
  modRemember();obj.names[instance]=name
 }
 modUpdate()
}
function renameObject(value){
 const name=value.trim()
 if(obj&&!obj.locked&&name&&name!==obj.name){
  modRemember();obj.name=name
 }
 modUpdate()
}
function inlineRename(button,isObject=false){
 if(!obj||obj.locked||(!isObject&&!obj.items[instance]))return
 const field=document.createElement('input')
 field.className='modRename';field.maxLength=isObject?40:60;field.value=isObject?obj.name:modId(obj,instance)
 field.setAttribute('aria-label',isObject?'Rename object':'Rename instance')
 button.replaceWith(field);field.focus();field.select()
 field.onkeydown=e=>{
  if(e.isComposing)return
  if(e.key==='Escape')field.value=''
  if(['Enter','Escape'].includes(e.key)){e.preventDefault();field.blur()}
 }
 field.onblur=()=>isObject?renameObject(field.value):renameInstance(field.value)
}

if($('#rv3dInvert'))$('#rv3dInvert').onclick=()=>{
 const opt=volumeOptions()
 opt.invert=!opt.invert
 if($('#volinvert'))$('#volinvert').checked=opt.invert
 $('#rv3dInvert').setAttribute('aria-pressed',String(opt.invert))
 queueView()
}
