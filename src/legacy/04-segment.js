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
 $('#segBegin').textContent=segActive?'Finish · Esc':'Edit label'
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
function paintList(){
 for(const layer of layers)layer.uid??=Runtime.annotationId()
 const panel=$('#layerRows')
 panel.replaceChildren()
 $('#layerGroup').hidden=false
 $('#selectionMove').hidden=!selectionPending
 for(const layer of layers)addPath(layer.group,selectionGroups)
 if(!selectionGroups.includes(selectionPath))selectionPath='Common'
 $('#layerNames').replaceChildren(...selectionGroups.map(g=>new Option(g,g)))
 const groups=new Map()
 for(const path of folderOrder(selectionGroups)){
  const details=document.createElement('details'),title=document.createElement('summary'),label=document.createElement('span')
  title.path=path;title.classList.toggle('focused',path===selectionPath)
  label.textContent=path.split('/').at(-1);label.title=path
  label.onclick=e=>{
   e.preventDefault();title.focus({preventScroll:true});selectionPath=path;details.open=true
   for(const h of panel.querySelectorAll('summary'))h.classList.toggle('focused',h===title)
  }
  label.ondblclick=e=>{e.preventDefault();if(path!=='Common'&&!selectionPending)groupEdit(path,false)}
  title.append(label)
  function action(text,tip,fn){
   const btn=document.createElement('button');btn.textContent=text;btn.title=tip
   btn.onclick=e=>{e.preventDefault();e.stopPropagation();if(!selectionPending)fn()};title.append(btn)
  }
  action('+','New subfolder',()=>newSelectionGroup(path))
  if(path!=='Common'){
   title.eraseGroup=(direct=true)=>{
   const contains=g=>g===path||g.startsWith(path+'/')
   const erase=()=>{
    selectionGroups=selectionGroups.filter(g=>!contains(g))
    layers=layers.filter(m=>!contains(m.group))
    selectionPick.clear();selectionPath='Common'
    if(!layers.includes(activeLayer)){activeLayer=layers[0]||null;painting=false;clearGap()}
    paintUndo=[];paintChange()
   }
   if(direct||!layers.some(m=>contains(m.group))){erase();return}
   title.replaceChildren(label);action('✓','Confirm delete',erase);action('↶','Cancel',paintList)
   };action('×','Delete folder',()=>title.eraseGroup(false))
  }
  title.ondragover=e=>{if(selectionPick.size)e.preventDefault()}
  title.ondrop=e=>{
   e.preventDefault()
   if(selectionPending)return
   const old=layers.filter(m=>selectionPick.has(m)&&m.group!==path).map(m=>[m,m.group])
   if(!old.length)return
   selectionPending={old,path:selectionPath};selectionPath=path
   for(const [m] of old)m.group=path
   paintList()
  }
  details.open=true;details.append(title)
  const parent=path.includes('/')?groups.get(path.slice(0,path.lastIndexOf('/'))):null
  if(parent)details.style.marginLeft='10px'
  ;(parent||panel).append(details);groups.set(path,details)
 }
 for(const layer of layers){
  const row=document.createElement('div')
  row.className='layerRow'+(layer===activeLayer?' chosen':'')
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

   for(const r of panel.querySelectorAll(".layerRow"))r.classList.toggle('chosen',r===row)
   render()}
  name.ondblclick=()=>{name.readOnly=false;name.select()}
  name.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape')name.value=layer.name
   if(['Enter','Escape'].includes(e.key))name.blur()}
  name.onblur=()=>{name.readOnly=true;name.value=layer.name=name.value.trim()||layer.name;trackImage()}
  remove.textContent='×';remove.title='Delete selection'
  remove.onclick=()=>{
   const prev=activeLayer,i=layers.indexOf(layer)
   layers.splice(i,1);if(activeLayer===layer)activeLayer=layers[0]||null
   if(!layers.length)painting=false
   paintChange(()=>{layers.splice(i,0,layer);activeLayer=prev})
  }
  if(selectionPending){input.disabled=name.disabled=tick.disabled=remove.disabled=true}
  row.append(input,name,tick,remove);groups.get(layer.group).append(row)
 }
}
