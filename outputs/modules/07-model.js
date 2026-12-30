const sourceGrid = (t) => t?.originalGrid || t;
function modelMode(on){
 if(on===modOn||drag)return
 if(!on&&dirtyModel)flushModel()
 if(on&&(pending||draw||measuring)){
  $('#local').textContent='Finish ROI or measurement before opening Model'
  return
 }
 if(on&&(segPreview||segBusy||ball||polygonDraft))return
 if(on&&painting)paintMode(false)
 annCancel();modOn=on;globalThis.AnnotationUI?.schedule()
 for(const v of views)v.manualDetail=v.followParticle=false
 document.body.classList.toggle('modDemo',on)
 applyLayout()
 $('#modToggle').classList.toggle('on',on)
 $('#modToggle').setAttribute('aria-pressed',on)
 if(on){
  if(modSource!==volume){
   modSource=volume;objects=demoModels();obj=objects[0];obj.expanded=true
   instance=-1;modHistory=[];objectSelected=false;singleInstance()
  }
  if(crop){instance=-1;modVertex=null;objectSelected=false;singleInstance()}
  oldPanels=[$('#outputSettings').open,$('#adjust').open]
  showTool('modInspector')
  oldMax=$('article.big')
  adding=drawingModel=false
  $('#modSearch').value=''
  modelUI()
  if(oldMax){toggle(null);return}
 }else{
  showTool('')
  if(oldMax!==$('article.big')){toggle(oldMax);return}
 }
 render()
}
function modelSnapshot(...args){return features.model.modelSnapshot(...args)}
function modRemember(...args){features.model.modRemember(...args);modHistory.at(-1).stamp=++sequence;annBranch()}
function modUpdate(){
 modelUI();modPaint()
}
function modChoose(o,n=-1,locate=true,row=null,keep=false){
 annCancel()
 if((crop||zRange)&&n>=0&&!visibleGeometry(o.items[n])){n=-1;keep=false}
 objectSelected=!!row&&n<0
 obj=o;instance=n;modVertex=null;adding=drawingModel=false
 if(!keep)singleInstance()
 if(locate&&n>=0&&!oblique.on){
  followParticle()
  const a=o.items[n].filter(inCrop)
  P=D.map((d,k)=>clamp(Math.round(a.reduce((sum,p)=>sum+p[k],0)/a.length),0,d-1))
 }
 if(!row){modUpdate();return}
 // Keep the clicked node alive for the browser's native double-click event.
 for(const el of document.querySelectorAll('#modTree .chosen'))el.classList.remove('chosen')
 for(const b of document.querySelectorAll('#modTree .instance'))b.classList.toggle('chosen',modSelection.has(b.points))
 row.classList.add('chosen')
 row.objectRow?.classList.add('chosen')
 modProperties();modPaint()
}
const modelIcons={
 eye:'<path d="M1 12Q12 -3 23 12Q12 27 1 12Z"/><circle cx="12" cy="12" r="3"/>',
 lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
 unlock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0"/>'
}
const folded=new Set()
function modColorDot(o){
  const d=document.createElement('i');d.style.background=o.color;return d
 }
function modelUI(){
 globalThis.AnnotationUI?.schedule()
 objects.forEach(Runtime.identify)
 if(crop||zRange){
  for(const a of modSelection)if(!visibleGeometry(a))modSelection.delete(a)
  if(obj?.items[instance]&&!visibleGeometry(obj.items[instance])){instance=-1;modVertex=null;drawingModel=false}
 }
 const tree=$('#modTree'),query=$('#modSearch').value.trim().toLowerCase(),top=tree.scrollTop
 tree.replaceChildren()
 function button(parent,text,title,fn,cls=''){
  const el=document.createElement('button')
  el.textContent=text;el.title=title;el.className=cls;el.onclick=fn;parent.append(el)
  return el
 }
 for(const [type,group] of ['Particles','Filaments','Membranes'].entries()){
  const box=document.createElement('details'),title=document.createElement('summary')
  title.textContent=group;box.open=!!query||!folded.has(group)
  title.onclick=()=>{if(box.open)folded.add(group);else folded.delete(group)}
  box.append(title)
  for(const o of objects.filter(o=>o.type===type)){
   const match=o.name.toLowerCase().includes(query)||group.toLowerCase().includes(query)
   if(!match&&!o.items.some((a,i)=>visibleGeometry(a)&&modId(o,i).toLowerCase().includes(query)))continue
   const row=document.createElement('div')
   row.className='modRow'+(o===obj?' chosen':'')+(o.shown?'':' muted')
   box.append(row);bindTarget(row,o)
   const arrow=button(row,o.expanded?'▾':'▸','Show instances',()=>{o.expanded=!o.expanded;changedModel();modelUI()})
   const name=button(row,o.name,o.name,()=>{
    if(!o.expanded)changedModel()
    if(!o.expanded&&!query)showInstances()
    o.expanded=true;arrow.textContent='▾'
    modChoose(o,-1,false,row)
   },'objName')
   name.prepend(modColorDot(o))
   name.ondblclick=()=>inlineRename(name,true)
   const count=document.createElement('span');count.textContent=(crop||zRange)?o.items.filter(visibleGeometry).length:o.items.length;row.append(count)
   for(const [key,icon,label] of [['shown','eye',o.shown?'Hide':'Show'],['locked',o.locked?'lock':'unlock',o.locked?'Unlock':'Lock']]){
    const b=button(row,'',label+' '+o.name,()=>{modRemember();o[key]=!o[key];if(obj===o)adding=drawingModel=false;modUpdate()})
    b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">'+modelIcons[icon]+'</svg>'
    if(o.locked&&key==='locked')b.style.color='#f9bf79'
   }
   if(o.expanded||query)showInstances()
   function showInstances(){
    const fragment=document.createDocumentFragment()
    o.items.forEach((a,i)=>{
    if(!visibleGeometry(a)||(!match&&!modId(o,i).toLowerCase().includes(query)))return
    const b=button(fragment,'','Double-click to rename',e=>selectRows(e,b,o,i),'instance'+(modSelection.has(a)?' chosen':''))
    b.objectRow=row;bindInstance(b,o,i)
    b.ondblclick=()=>inlineRename(b)
    const label=document.createElement('span');label.textContent=modId(o,i);b.append(label)
    const info=document.createElement('span'),r=o.records[i]
    info.textContent=type?a.length+' pts':(r.tail?'↗ ':'')+(r.qc?({Accepted:'✓ ',Rejected:'× ',Uncertain:'? '}[r.qc]||''):'')+'Z '+Math.round(a[0][2]);b.append(info)
    })
    row.after(fragment)
   }
  }
  if(box.children.length>1)tree.append(box)
 }
 if(!tree.children.length)tree.textContent=objects.length?'No matches':'No objects'
 tree.scrollTop=top
 modProperties()
}
function previewNames(){
 const base=$('#modBase').value.trim().replace(/_+$/,'')||'PT'
 $('#modPreview').textContent=numbered(base,1)+' · Rename all ('+obj.items.length+')'
 return base
}
function modProperties(){
 curvePanel()
 $("#sendParticles").hidden=!obj||obj.type===2||!!obj.starDoc||!!obj.sentFrom||!!obj.locked
 globalThis.refreshSTA?.()
 $('#modelRecover').hidden=!!(chosen||serverActive())
 $('#modManager .modHead strong').textContent=crop?'Model · '+roiName(current):'Model Manager'
 for(const id of ['modelSave','modelExport'])$('#'+id).title=crop?'Full model with ROI coordinates':''
 $('#modInspector').hidden=!obj
 $('#modDel').disabled=!obj||obj.locked
 $('#modDel').title=obj?'Delete '+obj.name+' and all '+obj.items.length+' instances':'No object selected'
 $('#modBack').disabled=!modHistory.length&&!annDraft&&!logbook?.pos
 $('#modSelect').disabled=!obj
 if(!obj){
  $('#annPanel').hidden=true
  $('#modActive').textContent='No object'
  $('#modAdd').disabled=true;$('#modFinish').hidden=true

  return
 }
 const a=obj.items[instance],blocked=obj.locked||!obj.shown,multi=modSelection.size>1
 $('#modActive').textContent=multi?modSelection.size+' selected':obj.name+(a?'  /  '+modId(obj,instance):'')
 $('#modActive').prepend(modColorDot(obj))
 $('#modActive').title=$('#modActive').textContent
 $('#modSelect').classList.toggle('on',!adding)
 $('#modAdd').classList.toggle('on',adding)
 $('#modAdd').textContent=['+ Pick','+ Trace','+ Outline'][obj.type]
 $('#modAdd').disabled=blocked
 $('#modFinish').hidden=!obj.type
 $('#modFinish').disabled=!drawingModel
 $('#modBaseRow').hidden=!!obj.type
 $('#modBase').value=obj.base;previewNames()
 $('#modInstanceRow').hidden=multi||!a
 $('#modDel').disabled=multi||obj.locked
 $('#modInstance').value=a?modId(obj,instance):''
 $('#modName').value=obj.name;$('#modType').selectedIndex=obj.type
 $('#objectKind').textContent=['PARTICLE SET','FILAMENT','MEMBRANE'][obj.type]
 $('#objectCount').textContent=obj.items.length+' '+['pick','trace','contour'][obj.type]+(obj.items.length===1?'':'s')
 $('#objectTypeRow').hidden=!!obj.items.length||obj.locked
 $('#curveWidth').hidden=!obj.type
 if($('#modInspector').dataset.kind!==String(obj.type)){
  $('#modNaming').open=false
  $('#modInspector').dataset.kind=String(obj.type)
 }
 $('#modNaming').hidden=!!obj.type&&(multi||!a)
 $('#modPreview').disabled=obj.locked||!obj.items.length
 $('#sendParticles').disabled=!obj.items.length
 $('#modColor').title=!obj.type?'Base color · Class, Score and Cleaning previews may override this color':'Trace color'
 $('#modColor').value=obj.color;$('#modSize').value=obj.size
 $('#modRadiusRow').hidden=!!obj.type
 $('#modSizeBar').value=obj.size
 $('#modWidthBar').value=$('#modWidth').value=obj.width
 for(const el of $('#modInspector').querySelectorAll('input,select'))el.disabled=obj.locked
 syncRadius()
 annotationPanel()
 $('#modType').disabled=obj.locked||!!obj.items.length
 $('#modInfo').textContent=a?modId(obj,instance)+' · '+(obj.type?a.length+' points':'XYZ '+a[0].map(n=>n.toFixed(1)).join(' ')):obj.items.length+' instances'
 if(multi){
  $('#modInfo').textContent=modSelection.size+' instances selected'

  return
 }

}
// All model geometry stays in the loaded volume's zero-based XYZ frame.
function inBounds(p,[lo,hi]){
 return p.every((n,k)=>n>=lo[k]&&n<hi[k])
}
const inCrop=p=>inBounds(p,viewBox())
const visibleGeometry=a=>(!crop&&!zRange)||a.some(inCrop)
function clipCrop(g,v){
 const [lo,hi]=viewBox()
 g.beginPath()
 if(v!==oblique){
  const [i,j]=v.a,{x,y,s}=v.transform
  g.rect(x(lo[i]),y(hi[j]),(hi[i]-lo[i])*s,(hi[j]-lo[j])*s)
 }else{
  // Clip the oblique image rectangle against the six faces in voxel-center space.
  const {s,x,y}=v.screen
  let polygon=[[x,y],[x+v.w*s,y],[x+v.w*s,y+v.h*s],[x,y+v.h*s]]
  for(let k=0;k<3;k++)for(const side of [1,-1]){
   const edge=(side===1?lo:hi)[k]-.5
   const distance=([u,t])=>side*(v.center[k]+((u-v.screen.cx)*v.right[k]-(t-v.screen.cy)*v.up[k])/s-edge)
   const next=[]
   polygon.forEach((a,i)=>{
    const b=polygon[(i+1)%polygon.length],da=distance(a),db=distance(b)
    if(da>=0)next.push(a)
    if((da>=0)!==(db>=0))next.push(a.map((n,k)=>n+(b[k]-n)*da/(da-db)))
   })
   polygon=next
  }
  for(const p of polygon)g.lineTo(...p)
  g.closePath()
 }
 g.clip()
}
function modProject(v,p){
 if(v===oblique){
  const {cx,cy,s}=v.screen,d=p.map((n,i)=>n-v.center[i])
  const dot=a=>a.reduce((sum,n,i)=>sum+n*d[i],0)
  return [cx+s*dot(v.right),cy-s*dot(v.up),dot(v.normal)]
 }
 const [i,j,k]=v.a,{x,y}=v.transform
 return [x(p[i]+.5),y(p[j]+.5),p[k]-P[k]]
}
function modelOverlay(...args){return features.overlays.modelOverlay(...args)}
let modVertex=null
function modHit(...args){return features.model.modHit(...args)}
function modDelta(v,dx,dy){
 if(v===oblique)return v.right.map((r,k)=>(dx*r-dy*v.up[k])/v.screen.s)
 const [i,j]=v.a,d=[0,0,0]
 d[i]=dx/v.transform.s;d[j]=-dy/v.transform.s
 return d
}
function followParticle(){
 for(const v of views)v.followParticle=!!(v.a&&v!==views[0]&&obj?.shown&&!obj.type&&obj.items[instance])
}
function modReveal(){
 singleInstance()
 if(!oblique.on&&!obj.type&&obj.items[instance]){
   followParticle()
  P=obj.items[instance][0].map((x,k)=>clamp(Math.round(x),0,D[k]-1))
 }
 $('#modSearch').value=''
 obj.expanded=true
 folded.delete(['Particles','Filaments','Membranes'][obj.type])
 modelUI();modPaint()
 $('#modTree .instance.chosen')?.scrollIntoView({block:'nearest'})
}
function modClick(e,v){
 if(!modOn||!obj||modSource!==volume||drag||(viewDrag&&e.type!=='pointerup'))return
 objectSelected=false
 if(v===oblique){
  if(v.rotate)return
  if(!v.screen||scrolling||sliceJob||sliceFrameId||v.interactive){
   e.preventDefault();e.stopImmediatePropagation();return
  }
 }
 const x=e.offsetX,y=e.offsetY
 if(![0,1,2].includes(e.button))return
 const hit=e.button===0&&!globalThis.AnnotationUI?.tracing()&&!(adding&&!obj.type&&(obj.paired||$('#annContinuous').checked))?modHit(v,x,y):null
 if(!hit&&e.button===0&&!adding&&v!==oblique&&modPinned&&pinTarget()!==P){
  e.preventDefault();return
 }
 if(!hit&&e.button===0&&!adding&&v.detail){
  // Commit the current transform before the navigation handler maps this click.
  v.detail=false;v.manualDetail=true
 }
 if(!hit&&e.button===0&&!adding){
  if(!drawingModel){instance=-1;modVertex=null;singleInstance();modelUI();modPaint()}
  return
 }
 e.preventDefault();e.stopImmediatePropagation()
 if(document.activeElement?.matches('input,select'))document.activeElement.blur()
 if(hit){
  const {o,n,point}=hit
  if(o!==obj||n!==instance)drawingModel=false
  annCancel();obj=o;instance=n;modVertex=point
  modReveal();return
 }
 if(obj.locked||!obj.shown)return
 const base=v===oblique?v.center:P
 const [cx,cy]=modProject(v,base),d=modDelta(v,x-cx,y-cy)
 const p=base.map((n,k)=>n+d[k])
 const [lo,hi]=viewBox()
 if(!inBounds(p,[lo,hi])||p.some((n,k)=>n>D[k]-1))return
 if(e.button===2){
  if(annDraft)return
  if(modSelection.size>1)return
  const points=obj.items[instance]
  const point=obj.type?modVertex:points?.[0]
  if(!point||!points?.includes(point)||!inCrop(point))return
  if(!obj.type){
   const r=Runtime.identify(obj).records[instance],draft=copy(r),center=point.slice()
   try{Runtime.moveParticle(draft,center,$('#annPart').value,p,D)}catch(err){modelStatus.textContent=err.message;return}
   modRemember();Object.assign(r,draft);point.splice(0,3,...center)
  }else{modRemember();point.splice(0,3,...p)}
  modVertex=point
  modReveal();return
 }
 if(!obj.type){placeParticle(p);return}
 modRemember()
 if(!drawingModel)instance=appendInstance(obj)
 obj.items[instance].push(p);modVertex=p;drawingModel=!!obj.type
 modReveal()
}
for(const v of [...views.filter(v=>v.a),oblique]){
 const c=v.c
 // Resolve a left click only after excluding a pan, even in Pick mode.
 c.addEventListener('pointerdown',e=>{if(e.button!==0)modClick(e,v)},true)
 c.addEventListener('contextmenu',e=>{if(modOn)e.preventDefault()})
 c.addEventListener('auxclick',e=>{if(modOn)e.preventDefault()})
}
function pinTarget(){
 return obj?.shown&&!obj.type&&obj.items[instance]?.[0]||P
}
$('#modPin').onclick=()=>{
 modPinned=!modPinned
 toggleSliceTool($('#modPin'),modPinned)
 if(modPinned)P=pinTarget().map((x,k)=>clamp(Math.round(x),0,D[k]-1))
 render()
}
$('#modToggle').onclick=()=>modelMode(!modOn)
$('#modSearch').oninput=()=>{annCancel();objectSelected=false;instance=-1;modVertex=null;drawingModel=false;singleInstance();modUpdate()}
$('#modDel').onclick=deleteObject
$('#modInstance').onchange=e=>renameInstance(e.target.value)
$('#modBase').oninput=previewNames
$('#modPreview').onclick=applyBasename
function applyBasename(){
 if(obj.locked||obj.type)return
 const base=previewNames()
 modRemember();resetNames(obj,base);$('#modSearch').value='';modUpdate()
}
for(const field of [$('#modInstance'),$('#modBase')])field.onkeydown=e=>{
 if(e.isComposing)return
 if(e.key==='Escape'){modProperties();field.blur()}
 if(e.key==='Enter'){e.preventDefault();if(field.id==='modBase')applyBasename();field.blur()}
}
$('#modManager').onkeydown=e=>e.stopPropagation()
$('#modInspector').onkeydown=e=>e.stopPropagation()
$('#modNew').onclick=()=>{
 modRemember()
 obj=demoObject('Object '+(objects.length+1),0,typeColors[0],12);objects.push(obj)
 $('#modSearch').value='';folded.clear();showTool('modInspector')
 modChoose(obj);$('#modName').select()
}
$('#modName').onchange=e=>renameObject(e.target.value)
$('#modType').onchange=e=>{
 modRemember()
 const useDefault=obj.color===typeColors[obj.type]
 obj.type=e.target.selectedIndex;obj.full=obj.paired=false
 if(useDefault)obj.color=typeColors[obj.type]
 resetNames(obj);folded.clear();modChoose(obj)
}
function modPaint(){
 if(oblique.on){if(oblique.raw)paintSlicer(true)}
 else render()
}
function nmPerVoxel(){
 const x=metric()[0]
 return Science.angstromToNm(x)
}
function syncRadius(){
 if(!obj||obj.type)return
 const input=$('#pickDiameter'),unit=nmPerVoxel()
 const anisotropic=unit&&metric().some(s=>Math.abs(s-metric()[0])>1e-5*metric()[0])
 $('#nmLabel').textContent=anisotropic?'Diameter (nm · X)':'Diameter (nm)'
 input.disabled=obj.locked||!unit
 input.value=unit?Number((2*obj.size*unit).toPrecision(10)):''
 input.min=unit?2*unit:0
 input.max=unit?200*unit:''
 $('#radiusNote').textContent=!unit?'Set voxel spacing for nm.':!$('#pickRadius').checked?'Show radius is off · markers stay small.':anisotropic?'Diameter uses X spacing.':''
}
function setRadius(vox){
 if(!obj||obj.locked)return
 if(Number.isFinite(vox)&&vox>0){
  const size=clamp(Number(vox.toPrecision(10)),1,100)
  if(size!==obj.size){modRemember();obj.size=size}
 }
 modUpdate()
}
$('#pickDiameter').onchange=e=>{if(nmPerVoxel())setRadius(e.target.valueAsNumber/(2*nmPerVoxel()))}
$('#pickDiameter').onkeydown=e=>{if(e.key==='Enter')e.target.blur()}
for(const [id,key] of [['modSize','size'],['modWidth','width']]){
 const field=$('#'+id),bar=$('#'+id+'Bar')
 let editing=false
 bar.oninput=()=>{
  if(!obj||obj.locked||!!obj.type!==(key==='width'))return
  if(!editing)modRemember()
  editing=true;changedModel();obj[key]=bar.valueAsNumber;field.value=bar.value
  if(key==='size')syncRadius()
  $('#modBack').disabled=false;modPaint()
 }
 bar.onchange=bar.onblur=()=>{if(editing){editing=false;globalThis.AnnotationUI?.schedule()}}
 bar.addEventListener('wheel',e=>{
  if(e.ctrlKey||!e.deltaY||bar.disabled||!obj||obj.locked)return
  e.preventDefault()
  const next=clamp(obj[key]-Math.sign(e.deltaY)*(Number(bar.step)||1),+bar.min,+bar.max)
  if(next===obj[key])return
  if(key==='size')setRadius(next)
  else{modRemember();obj.width=next;modUpdate()}
 },{passive:false})
 field.onchange=()=>{
  if(!obj||obj.locked||!!obj.type!==(key==='width'))return
  if(!Number.isFinite(field.valueAsNumber)){field.value=obj[key];return}
  if(key==='size')return setRadius(field.valueAsNumber)
  bar.value=field.value
  modRemember();obj[key]=bar.valueAsNumber;modUpdate()
 }
 field.onkeydown=e=>{if(e.key==='Enter')field.blur()}
}
$('#modColor').onchange=e=>{modRemember();obj.color=e.target.value;modUpdate()}
$('#modSelect').onclick=()=>{annCancel();adding=drawingModel=false;modUpdate()}
$('#modAdd').onclick=()=>{objectSelected=false;adding=true;modelUI();modPaint()}
$('#modFinish').onclick=()=>{drawingModel=false;modUpdate()}
$('#modBack').onclick=()=>annotationStep(false)
function stepModel(...args){return features.model.stepModel(...args)}
for(const id of ['nav','measure','box'])$('#'+id).addEventListener('click',()=>{if(modOn)modelMode(false)},true)
appState.tools.shortcut('model',e=>{
 if(!modOn||e.target.closest('dialog,textarea,select,input:not([type=range]),[contenteditable=true]'))return
 if((annDraft||annSuggestion)&&['Escape','Delete'].includes(e.key)){e.preventDefault();e.stopImmediatePropagation();annCancel();modUpdate();return}
 if(e.key==='Delete'){
  e.preventDefault();e.stopImmediatePropagation()
  if(!e.repeat){if(objectSelected)deleteObject();else deleteInstance()}
  return
 }
 if(e.target.matches('input:not([type=range])'))return
 if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&['d','r'].includes(e.key.toLowerCase()))modelMode(false)
 else if(e.key==='Escape'&&(adding||drawingModel)){e.stopImmediatePropagation();$('#modSelect').click()}
 else if(e.key==='Enter'&&drawingModel){e.stopImmediatePropagation();e.preventDefault();$('#modFinish').click()}
 else if(Runtime.historyDirection(e)){e.preventDefault();e.stopImmediatePropagation();annotationStep(Runtime.historyDirection(e)>0)}
},true)


