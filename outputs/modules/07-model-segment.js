function modelMode(on){
 if(on===modOn||drag)return
 if(!on&&dirtyModel)flushModel()
 if(on&&(pending||draw||measuring)){
  $('#local').textContent='Finish ROI or measurement before opening Model'
  return
 }
 if(on&&(segPreview||segBusy||ball||polygonDraft))return
 if(on&&painting)paintMode(false)
 annCancel();modOn=on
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
 $('#modHighlight').value=highlightFor(obj)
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
 const hit=e.button===0&&!(adding&&!obj.type&&(obj.paired||$('#annContinuous').checked))?modHit(v,x,y):null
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
 const input=$('#modNm'),unit=nmPerVoxel()
 const anisotropic=unit&&metric().some(s=>Math.abs(s-metric()[0])>1e-5*metric()[0])
 $('#nmLabel').textContent=anisotropic?'Radius (nm · X)':'Radius (nm)'
 input.disabled=obj.locked||!unit
 input.value=unit?Number((obj.size*unit).toPrecision(8)):''
}
function setRadius(vox){
 if(!obj||obj.locked)return
 if(Number.isFinite(vox)&&vox>0){
  const size=clamp(Number(vox.toPrecision(10)),1,100)
  if(size!==obj.size){modRemember();obj.size=size}
 }
 modUpdate()
}
$('#modNm').onchange=e=>{if(nmPerVoxel())setRadius(e.target.valueAsNumber/nmPerVoxel())}
$('#modNm').onkeydown=e=>{if(e.key==='Enter')e.target.blur()}
for(const [id,key] of [['modSize','size'],['modWidth','width']]){
 const field=$('#'+id),bar=$('#'+id+'Bar')
 let editing=false
 bar.oninput=()=>{
  if(!editing)modRemember()
  editing=true;changedModel();obj[key]=bar.valueAsNumber;field.value=bar.value
  if(key==='size')syncRadius()
  $('#modBack').disabled=false;modPaint()
 }
 bar.onchange=bar.onblur=()=>{editing=false}
 bar.addEventListener('wheel',e=>{
  if(e.ctrlKey||!e.deltaY||bar.disabled||!obj||obj.locked)return
  e.preventDefault()
  const next=clamp(obj[key]-Math.sign(e.deltaY)*(Number(bar.step)||1),+bar.min,+bar.max)
  if(next===obj[key])return
  if(key==='size')setRadius(next)
  else{modRemember();obj.width=next;modUpdate()}
 },{passive:false})
 field.onchange=()=>{
  if(!Number.isFinite(field.valueAsNumber)){field.value=obj[key];return}
  if(key==='size')return setRadius(field.valueAsNumber)
  bar.value=field.value
  modRemember();obj[key]=bar.valueAsNumber;modUpdate()
 }
 field.onkeydown=e=>{if(e.key==='Enter')field.blur()}
}
$('#modHighlight').onchange=e=>{modRemember();obj.highlight=e.target.value;modUpdate()}
$('#modColor').onchange=e=>{modRemember();obj.color=e.target.value;modUpdate()}
$('#modSelect').onclick=()=>{annCancel();adding=drawingModel=false;modUpdate()}
$('#modAdd').onclick=()=>{objectSelected=false;adding=true;modelUI();modPaint()}
$('#modFinish').onclick=()=>{drawingModel=false;modUpdate()}
$('#modBack').onclick=()=>annotationStep(false)
function stepModel(...args){return features.model.stepModel(...args)}
$('#modFocus').onclick=()=>{
 const compact=document.body.classList.toggle('compact')
 $('#modFocus').textContent=compact?'Panels':'Focus';render()
}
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


// Theme colors affect chrome only. Keep raw pixels, density colors and annotation keys fixed.
const themeMenu=$('#themeMenu')
function setTheme(id, skipServer){
 themeMenu.value=id
 if(!themeMenu.value)themeMenu.value='classic'
 document.documentElement.dataset.theme=themeMenu.value
 try{if(window.parent&&window.parent!==window)window.parent.document.documentElement.dataset.theme=themeMenu.value}catch{}
 try{localStorage.setItem('TomoSpace.theme',themeMenu.value)}catch{}
 try{const w=document.getElementById('workspaceWelcome');if(w&&window._tsApplyTheme)window._tsApplyTheme(w,themeMenu.value)}catch{}
 if(!skipServer&&location.protocol.startsWith('http')){
  try{
   const h={'Content-Type':'application/json'};
   if(typeof local!=='undefined'&&local&&local.key)h['X-TomoSpace']=local.key;
   if(typeof directoryKey==='string'&&directoryKey)h['X-Directory']=directoryKey;
   fetch('/prefs',{method:'POST',headers:h,body:JSON.stringify({theme:themeMenu.value})}).catch(()=>{});
  }catch{}
 }
}
themeMenu.onchange=()=>{setTheme(themeMenu.value);themeMenu.blur()}
try{setTheme(localStorage.getItem('TomoSpace.theme')||'classic',true)}catch{setTheme('classic',true)}

// Workspace layout is independent of the active volume and can be embedded in projects.
const defaultRails=()=>({left:250,right:0,l:false,r:false,focus:false})
let workspace={},workspaceKey='',prefsTimer=0,layoutReady=false,layoutTimer=0
const workspaceMode=()=>oblique.on?'slicer':modOn?'model':enabled?'roi':'navigate'
function layoutData(){
 return {workspace,split:focusSplits,tri:layout3,theme:themeMenu.value,pin:$('#pinImage').checked,auto:$('#autoProject').checked}
}
function layoutWrite(){
 if(!layoutReady)layoutReady=true
 clearTimeout(prefsTimer)
 prefsTimer=setTimeout(()=>{
  const data=JSON.stringify(layoutData())
  try{localStorage.setItem('tomo-layout',data)}catch{}
  if(local)postLocal('/project/layout',data).catch(()=>{})
 },180)
}
function applyLayout(){
 const key=workspaceMode(),cfg=workspace[key]??=defaultRails(),body=document.body
 workspaceKey=key
 const left=cfg.l||cfg.focus?0:clamp(cfg.left,210,Math.min(410,innerWidth*.36))
 const right=cfg.r||cfg.focus?0:clamp(cfg.right||innerWidth*.2,246,Math.min(440,innerWidth*.36))
 body.style.setProperty('--railL',left+'px');body.style.setProperty('--railR',right+'px')
 body.classList.add('uiLayout')
 $('#leftBtn').textContent=left?'◧':'◨'
 $('#rightBtn').textContent=right?'◨':'◧'
 for(const [name,x] of [['compact',cfg.focus],['hideLeft',cfg.l],['hideRight',cfg.r]])body.classList.toggle(name,!!x)
 $('#focusAll').textContent=cfg.focus?'Panels':'Focus'
 $('#modFocus').textContent=$('#focusAll').textContent
 for(const [id,flag] of [['focusAll',cfg.focus],['leftBtn',!!left],['rightBtn',!!right]]){
  $('#'+id).setAttribute('aria-pressed',!!flag);$('#'+id).classList.toggle('on',id==='focusAll'&&!!flag)
 }
}
function importLayout(p){
 if(!p||typeof p!=='object')return
 for(const k of ['navigate','model','roi','slicer']){
  const x=p.workspace?.[k]
  if(x&&Number.isFinite(x.left)&&Number.isFinite(x.right))workspace[k]={left:x.left,right:x.right,l:!!x.l,r:!!x.r,focus:!!x.focus}
  if(typeof p.tri?.[k]==='boolean'&&k!=='slicer')layout3[k]=p.tri[k]
 }
 for(const k of ['three','four']){
  const a=p.split?.[k]
  if(Array.isArray(a)&&a.length===focusSplits[k].length&&a.every(n=>Number.isFinite(n)&&n>=.05&&n<=.95)&&(a.length===2||a[1]<a[2]))focusSplits[k]=a.slice()
 }
 if([...themeMenu.options].some(o=>o.value===p.theme))setTheme(p.theme)
 $('#pinImage').checked=p.pin!==false
 $('#autoProject').checked=p.auto!==false
 applyLayout()
}
function adjustRails(fn){
 const cfg=workspace[workspaceMode()]??=defaultRails()
 fn(cfg);applyLayout();render();layoutWrite()
}
$('#focusAll').onclick=$('#modFocus').onclick=()=>adjustRails(c=>c.focus=!c.focus)
for(const [k,side] of [['l','left'],['r','right']]){
 $('#'+side+'Btn').onclick=()=>adjustRails(c=>{c[k]=c.focus?false:!c[k];c.focus=false})
 const rail=document.createElement('div')
 rail.id=side+'Rail';rail.className='railSizer';rail.title='Drag to resize · Double-click to collapse'
 $('main').append(rail)
 rail.ondblclick=()=>$('#'+side+'Btn').click()
 rail.onpointerdown=e=>{rail.setPointerCapture(e.pointerId);rail.classList.add('hold')}
 rail.onlostpointercapture=()=>rail.classList.remove('hold')
 rail.onpointermove=e=>{
  if(!rail.hasPointerCapture(e.pointerId))return
  const r=$('main').getBoundingClientRect()
  adjustRails(c=>c[side]=clamp(k==='l'?e.clientX-r.left:r.right-e.clientX,210,440))
 }
}
for(const grip of grips)grip.addEventListener('lostpointercapture',layoutWrite)
layoutButton.addEventListener('click',layoutWrite)
themeMenu.addEventListener('change',layoutWrite)
$('#pinImage').onchange=()=>{$('#adjust').open=$('#pinImage').checked;layoutWrite()}
$('#autoProject').onchange=layoutWrite
$('#layoutReset').onclick=()=>{
 workspace={};Object.assign(layout3,{model:true,roi:true,navigate:false})
 Object.assign(focusSplits,{three:[2/3,.5],four:[.6,1/3,2/3]})
 $('#pinImage').checked=true;$('#adjust').open=true;adjustRails(()=>{})
 $('#projectMenu').hidden=true
}
$('#layoutAnalysis').onclick=()=>{
 adjustRails(c=>Object.assign(c,{l:false,r:false,focus:false,left:235,right:380}))
 $('#projectMenu').hidden=true
}
window.addEventListener('resize',()=>{applyLayout();clearTimeout(layoutTimer);layoutTimer=setTimeout(render,30)})
function modeText(){
return Runtime.modeLabel({model:modOn,adding,preview:!!segPreview,contour:ball?(ball.active?'CONTOUR · EDIT':ball.browse?'CONTOUR · BROWSE':'CONTOUR · DRAW'):'',paint:painting,measure:measuring,draw,draft:pending,slice:oblique.on,crop})
}
// TSP2. A reference table preserves identity across history, layers and annotations.
function packSession(root){return Runtime.packSession(root,{views,oblique,segEncode})}
function unpackSession(nodes){return Runtime.unpackSession(nodes,{views,oblique,displayFields})}
const projectID=()=>crypto.randomUUID().replaceAll('-','')
appState.project.id=projectID()
let projectBusy=false
const projectPanel=$('#projectMenu'),projectField=$('#projectName')
let _toastTimer=0
function showSessionToast(msg,err=false){
 const el=document.getElementById('tsToast')
 if(!el||!msg)return
 el.textContent=msg;el.classList.toggle('error',!!err);el.hidden=false
 el.classList.add('show')
 clearTimeout(_toastTimer)
 _toastTimer=setTimeout(()=>{el.classList.remove('show');setTimeout(()=>{if(!el.classList.contains('show'))el.hidden=true},220)},2600)
}
function syncSessionPill(){
 const rawName=(appState.project.name||projectField?.value||'').trim()
 const label=rawName||'Untitled'
 const dirty=!!appState.project.dirty
 const lblEl=document.getElementById('tsSessionLabel')
 if(lblEl)lblEl.textContent='Session'
 const tabBtn=document.getElementById('tsTabProject')
 if(tabBtn)tabBtn.title='Session: '+label+(dirty?' (unsaved)':'')+' · Ctrl+S'
 const dot=document.querySelector('#tsTabProject .tsDirtyDot')
 if(dot)dot.hidden=!dirty
 const saveBtn=document.getElementById('saveProject')
 if(saveBtn)saveBtn.textContent=dirty?'Save *':'Save'
 const wsEl=document.getElementById('sessionWsMeta')
 if(wsEl){
  const p=local?.path||chosen?.name||''
  const short=p.length>28?'…'+p.slice(-26):p
  wsEl.textContent=short?(local?.desktop===false?'Linux · '+short:short):''
  wsEl.title=p
 }
 const pbtn=document.getElementById('projectsBtn')
 if(pbtn)pbtn.classList.toggle('dirty',dirty)
}
function projectNote(msg,err=false){
 $('#projectStatus').textContent=msg;$('#projectStatus').classList.toggle('error',err)
 $('#projectBadge').textContent=msg;$('#projectsBtn').title=msg
 syncSessionPill()
}
function touchProject(){
 if(!tomos.length||switching)return
 appState.project.touch();syncSessionPill()
}
function projectAllowed(){
 return !(drag||draw||pending||ruler?.waiting||switching||exporting||writing||capturing||ball||segPreview||polygonDraft||segBusy||movePreview||selectionPending||modTransfer)
}
async function fingerprint(t){
 const f=await middleFile(t)
 if(f.size==null)await f.slice(0,1024).arrayBuffer()
 if(t.digestStamp===t.stamp&&t.digest)return t.digest
 if(local?.streaming&&t.index!=null){
  const head=await f.slice(0,1024).arrayBuffer()
  t.fileSpacing=Science.parseHeader(new DataView(head),f.size).spacing
  const stamp=t.stamp
  const info=JSON.parse(await postLocal('/stream/digest',JSON.stringify({index:t.index,stamp})))
  if(t.stamp!==stamp)throw Error('Source changed during verification')
  t.digestStamp=stamp;t.contentHash=info.contentHash
  return t.digest=info.hash
 }
 if(local?.remote&&t.index!=null){
  const info=JSON.parse(await postLocal('/remote/digest',JSON.stringify({index:t.index})))
  if(info.stamp!==t.stamp)throw Error('Source changed · '+t.name)
  t.digestStamp=info.stamp
  return t.digest=info.hash
 }
 const chunk=8*1024*1024,hashes=new Uint8Array(32*Math.ceil(f.size/chunk))
 const sha=async bytes=>new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
 let first
 const hex=buffer=>Array.from(buffer,x=>x.toString(16).padStart(2,'0')).join('')
 for(let i=0;i<f.size;i+=chunk){
  const end=Math.min(f.size,i+chunk),bytes=await f.slice(i,end).arrayBuffer()
  if(bytes.byteLength!==end-i)throw Error('Incomplete source · '+t.name)
  hashes.set(await sha(bytes),i/chunk*32)
  // A second digest ignores only MRC CELLA, retaining every density and axis byte.
  if(i===0&&bytes.byteLength>=1024){
   const header=new DataView(bytes,0,1024)
   t.fileSpacing=Science.parseHeader(header,f.size).spacing
   new Uint8Array(bytes,40,12).fill(0)
   first=await sha(bytes)
  }
 }
 t.digest=hex(await sha(hashes))
 if(first){hashes.set(first);t.contentHash=hex(await sha(hashes))}
 t.digestStamp=t.stamp
 return t.digest
}

// Drafts never enter a saved model or an undo snapshot.
let annDraft = null,
  annCursor = null,
  annWarning = "",
  annFrame = 0;
function annCancel() {
  annSuggestion = null;
  annDraft = annCursor = null;
  annWarning = "";
}
function placeParticle(p) {
  annSuggestion = null;
  const o = Runtime.identify(obj);
  if (o.paired && !annDraft) {
    adding = true;
    annDraft = { o, volume, tail: p };
    annCursor = null;
    annWarning = "";
    modUpdate();
    return;
  }
  const tail = o.paired ? annDraft?.tail : null;
  if (tail) {
    try {
      if (!annDraft.head) Runtime.direction(tail, p);
    } catch (e) {
      modelStatus.textContent = e.message;
      return;
    }
  }
  if (tail && o.full && !annDraft.head) {
    annDraft.head = p;
    annCursor = null;
    modUpdate();
    return;
  }
  const side = annDraft?.head ? p : null,
    head = annDraft?.head || p;
  if (side)
    try {
      Runtime.relFrame({ tail, head, side }, [1, 1, 1]);
    } catch (e) {
      modelStatus.textContent = e.message;
      return;
    }
  const center = tail ? Runtime.midpoint(tail, head) : p;
  annCancel();
  const limit = $("#annDistance").valueAsNumber;
  if (
    limit > 0 &&
    o.items.some(([q]) => Math.hypot(...q.map((x, i) => x - center[i])) < limit)
  )
    annWarning = "Nearby particle · check overlap";
  modRemember();
  instance = appendInstance(o);
  o.items[instance].push(center);
  const r = Runtime.identify(o).records[instance];
  if (tail) Object.assign(r, { tail, head, side });
  modVertex = center;
  objectSelected = false;
  drawingModel = false;
  modReveal();
}
function drawAnnotation(v, g) {
  if (!$("#annAxis").checked && !annDraft && !annSuggestion) return;
  function marker(tail, head, color, selected, draft) {
    const [x, y, z] = modProject(v, tail),
      [u, w, d] = head ? modProject(v, head) : [x, y, z];
    if (
      !selected &&
      !draft &&
      Math.min(Math.abs(z), Math.abs(d)) > 1 &&
      z * d > 0
    )
      return;
    g.save();
    g.strokeStyle = g.fillStyle = color;
    g.lineWidth = 1.7;
    g.shadowColor = "#071119";
    g.shadowBlur = 3;
    if (draft || Math.min(Math.abs(z), Math.abs(d)) > 0.55)
      g.setLineDash([4, 3]);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(u, w);
    g.stroke();
    g.setLineDash([]);
    g.beginPath();
    g.arc(x, y, 4, 0, Math.PI * 2);
    g.strokeStyle="#ffb762";
    g.stroke();
    if (head) {
      g.fillRect((x + u) / 2 - 2, (y + w) / 2 - 2, 4, 4);
      g.translate(u, w);
      g.fillStyle=g.strokeStyle="#62ffe1";
      if (Math.hypot(u - x, w - y) < 4) {
        g.font = "bold 13px monospace";
        g.fillText(d > z ? "+" : "−", 6, 4);
      } else {
        g.rotate(Math.atan2(w - y, u - x));
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(-10, 4);
        g.lineTo(-10, -4);
        g.closePath();
        g.fill();
      }
    }
    g.restore();
  }
  if ($("#annAxis").checked)
    for (const o of objects)
      if (!o.type && o.shown)
        o.records?.forEach((r, i) => {
          if (r.tail && inCrop(o.items[i][0]))
            marker(
              r.tail,
              r.head,
              modSelection.has(o.items[i]) ? "#ffcd67" : o.color,
              modSelection.has(o.items[i]),
            );
        });
  if (annSuggestion)
    marker(annSuggestion.tail, annSuggestion.head, "#ffb565", true, true);
  if (annDraft && annDraft.volume === volume) {
    marker(annDraft.tail, annDraft.head || annCursor, "#ffcf69", true, true);
    if (annDraft.head)
      marker(
        Runtime.midpoint(annDraft.tail, annDraft.head),
        annCursor,
        "#ff8795",
        true,
        true,
      );
  }
  if (
    $("#relPanel").open &&
    obj &&
    !obj.type &&
    obj.records?.[instance]?.head
  ) {
    try {
      const { center: p, frame } = relPose(
        obj.records[instance],
        obj.items[instance][0],
      );
      frame.forEach((a, i) =>
        marker(
          p,
          p.map((v, k) => v + a[k] * 8),
          ["#ff8795", "#8ae590", "#70bcff"][i],
          true,
          false,
        ),
      );
    } catch {}
  }
}
for (const v of [...views.filter((v) => v.a), oblique])
  v.c.addEventListener("pointermove", (e) => {
    if (
      !modOn ||
      !annDraft ||
      drag ||
      e.buttons ||
      (v === oblique && (!v.screen || v.rotate))
    )
      return;
    const base = v === oblique ? v.center : P,
      [x, y] = modProject(v, base),
      diff = modDelta(v, e.offsetX - x, e.offsetY - y);
    annCursor = base.map((n, k) => n + diff[k]);
    if (!annFrame)
      annFrame = requestAnimationFrame(() => {
        annFrame = 0;
        if (modOn && annDraft) modPaint();
      });
  });
function annThumb(p, [i, j, k], title, frame = null) {
  const c = document.createElement("canvas"),
    n = (c.width = c.height = 80),
    g = c.getContext("2d");
  const s = Math.max(16, 2 * obj.size) / 40;
  function paintOverlay() {
    g.fillStyle = "#8af8dc";
    g.font = "bold 11px monospace";
    g.fillText(title, 3, 12);
    for (const sign of [-1, 1]) {
      g.fillRect(40 + sign * 5, 40, sign * 5, 1);
      g.fillRect(40, 40 + sign * 5, 1, sign * 5);
    }
  }
  function paintFrom(reader) {
    const q = p.map(Math.round),
      data = g.createImageData(n, n);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        if (frame) {
          for (let a = 0; a < 3; a++)
            q[a] = Math.round(
              p[a] + s * ((x - 40) * frame[i][a] + (40 - y) * frame[j][a]),
            );
        } else {
          q[i] = Math.round(p[i] + (x - 40) * s);
          q[j] = Math.round(p[j] + (y - 40) * s);
        }
        const off = 4 * (x + y * n);
        if (q.some((a, ax) => a < 0 || a >= D[ax])) continue;
        const val = reader(q[0], q[1], q[2]);
        const value = grayFor(Number.isFinite(val) ? val : 0);
        data.data.fill(value, off, off + 3);
        data.data[off + 3] = 255;
      }
    g.putImageData(data, 0, 0);
    paintOverlay();
  }
  if (volume) {
    paintFrom((x, y, z) =>
      voxel(volume, x * volume.stride[0] + y * volume.stride[1] + z * volume.stride[2]),
    );
    if (volume.streaming && currentTomo && currentTomo.index != null && typeof window.fetchSubvolume === "function") {
      const half = Math.ceil(42 * s) + 2;
      const x0 = Math.max(0, Math.floor(p[0] - half)), x1 = Math.min(D[0], Math.ceil(p[0] + half));
      const y0 = Math.max(0, Math.floor(p[1] - half)), y1 = Math.min(D[1], Math.ceil(p[1] + half));
      const z0 = Math.max(0, Math.floor(p[2] - half)), z1 = Math.min(D[2], Math.ceil(p[2] + half));
      const tomoSnap = currentTomo;
      window.fetchSubvolume(tomoSnap, x0, x1, y0, y1, z0, z1).then((box) => {
        if (!box || currentTomo !== tomoSnap || !c.isConnected) return;
        paintFrom((x, y, z) => {
          const ix = x - box.x0, iy = y - box.y0, iz = z - box.z0;
          if (ix < 0 || ix >= box.nx || iy < 0 || iy >= box.ny || iz < 0 || iz >= box.nz) return NaN;
          return box.data[ix + box.nx * (iy + box.ny * iz)];
        });
      });
    }
  } else {
    paintOverlay();
  }
  return c;
}
function annotationPanel() {
  if (
    annDraft &&
    (annDraft.o !== obj ||
      annDraft.volume !== volume ||
      !adding ||
      !obj?.shown ||
      obj.locked)
  )
    annCancel();
  $("#annLayers").hidden = !volume || !layers.length;
  $("#annList").replaceChildren(
    ...layers.map((layer) => {
      layer.uid ??= Runtime.annotationId();
      const b = document.createElement("button");
      b.textContent = layer.name;
      b.classList.toggle("on", layer === activeLayer);
      b.onclick = () => {
        annCancel();
        activeLayer = layer;
        selectionPath = layer.group;
        $("#paintTint").checked = true;
        paintRevision++;
        paintList();
        modUpdate();
      };
      return b;
    }),
  );
  syncSpatial();
  $("#annPanel").hidden = !obj || !!obj.type;
  if (!obj || obj.type) return;
  const r = Runtime.identify(obj).records[instance],
    p = obj.items[instance]?.[0];
  $("#annMode").value = obj.paired ? (obj.full ? "full" : "pair") : "center";
  for(const [i,b] of [...$("#pickModes").children].entries()){b.classList.toggle("on",i===$("#annMode").selectedIndex);b.disabled=obj.locked}
  $("#pickDiameter").disabled=obj.locked||!nmPerVoxel();$("#pickDiameter").value=nmPerVoxel()?+(2*obj.size*nmPerVoxel()).toPrecision(7):"";
  $("#modAdd").textContent = annDraft
    ? annDraft.head
      ? "Pick +X"
      : "Pick head"
    : obj.paired
      ? "Pick tail"
      : "+ Pick";
  $("#annPick").textContent = annDraft
    ? annDraft.head
      ? "Pick +X"
      : "Pick head"
    : obj.paired
      ? "Pick tail"
      : "Pick center";
  $("#annPick").disabled = obj.locked || !obj.shown;
  $("#annCancel").hidden = !annDraft;
  $("#annFlip").disabled = !selectedEntries().some(
    ({ o, i }) => !o.locked && o.shown && o.records[i]?.tail,
  );
  const part = $("#annPart");
  if (part.dataset.id !== r?.uid) part.value = "center";
  part.dataset.id = r?.uid || "";
  part.hidden = !r?.tail;
  part.lastElementChild.disabled = !r?.side;
  if ($("#relPanel").open) relInspect();
  $("#annReview").disabled = !obj.items.length;
  $("#annToMask").disabled = !volume || !obj.items.length || oblique.on;
  const xyz = (p) => p.map((n) => +n.toFixed(2)).join("  ");
  const detail = annDraft
    ? "Tail   " +
      xyz(annDraft.tail) +
      (annDraft.head
        ? "\nPlace off-axis +X point"
        : "\nChange slice or place head")
    : r?.head
      ? "Tail   " +
        xyz(r.tail) +
        "\nCenter " +
        xyz(p) +
        "\nHead   " +
        xyz(r.head) +
        "\nLength " +
        (metric().every((x) => x > 0)
          ? (Runtime.direction(r.tail, r.head, metric()).length / 10).toFixed(
              2,
            ) + " nm"
          : Runtime.direction(r.tail, r.head).length.toFixed(2) + " vox")
      : p
        ? "Center " + xyz(p) + " · Unknown orientation"
        : "";
  $("#annDetails").textContent = [detail, annWarning]
    .filter(Boolean)
    .join("\n");
  $("#annThumbs").replaceChildren(
    ...(volume && p
      ? [
          annThumb(p, [0, 1, 2], "XY"),
          annThumb(p, [0, 2, 1], "XZ"),
          annThumb(p, [1, 2, 0], "YZ"),
        ]
      : []),
  );
  annCount();
}
function annCount() {
  const rows = obj.records.filter(
    (r) => !$("#annAccepted").checked || r.qc === "Accepted",
  );
  const n = rows.filter((r) => r.tail).length;
  $("#annCounts").textContent =
    rows.length +
    " total · " +
    n +
    " directed · " +
    (rows.length - n) +
    " undirected";
  $("#annExport").disabled = !rows.length || !!annDraft;
}
$("#annAccepted").onchange = annCount;
$("#annPick").onclick = () => $("#modAdd").click();
$("#annMode").onchange = (e) => {
  e.target.blur();
  annCancel();
  obj.full = e.target.value === "full";
  obj.paired = e.target.value !== "center";
  changedModel();
  $("#modAdd").click();
};
$("#annAxis").onchange = modPaint;
$("#annCancel").onclick = () => {
  annCancel();
  modUpdate();
};
$("#annFlip").onclick = () => {
  const rows = selectedEntries().filter(
    ({ o, i }) => !o.locked && o.shown && o.records[i].tail,
  );
  if (!rows.length) return;
  modRemember();
  for (const { o, i } of rows) {
    const r = o.records[i];
    [r.head, r.tail] = [r.tail, r.head];
  }
  modUpdate();
};
let reviewPage = 0;
const reviewSet = new Set();
function renderPicks() {
  const filter = $("#annFilter").value;
  const list = obj.records
    .map((r, i) => i)
    .filter(
      (i) => filter === "All" || (obj.records[i].qc || "Unrated") === filter,
    );
  const end = Math.max(0, Math.ceil(list.length / 30) - 1);
  reviewPage = clamp(reviewPage, 0, end);
  $("#annPage").textContent =
    reviewPage + 1 + " / " + (end + 1) + " · " + list.length;
  $("#annNext").disabled = reviewPage === end;
  $("#annPrev").disabled = !reviewPage;
  $("#annGrid").replaceChildren(
    ...list.slice(reviewPage * 30, reviewPage * 30 + 30).map((i) => {
      const b = document.createElement("button"),
        r = obj.records[i];
      b.dataset.item = i;
      b.classList.toggle("on", reviewSet.has(i));
      b.append(
        annThumb(obj.items[i][0], [0, 1, 2], r.tail ? "Axis" : "XY"),
        document.createTextNode(obj.names[i] + " · " + (r.qc || "Unrated")),
      );
      b.onclick = () => {
        if (b.classList.toggle("on")) reviewSet.add(i);
        else reviewSet.delete(i);
      };
      b.ondblclick = () => {
        $("#annDialog").close();
        modChoose(obj, i);
      };
      return b;
    }),
  );
  $("#annRatings")
    .querySelectorAll("button")
    .forEach((b) => (b.disabled = obj.locked));
}
$("#annReview").onclick = () => {
  annCancel();
  annotationPanel();
  reviewSet.clear();
  reviewPage = 0;
  $("#annFilter").value = "All";
  renderPicks();
  $("#annDialog").showModal();
};
$("#annClose").onclick = () => $("#annDialog").close();
$("#annFilter").onchange = () => {
  reviewPage = 0;
  reviewSet.clear();
  renderPicks();
};
$("#annAll").onclick = () =>
  $("#annGrid")
    .querySelectorAll("button:not(.on)")
    .forEach((b) => b.click());
for (const [id, step] of [
  ["annNext", 1],
  ["annPrev", -1],
])
  $("#" + id).onclick = () => {
    reviewSet.clear();
    reviewPage += step;
    renderPicks();
  };
$("#annRatings").onclick = (e) => {
  if (!reviewSet.size || obj.locked || e.target.tagName !== "BUTTON") return;
  modRemember();
  for (const i of reviewSet)
    obj.records[i].qc =
      e.target.textContent === "Unrated" ? "" : e.target.textContent;
  reviewSet.clear();
  renderPicks();
  modelUI();
};
async function particleBundle(o, accepted, random) {
  const { rows, directed, motl, axes, coords } = Runtime.particleTables(
    o,
    metric(),
    accepted,
    random,
  );
  const zip = roiArchive("Particles/"),
    files = new Map();
  const add = (key, text) => files.set(key, new Blob([text + "\n"]));
  const mod = (name, pts, type = 0) =>
    files.set(
      name + ".mod",
      encodeMod([demoObject(name, type, o.color, type ? 2 : o.size, pts)]),
    );
  add("coordinates.csv", coords);
  mod("all_centers", [rows.map((r) => r.center)]);
  if (directed.length) {
    mod(
      "pairs",
      directed.map((r) => [r.head, r.tail]),
      1,
    );
    for (const key of ["head", "center", "tail"])
      mod(key === "center" ? "centroid" : key, [directed.map((r) => r[key])]);
    add("pairs_InitMOTL.csv", motl);
    add("pairs_RotAxes.csv", axes);
  }
  add(
    "manifest.json",
    JSON.stringify(
      {
        version: 1,
        source: source(),
        object: o.name,
        objectId: o.uid,
        dimensions: D,
        spacing: metric(),
        offset: volume?.offsetXYZ,
        coordinates: "zero-based XYZ voxel centers; IMOD XY +0.5",
        reference: "Y",
        axis: "head minus tail in voxel coordinates",
        roll: random ? "random radians" : "fixed zero",
        rows,
      },
      null,
      2,
    ),
  );
  for (const [name, blob] of files) await zip.add(name, blob);
  return zip.finish();
}
$("#annExport").onclick = async () => {
  const b = $("#annExport"),
    name = modelStem() + "_particles.zip",
    src = volume,
    dir = directoryKey,
    target = chosen;
  b.disabled = true;
  try {
    const file = await particleBundle(
      obj,
      $("#annAccepted").checked,
      $("#annRoll").checked,
    );
    if (volume !== src || dir !== directoryKey || target !== chosen)
      throw Error("Workspace changed. Retry export.");
    if (chosen || serverActive())
      modelStatus.textContent =
        "Saved · Model/" + (await saveLocal(name, file, "Model"));
    else {
      downloadBlob(name, file);
      modelStatus.textContent = name;
    }
  } catch (e) {
    modelStatus.textContent = e.message;
  } finally {
    if (obj && !obj.type) annCount();
    else b.disabled = false;
  }
};

// The file picker grants access only to explicitly selected files.
let relRows = [],
  relOwner = null,
  relRolls = new Map(),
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
  if (!t) throw Error("Open a tomogram first");
  const dims = t.variant?.originalShape || (t === currentTomo ? D : t.cover?.shape || t.stack?.shape),
    spacing = startSpacing(t)?.map(x=>x/(t.variant?.scale||1));
  if (!dims || !spacing) throw Error("Wait for the Start list to load");
  const bin = +binInfo(sourceGrid(t)) || 1;
  return {
    dims,
    spacing,
    bin,
    name: Runtime.relStem(t.name),
    size: dims.map((n) => n * bin),
    pixel: spacing[0] / bin,
    offset: [0, 0, 0],
    sign: [1, 1, 1],
    ...t.relGrid,
  };
}
function relGet(t) {
  return Runtime.relGrid({ ...relInfo(t), out: $("#relOut").valueAsNumber });
}
function relMaps() {
  const list = $("#relMaps");
  list.replaceChildren();
  for (const t of relTargets()) {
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
      confirmed: "Confirm grid override",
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
    const result = Runtime.relParse(await f.text());
    for (const m of result.meta) meta.push(m);
    for (const row of result.rows) rows.push(row);
    refs.push(...result.refs);
  }
  if (owner !== currentTomo) throw Error("Tomogram changed. Retry.");
  if (refs.length && !rows.length && !meta.length)
    throw Error("Select the referenced STAR files too: " + refs.join(", "));
  if (!rows.length && !meta.length) throw Error("No supported STAR tables");
  const names = [...new Set(rows.map((r) => r.name))];
  if (new Set(rows.map((r) => r.centered)).size > 1)
    throw Error("Load one STAR coordinate convention at a time");
  if (rows.length) $("#relVersion").value = rows[0].centered ? "5" : "3";
  const candidates = meta.concat(
    names
      .filter((name) => !meta.some((m) => m.name === name))
      .map((name) => ({ name })),
  );
  const matches = [];
  for (const t of tomos) {
    const m = Runtime.relMatch(t.name, candidates);
    if (!m) continue;
    const patch = { name: m.name };
    if (m.size)
      Object.assign(patch, {
        size: m.size,
        pixel: m.pixel,
        bin: m.bin || +binInfo(t) || startSpacing(t)[0] / m.pixel,
        confirmed: false,
      });
    matches.push([t, patch]);
  }
  for (const [t, patch] of matches) t.relGrid = { ...t.relGrid, ...patch };
  if (matches.length) touchProject();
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
    names.slice(0, 6).join(", ") +
    (refs.length ? "\n" + refs.join("\n") : "");
  if (names.length > 1 || meta.length > 1) $("#relScope").value = "all";
  $("#relMapping").open = true;
  relScopeChange();
  relMsg("Review grid matches before appending. Existing picks are kept.");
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
  relGuard(() => {
    if (
      !relOwner ||
      !relOwner.includes(currentTomo) ||
      relOwner.some((t) => !tomos.includes(t))
    )
      throw Error("Reload STAR files for this project");
    const map = relGrids(),
      groups = new Map();
    let count = 0;
    for (const row of relRows) {
      const match = map.get(row.name);
      if (!match) {
        if ($("#relScope").value === "all")
          throw Error("Unmatched: " + row.name);
        continue;
      }
      const { grid, t } = match,
        { center, r } = grid.decode(row);
      if (!groups.has(t)) groups.set(t, new Map());
      const classes = groups.get(t);
      if (!classes.has(row.cls)) {
        const o = demoObject("RELION · " + row.cls, 0, typeColors[0], 10);
        o.starClass = row.cls;
        o.records = [];
        classes.set(row.cls, o);
      }
      const o = classes.get(row.cls),
        i = appendInstance(o, true);
      o.items[i].push(gridPoint(t.variant?.forward,center));
      o.records.push({ ...gridRecord(r,t.variant?.forward), uid: Runtime.annotationId() });
      if (row.id) o.names[i] = row.id;
      count++;
    }
    if (!count)
      throw Error("No matching particles. Check STAR names and scope.");
    for (const [t, classes] of groups) {
      const added = Array.from(classes.values(), (o) => Runtime.identify(o));
      if (t === currentTomo) {
        modRemember();
        objects.push(...added);
        modChoose(added[0], 0);
      } else {
        const target = t.state?.model?.objects || (t.annotationObjects ??= []);
        target.push(...added);
      }
    }
    touchProject();
    $("#relImport").disabled = true;
    relMsg(
      "Appended " +
        count +
        " particles in " +
        groups.size +
        " tomograms · " +
        (relRows.length - count) +
        " outside scope",
    );
  });
function relRotation(r) {
  const mode = $("#relRoll").value;
  if (mode === "random" && !r.side) {
    if (!relRolls.has(r.uid)) relRolls.set(r.uid, Math.random() * 360);
    return relRolls.get(r.uid);
  }
  const angle = mode === "manual" ? $("#relAngle").valueAsNumber : 0;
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
  "relOut",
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
function relBuild() {
  relClear();
  if (annDraft) throw Error("Finish or cancel the current pick");
  const version = +$("#relVersion").value,
    qc = $("#relQC").value,
    groups = [[], []],
    names = new Set();
  for (const [name, { t, grid }] of relGrids()) {
    const models = $("#relScope").value === "object" ? [obj] : relModels(t);
    models
      .filter((o) => !o.type)
      .forEach((o, j) => {
        Runtime.identify(o).records.forEach((r, i) => {
          if (qc && (r.qc || "Unreviewed") !== qc) return;
          const { center, frame } = relPose(...onSource(t,r,o.items[i][0]));
          const pos = grid.encode(center, version);
          groups[+!!frame].push({
            name,
            pos,
            cls: o.starClass ?? j + 1,
            frame: frame && grid.transform(frame),
            rel: r.rel,
            tubeId: r.tubeId ?? null,
            trackLength: r.trackLength ?? null,
          });
          names.add(name);
        });
      });
  }
  const files = [];
  groups.forEach((rows, i) => {
    if (rows.length)
      files.push([
        i ? "particles.star" : "centers.star",
        Runtime.relWrite(rows, version, starValue),
      ]);
  });
  if (!files.length) throw Error("No matching particles");
  $("#relText").hidden = false;
  $("#relText").textContent = files
    .map(([name, text]) => name + "\n" + text.split("\n", 19).join("\n"))
    .join("\n");
  relMsg(
    names.size +
      " tomograms · " +
      groups[1].length +
      " oriented · " +
      groups[0].length +
      " centers",
  );
  return files;
}
$("#relPreview").onclick = () => relGuard(relBuild);
$("#relSave").onclick = () =>
  relGuard(async () => {
    const files = relBuild(),
      dir = directoryKey,
      src = volume,
      target = chosen;
    let blob,
      name = "relion" + $("#relVersion").value + "_";
    if (files.length === 1) {
      name += files[0][0];
      blob = new Blob([files[0][1]]);
    } else {
      const zip = roiArchive("RELION/");
      for (const [key, text] of files) await zip.add(key, new Blob([text]));
      blob = await zip.finish();
      name += "picks.zip";
    }
    if (dir !== directoryKey || src !== volume || target !== chosen)
      throw Error("Workspace changed");
    if (chosen || serverActive())
      relMsg("Saved · Model/" + (await saveLocal(name, blob, "Model")));
    else {
      downloadBlob(name, blob);
      relMsg("Download · " + name);
    }
  });

// Cross-editor history shares chronological ordering without copying image bytes.
const annRedo = new WeakMap();
function annBranch() {
  annRedo.delete(logbook || modHistory);
}
function annotationStep(redo) {
  if (annDraft) {
    annCancel();
    modUpdate();
    return;
  }

  if (segPreview || drag || segBusy || polygonDraft) return;
  if (!modOn && modSource !== volume) {
    if (logbook) jump7(logbook.pos + (redo ? 1 : -1));
    return;
  }
  const stack = annRedo.get(logbook || modHistory) || [];
  const image = logbook?.entries[logbook.pos],
    prior = modSource === volume ? modHistory.at(-1) : null;
  if (redo) {
    const next = stack.at(-1);
    if (!next || next.rev !== sequence) return;
    stack.pop();
    if (next.model) {
      stepModel(true);
      if (modHistory.length) modHistory.at(-1).stamp = next.stamp;
    } else jump7(logbook.pos + 1);
  } else {
    const model =
      prior && (!image || !logbook.pos || (prior.stamp || 0) >= image.stamp);
    if (!model && !logbook?.pos) return;
    if (stack.at(-1)?.rev !== sequence) stack.length = 0;
    stack.push({
      model: !!model,
      rev: sequence,
      stamp: model ? prior.stamp : image.stamp,
    });
    annRedo.set(logbook || modHistory, stack);
    if (model) stepModel(false);
    else jump7(logbook.pos - 1);
  }
  if (modOn) modUpdate();
  touchProject();
}
function sphereStrokes(centers, radius, erase, note) {
  const strokes = [],
    s = metric(),
    spacing = s.every((x) => x > 0) ? s.map((v) => v / s[0]) : [1, 1, 1];
  let bytes = 0;
  for (const p of centers)
    Runtime.spherePlanes(p, radius, spacing, viewBox(), (mask, z, box) => {
      const stroke = planeStroke(mask, [0, 1, 2], z, box, note);
      if (stroke) {
        bytes += stroke.bits.length;
        if (bytes > 32000000 || strokes.length >= 100000)
          throw Error("Select fewer particles or a smaller radius.");
        stroke.erase = erase;
        strokes.push(stroke);
      }
    });
  return strokes;
}
function ballStroke(s) {
  const [i, j, k] = s.a,
    points = [];
  for (const [x, y] of s.points) {
    const q = [];
    q[i] = x - 0.5;
    q[j] = y - 0.5;
    q[k] = s.center;
    const prev = points.at(-1);
    if (prev) {
      const steps = Math.ceil(
        Math.hypot(x - 0.5 - prev[i], y - 0.5 - prev[j]) /
          Math.max(0.5, s.radius / 2),
      );
      for (let t = 1; t < steps; t++)
        points.push(q.map((v, a) => prev[a] + ((v - prev[a]) * t) / steps));
    }
    points.push(q);
  }
  try {
    const out = sphereStrokes(
      points,
      s.radius,
      s.erase,
      s.erase ? "Erase ball" : "Ball brush",
    );
    if (!out.length) return;
    s.layer.strokes = s.layer.strokes.concat(out);
    paintChange(() => s.layer.strokes.splice(-out.length));
  } catch (err) {
    segMsg(err.message);
    render();
  }
}
function newDerivedLayer(name, strokes, origin) {
  if (!strokes.length || layers.length >= 512)
    throw Error("Empty mask or label limit reached.");
  const prev = activeLayer;
  const layer = {
    uid: Runtime.annotationId(),
    name: name.slice(0, 48),
    group: selectionPath,
    serial: layers.length + 1,
    color: obj?.color || "#5ceace",
    strokes,
    origin,
  };
  layers.push(layer);
  activeLayer = layer;
  $("#paintTint").checked = true;
  paintChange(() => {
    layers.splice(layers.indexOf(layer), 1);
    activeLayer = prev;
  });
  touchProject();
  if (modOn) {
    $("#annLayers").open = true;
    modUpdate();
  }
}
$("#annToMask").onclick = () => {
  try {
    const centers = obj.items.map((a) => a[0]);
    newDerivedLayer(
      obj.name + " · spheres",
      sphereStrokes(centers, obj.size, false, "Particle approximation"),
      { object: obj.uid, ids: obj.records.map((r) => r.uid), radius: obj.size },
    );
    modelStatus.textContent =
      "Created approximate mask · " + centers.length + " centers";
  } catch (e) {
    modelStatus.textContent = e.message;
  }
};
let annProposal;
function clearCenters() {
  annProposal = null;
  $("#annAccept").hidden = $("#annReject").hidden = true;
  $("#annMsg").textContent = "";
}
$("#annReject").onclick = clearCenters;
$("#annCenters").onclick = () => {
  clearCenters();
  try {
    if (
      !activeLayer?.strokes.length ||
      segBusy ||
      segPreview ||
      ball ||
      polygonDraft
    )
      throw Error("Finish a label first.");
    const box = viewBox().map((a) => a.slice());
    for (let k = 0; k < 3; k++) {
      const strokes = activeLayer.strokes;
      box[0][k] = Math.max(
        box[0][k],
        strokes.reduce((n, s) => Math.min(n, s.lo[k]), Infinity),
      );
      box[1][k] = Math.min(
        box[1][k],
        strokes.reduce((n, s) => Math.max(n, s.hi[k]), -Infinity),
      );
    }
    const dims = lengths(box);
    if (dims.some((n) => n <= 0) || dims.reduce((n, v) => n * v, 1) > 16000000)
      throw Error("Crop around the label (up to 16M voxels).");
    const points = Runtime.components(
      selectionGrid(...box, dims),
      dims,
      box[0],
      Math.max(1, $("#annMin").valueAsNumber || 1),
    );
    if (!points.length) throw Error("No matching components.");
    annProposal = {
      points,
      volume,
      layer: activeLayer,
      revision: paintRevision,
      box: String(viewBox()),
    };
    $("#annMsg").textContent =
      points.length +
      " candidate centers · " +
      points
        .slice(0, 3)
        .map((r) => r.point.map((x) => +x.toFixed(1)).join(", "))
        .join(" / ");
    $("#annAccept").hidden = $("#annReject").hidden = false;
  } catch (e) {
    $("#annMsg").textContent = e.message;
  }
};
$("#annAccept").onclick = () => {
  const proposal = annProposal;
  clearCenters();
  if (
    !proposal ||
    proposal.volume !== volume ||
    proposal.layer !== activeLayer ||
    proposal.revision !== paintRevision ||
    proposal.box !== String(viewBox())
  )
    return segMsg("Label changed. Preview again.");
  const o = Runtime.identify(
    demoObject(
      activeLayer.name + " centers",
      0,
      activeLayer.color,
      5,
      proposal.points.map((r) => [r.point]),
    ),
  );
  o.originLabel = activeLayer.uid ??= Runtime.annotationId();
  o.records.forEach((r, i) => {
    r.qc = "Uncertain";
    r.voxels = proposal.points[i].count;
  });
  modelMode(true);
  if (!modOn) return;
  modRemember();
  objects.push(o);
  o.expanded = true;
  modChoose(o, 0);
  touchProject();
};
function syncLabelTools() {
  const other = $("#annOther"),
    sel = $("#annZ"),
    axis = imageView.a[2];
  const key = JSON.stringify([
    paintRevision,
    axis,
    layers.indexOf(activeLayer),
  ]);
  if (key === sel.dataset.key) return;
  sel.dataset.key = key;
  other.replaceChildren(
    ...layers.flatMap((m, i) =>
      m === activeLayer ? [] : [new Option(m.name, i)],
    ),
  );
  const planes = new Map();
  for (const s of activeLayer?.strokes || [])
    if (s.a[2] === axis && !s.erase)
      planes.set(
        s.center ?? s.lo[axis],
        s.note?.startsWith("Interpolate") ? "Suggested" : "Marked",
      );
  sel.replaceChildren(
    ...[...planes]
      .sort(([a], [b]) => a - b)
      .map(([z, label]) => new Option(axes[axis] + " " + z + " · " + label, z)),
  );
  $("#annJump").disabled = !planes.size;
}
$("#annJump").onclick = () =>
  setSlice(imageView.a[2], Number($("#annZ").value));
$("#segExtent").onchange = () => segTools();
$("#annRun").onclick = async () => {
  if (
    !segActive ||
    !activeLayer ||
    segPreview ||
    segBusy ||
    ball ||
    polygonDraft
  )
    return;
  const op = $("#annOp").value,
    other = layers[$("#annOther").value],
    otherNeeded = ["Intersection", "Union", "Subtract"].includes(op);
  const range = [$("#annLow").valueAsNumber, $("#annHigh").valueAsNumber],
    box = copy(viewBox()),
    m = activeLayer,
    version = paintRevision;
  const out = [],
    halo = ["Open", "Close"].includes(op) ? 2 : 1;
  if (otherNeeded && !other) return segMsg("Choose another label.");
  if (
    op === "Density range" &&
    (!range.every(Number.isFinite) || range[0] > range[1])
  )
    return segMsg("Check density limits.");
  segBusy = true;
  segTools();
  try {
    let bytes = 0,
      count = 0;
    for (const [a, b] of Runtime.maskTiles(box)) {
      if (count++ % 4 === 0) {
        segMsg("Preview · block " + count);
        await new Promise((r) => setTimeout(r, 0));
        if (
          !segActive ||
          activeLayer !== m ||
          version !== paintRevision ||
          String(box) !== String(viewBox())
        ) {
          segMsg("Preview canceled.");
          return;
        }
      }
      const lo = a.map((x, k) => Math.max(box[0][k], x - halo)),
        hi = b.map((x, k) => Math.min(box[1][k], x + halo)),
        size = lengths([lo, hi]);
      const before = selectionGrid(lo, hi, size, m),
        after =
          op === "Density range"
            ? null
            : Runtime.refineMask(
                before,
                size,
                op,
                otherNeeded ? selectionGrid(lo, hi, size, other) : null,
              );
      const [w, h] = lengths([a, b]);
      for (let z = a[2]; z < b[2]; z++) {
        const delta = [new Uint8Array(w * h), new Uint8Array(w * h)];
        let changed = false;
        for (let y = a[1]; y < b[1]; y++)
          for (let x = a[0]; x < b[0]; x++) {
            const index =
              x - lo[0] + size[0] * (y - lo[1] + size[1] * (z - lo[2]));
            let next;
            if (after) next = after[index];
            else {
              const [sx, sy, sz] = volume.stride,
                value = voxel(volume, x * sx + y * sy + z * sz);
              next = Number(value >= range[0] && value <= range[1]);
            }
            if (next === before[index]) continue;
            changed = true;
            delta[next][x - a[0] + w * (y - a[1])] = 1;
          }
        if (changed)
          delta.forEach((mask, index) => {
            const s = planeStroke(mask, [0, 1, 2], z, [a, b], op);
            if (s) {
              s.erase = !index;
              out.push(s);
              bytes += s.bits.length;
            }
          });
        if (out.length > 30000 || bytes > 32000000)
          throw Error("Preview too large. Use a smaller crop.");
      }
    }
    if (!out.length) return segMsg("No change.");
    segPreview = { m, out };
    paintRevision++;
    segMsg(op + " · inspect before applying.");
    render();
  } catch (e) {
    segMsg(e.message);
  } finally {
    segBusy = false;
    segTools();
  }
};

function annRun(id, fn) {
  $("#" + id).onclick = async () => {
    try {
      await fn();
    } catch (e) {
      modelStatus.textContent = e.message;
    }
  };
}
function annSpacing() {
  const s = metric();
  if (!s.every((x) => x > 0)) throw Error("Set voxel spacing first.");
  return s.map((x) => x / 10);
}
function annPath(o, i) {
  return Runtime.tracePath(o.items[i], annSpacing(), o.type === 1 && o.smooth);
}
function curvePanel() {
  const a = obj?.items[instance];
  $("#annCurve").hidden = !obj?.type;
  if (!obj?.type) return;
  $("#annFiber").hidden = obj.type !== 1;
  $("#annSurface").hidden = obj.type !== 2;
  $("#annSmooth").checked = !!obj.smooth;
  $("#annOpen").checked = !!obj.open;
  for (const b of $("#annCurve").querySelectorAll("button"))
    b.disabled = obj.locked || !obj.shown;
  const label = $("#annLength");
  label.textContent = "Select a trace";
  if (a?.length > 1)
    try {
      const path = annPath(obj, instance),
        s = annSpacing();
      const length = path
        .slice(1)
        .reduce((n, p, i) => n + Runtime.physicalDistance(path[i], p, s), 0);
      label.textContent = length.toFixed(2) + " nm · " + a.length + " points";
    } catch (e) {
      label.textContent = e.message;
    }
}
function activeTrace() {
  const a = obj.items[instance];
  if (!a || obj.locked || !obj.type) throw Error("Select an editable trace.");
  return a;
}
for (const [id, key] of [
  ["annSmooth", "smooth"],
  ["annOpen", "open"],
])
  $("#" + id).onchange = (e) => {
    modRemember();
    obj[key] = e.target.checked;
    modUpdate();
  };
annRun("annReverse", () => {
  const a = activeTrace();
  modRemember();
  a.reverse();
  modUpdate();
});
annRun("annExtend", () => {
  activeTrace();
  adding = drawingModel = true;
  modUpdate();
});
annRun("annInsert", () => {
  const a = activeTrace(),
    i = a.indexOf(modVertex);
  if (i < 0 || !a[i + 1]) throw Error("Select a point before the end.");
  modRemember();
  modVertex = Runtime.midpoint(a[i], a[i + 1]);
  a.splice(i + 1, 0, modVertex);
  modUpdate();
});
annRun("annSplit", () => {
  const a = activeTrace(),
    i = a.indexOf(modVertex);
  if (i < 1 || i === a.length - 1) throw Error("Select an interior vertex.");
  modRemember();
  const j = appendInstance(obj);
  obj.items[j] = [a[i].slice(), ...a.splice(i + 1)];
  modChoose(obj, j, false);
});
annRun("annJoin", () => {
  const a = selectedEntries();
  if (a.length !== 2 || a.some((r) => r.o !== obj))
    throw Error("Select two traces in the same object.");
  if (a[0].a.length + a[1].a.length > 100000) throw Error("Trace too large.");
  modRemember();
  a[0].o.items[a[0].i] = a[0].a.concat(a[1].a);
  removeEntries([a[1]]);
  modChoose(obj, a[0].i, false);
});
function _sampleFilamentsToParticles(indices) {
  const spacing = annSpacing();
  const stepNm = $("#annStep").valueAsNumber;
  if (!(Number.isFinite(stepNm) && stepNm > 0))
    throw Error("Set a positive resampling interval (nm).");
  const avgSp = (spacing[0] + spacing[1] + spacing[2]) / 3 || 1;
  const halfLenVox = Math.max(1.5, Math.min(8, (stepNm / avgSp) * 0.45));
  const allPts = [], allMeta = [];
  let tubeNum = 0;
  for (const idx of indices) {
    const path = annPath(obj, idx);
    if (!path || path.length < 2) continue;
    tubeNum++;
    const { samples } = Runtime.resample(path, spacing, stepNm);
    const parentUid = Runtime.identify(obj).records[idx]?.uid;
    for (const s of samples) {
      allPts.push([s.point]);
      const u = s.tangent || [0, 0, 1];
      allMeta.push({
        parent: parentUid,
        tangent: u,
        tail: s.point.map((c, k) => c - u[k] * halfLenVox),
        head: s.point.map((c, k) => c + u[k] * halfLenVox),
        tubeId: tubeNum,
        trackLength: +(Number(s.dist || 0) * 10).toFixed(2),
      });
    }
  }
  if (!allPts.length) throw Error("No valid filaments with at least 2 points.");
  const o = Runtime.identify(
    demoObject(
      obj.name + (indices.length > 1 ? " · all samples" : " · samples"),
      0,
      obj.color,
      Math.max(3, Math.round(halfLenVox)),
      allPts,
    ),
  );
  o.paired = true;
  o.records.forEach((r, i) => Object.assign(r, allMeta[i]));
  $("#annAxis").checked = true;
  $("#relTangent").checked = true;
  modRemember();
  objects.push(o);
  modChoose(o, 0);
  modelStatus.textContent =
    "Sampled " + allPts.length + " particles across " + tubeNum + " filament(s) · Tube IDs & polarity ready for RELION-5";
}
annRun("annSample", () => {
  activeTrace();
  _sampleFilamentsToParticles([instance]);
});
annRun("annSampleAll", () => {
  if (!obj || obj.type !== 1 || !obj.items.length)
    throw Error("Select a Filament object with at least one trace.");
  _sampleFilamentsToParticles(obj.items.map((_, i) => i));
});
annRun("annTubeMask", () => {
  activeTrace();
  const spacing = annSpacing(),
    radius = $("#annTube").valueAsNumber;
  if (!volume || !(radius >= 1))
    throw Error("Set a valid radius and load a volume.");
  const path = annPath(obj, instance),
    { samples } = Runtime.resample(
      path,
      spacing,
      Math.min(...spacing) * Math.max(0.5, radius / 3),
    );
  const pts = [...samples.map((r) => r.point), path.at(-1)];
  newDerivedLayer(
    obj.name + " tube",
    sphereStrokes(pts, radius, false, "Tube"),
    { parent: obj.records[instance].uid, radius },
  );
});
function xyContours(o = obj) {
  if (!o.items.length) throw Error("Draw XY contours first.");
  return o.items
    .map((a) => {
      if (
        a.length < (o.open ? 2 : 3) ||
        a.some((p) => Math.abs(p[2] - Math.round(a[0][2])) > 0.01)
      )
        throw Error("Use planar XY contours.");
      return a;
    })
    .sort((a, b) => a[0][2] - b[0][2]);
}
annRun("annFill", () => {
  if (!volume || obj.open)
    throw Error("Choose closed XY contours in a loaded volume.");
  const box = viewBox(),
    [w, h] = lengths(box),
    c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d"),
    strokes = [];
  for (const a of xyContours()) {
    const z = Math.round(a[0][2]);
    if (z < box[0][2] || z >= box[1][2]) continue;
    g.clearRect(0, 0, w, h);
    g.beginPath();
    a.forEach(([x, y]) => g.lineTo(x + 0.5 - box[0][0], y + 0.5 - box[0][1]));
    g.closePath();
    g.fill();
    const raw = g.getImageData(0, 0, w, h).data,
      mask = Uint8Array.from({ length: w * h }, (_, i) =>
        Number(raw[i * 4 + 3] > 127),
      );
    const s = planeStroke(mask, [0, 1, 2], z, box, "Membrane outline");
    if (s) strokes.push(s);
  }
  newDerivedLayer(obj.name + " sections", strokes, { parent: obj.uid });
});
annRun("annMesh", async () => {
  const rows = xyContours(),
    faces = Runtime.loftTriangles(rows, obj.open);
  const spacing = annSpacing(),
    lines = ["# TomoSpace XYZ nm. Corresponding vertex order. Uncapped loft."];
  for (const p of rows.flat())
    lines.push("v " + p.map((x, k) => x * spacing[k]).join(" "));
  for (const face of faces) lines.push("f " + face.map((i) => i + 1).join(" "));
  const archive = roiArchive("Model/");
  await archive.add("loft.obj", new Blob([lines.join("\n")]));
  const name = modelStem() + "_loft.zip";
  if (chosen || serverActive())
    modelStatus.textContent =
      "Saved · Model/" + (await saveLocal(name, archive.finish(), "Model"));
  else downloadBlob(name, archive.finish());
});
function syncSpatial() {
  const el = $("#annRef"),
    prev = el.value;
  el.replaceChildren(
    ...layers.map((m, i) => new Option(m.name, "l" + i)),
    ...objects.flatMap((o, i) =>
      o.type ? [new Option(o.name, (o.type === 2 ? "m" : "f") + i)] : [],
    ),
  );
  if ([...el.options].some((o) => o.value === prev)) el.value = prev;
  annNormalTools();
}
annRun("annMatch", () => {
  const ref = $("#annRef").value,
    i = Number(ref.slice(1)),
    op = $("#annRelation").value;
  if (
    !ref ||
    ref[0] !== ({ "Near curve": "f", "Near surface": "m" }[op] || "l")
  )
    throw Error("Choose the matching reference type.");
  let match;
  if (ref[0] === "l") {
    const layer = layers[i];
    match = (p) => {
      const lo = p.map(Math.round);
      return (
        inBounds(lo, [[0, 0, 0], D]) &&
        !!selectionGrid(
          lo,
          lo.map((x) => x + 1),
          [1, 1, 1],
          layer,
        )[0] ===
          (op === "Inside label")
      );
    };
  } else {
    const s = annSpacing(),
      limit = $("#annRange").valueAsNumber;
    if (ref[0] === "m") {
      const o = objects[i],
        rows = xyContours(o),
        faces = Runtime.loftTriangles(rows, o.open),
        vertices = rows.flat();
      if (faces.length * obj.items.length > 2000000)
        throw Error("Select a smaller reference mesh.");
      match = (p) =>
        Runtime.nearestSurface(p, vertices, faces, s).distance <= limit;
    } else {
      const paths = objects[i].items.map((_, j) => annPath(objects[i], j));
      match = (p) =>
        paths.some((path) =>
          path.some((b, j) => {
            if (!j) return Runtime.physicalDistance(p, b, s) <= limit;
            const a = path[j - 1],
              d = b.map((x, k) => (x - a[k]) * s[k]);
            const u = clamp(
              d.reduce((n, x, k) => n + x * (p[k] - a[k]) * s[k], 0) /
                (d.reduce((n, x) => n + x * x, 0) || 1),
              0,
              1,
            );
            return (
              Runtime.physicalDistance(
                p,
                b.map((x, k) => a[k] + (x - a[k]) * u),
                s,
              ) <= limit
            );
          }),
        );
    }
  }
  modSelection = new Set(obj.items.filter((a) => inCrop(a[0]) && match(a[0])));
  instance = obj.items.findIndex((a) => modSelection.has(a));
  objectSelected = false;
  modAnchor = obj.items[instance];
  modUpdate();
  modelStatus.textContent = modSelection.size + " matching particles";
});
annRun("annGroup", () => {
  const entries = selectedEntries().filter((e) => e.o === obj);
  if (!entries.length) throw Error("Select particles first.");
  const o = Runtime.identify(
    demoObject(
      obj.name + " subset",
      0,
      obj.color,
      obj.size,
      entries.map((e) => copy(e.a)),
    ),
  );
  o.records = entries.map(({ i }) => ({
    ...copy(obj.records[i]),
    parent: obj.records[i].uid,
    uid: Runtime.annotationId(),
  }));
  modRemember();
  objects.push(o);
  modChoose(o, 0);
});
let annSuggestion = null;
function annNormalTools() {
  const ref = $("#annRef").value;
  $("#annNormalTools").hidden = ref[0] !== "m";
  const r = obj?.records?.[instance];
  if (
    annSuggestion &&
    (annSuggestion.record !== r ||
      annSuggestion.ref !== ref ||
      obj.locked ||
      !obj.shown ||
      annSuggestion.rev !== modelRevision)
  )
    annSuggestion = null;
  $("#annNormal").disabled =
    !r || !!r.tail || obj.locked || !obj.shown || !!annDraft;
  $("#annUseNormal").hidden = $("#annDropNormal").hidden = !annSuggestion;
  $("#annNormalInfo").textContent = annSuggestion
    ? "Derived endpoints · " +
      annSuggestion.distance.toFixed(2) +
      " nm from surface"
    : "";
}
$("#annRef").onchange =
  $("#annSpan").oninput =
  $("#annDropNormal").onclick =
    () => {
      annSuggestion = null;
      annNormalTools();
      modPaint();
    };
annRun("annNormal", () => {
  const ref = $("#annRef").value,
    o = objects[+ref.slice(1)],
    rows = xyContours(o);
  const p = obj.items[instance][0],
    s = annSpacing(),
    span = $("#annSpan").valueAsNumber;
  const { unit, distance } = Runtime.nearestSurface(
    p,
    rows.flat(),
    Runtime.loftTriangles(rows, o.open),
    s,
  );
  const end = (sign) =>
    p.map((x, k) => x + (sign * span * 0.5 * unit[k]) / s[k]);
  const tail = end(-1),
    head = end(1);
  if (
    !(span > 0) ||
    [tail, head].some((q) => q.some((x, k) => x < 0 || x > D[k] - 1))
  )
    throw Error("Check axis length and volume bounds.");
  annSuggestion = {
    tail,
    head,
    ref,
    distance,
    record: obj.records[instance],
    uid: o.uid,
    rev: modelRevision,
  };
  annNormalTools();
  modPaint();
});
annRun("annUseNormal", () => {
  annNormalTools();
  if (!annSuggestion) return;
  const { record, tail, head, uid, distance } = annSuggestion;
  modRemember();
  Object.assign(record, {
    tail,
    head,
    axisSource: "loft normal",
    parent: uid,
    distanceNm: distance,
  });
  annSuggestion = null;
  modUpdate();
});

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
  if(!rows.length){
   const emp=document.createElement('div');emp.className='recEmpty';emp.textContent='No saved sessions in this directory.'
   list.append(emp);return
  }
  const mains=[], backupsByStem=new Map()
  const stemOf=n=>n.replace(/\.tsp$/i,'').replace(/-\d{8}-\d{6}$/,'').replace(/\.recovery$/i,'')
  for(const row of rows){
   const isRec=!!row.archived||row.name.includes('.recovery.')||/-\d{8}-\d{6}\.tsp$/i.test(row.name)
   if(isRec){
    const st=stemOf(row.name)
    if(!backupsByStem.has(st))backupsByStem.set(st,[])
    backupsByStem.get(st).push(row)
   }else mains.push(row)
  }
  const openRow=row=>openSessionWithDirtyCheck(()=>readProject(()=>row.time?projectRequest('open',row.archived?'archive:'+row.name:row.name):recoveryDB(row.name)))
  const fmtTime=t=>t?new Date(t).toLocaleString('en-GB',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):''
  const activeStem=(appState.project.name||'').trim().toLowerCase()
  const usedStems=new Set()
  for(const row of mains){
   const st=stemOf(row.name);usedStems.add(st)
   const card=document.createElement('div');card.className='recCard'
   const btn=document.createElement('button');btn.type='button';btn.className='recMain'
   const title=document.createElement('span');title.className='recName';title.textContent=row.name
   btn.append(title)
   if(activeStem&&st.toLowerCase()===activeStem){
    const b=document.createElement('span');b.className='recCurrent';b.textContent=appState.project.dirty?'Modified':'Current'
    btn.append(b)
   }
   if(row.time){const tm=document.createElement('time');tm.textContent=fmtTime(row.time);btn.append(tm)}
   btn.onclick=()=>openRow(row)
   card.append(btn)
   const recs=backupsByStem.get(st)||[]
   if(recs.length){
    const det=document.createElement('details');det.className='recBackups'
    const sum=document.createElement('summary');sum.textContent='Recovery points ('+recs.length+')'
    det.append(sum)
    for(const r of recs){
     const rb=document.createElement('button');rb.type='button';rb.className='recovery'
     rb.textContent=r.name
     if(r.time){const tm=document.createElement('time');tm.textContent=fmtTime(r.time);rb.append(tm)}
     rb.onclick=()=>openRow(r)
     det.append(rb)
    }
    card.append(det)
   }
   list.append(card)
  }
  const orphanRecs=[]
  for(const [st,recs] of backupsByStem.entries())if(!usedStems.has(st))orphanRecs.push(...recs)
  if(orphanRecs.length){
   const det=document.createElement('details');det.className='recBackups recOrphan'
   const sum=document.createElement('summary');sum.textContent='Auto-recovery backups ('+orphanRecs.length+')'
   det.append(sum)
   for(const r of orphanRecs){
    const rb=document.createElement('button');rb.type='button';rb.className='recovery'
    rb.textContent=r.name
    if(r.time){const tm=document.createElement('time');tm.textContent=fmtTime(r.time);rb.append(tm)}
    rb.onclick=()=>openRow(r)
    det.append(rb)
   }
   list.append(det)
  }
 }catch(e){list.textContent=e.message}
}
function projectMenu(on){
 if(!on&&appState.project.pending&&!projectPanel.hidden&&!projectBusy)return
 if(!on)$('#doneProject').hidden=true
 if(on)document.body.append(projectPanel)
 if(!on&&projectPanel.contains(document.activeElement))$('#projectsBtn').focus()
 projectPanel.hidden=!on;$('#projectsBtn').classList.toggle('on',on)
 if(on){
  syncSessionPill()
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


// =========================================================================
// v0.9.5 Filament Round-Trip Continuity & Polarity Cleaning Engine
// =========================================================================
(() => {
  const statusEl = $("#filCleanStatus");
  if (!statusEl) return;

  function _unit(v) {
    const L = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / L, v[1] / L, v[2] / L];
  }
  function _dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function _distNm(a, b, sp) {
    return Math.hypot((a[0] - b[0]) * sp[0], (a[1] - b[1]) * sp[1], (a[2] - b[2]) * sp[2]);
  }
  function _particleAxis(r, sp) {
    if (r.tail && r.head) return _unit([(r.head[0] - r.tail[0]) * sp[0], (r.head[1] - r.tail[1]) * sp[1], (r.head[2] - r.tail[2]) * sp[2]]);
    if (r.tangent) return _unit(r.tangent);
    return null;
  }

  function _groupIntoTubes(o, maxSpacingNm, sp) {
    const n = o.items.length;
    const pts = o.items.map((it) => it[0]);
    const recs = Runtime.identify(o).records;
    const hasIds = recs.some((r) => r.tubeId != null);
    if (hasIds) {
      const tubes = new Map();
      for (let i = 0; i < n; i++) {
        const tid = recs[i].tubeId ?? ("unassigned_" + i);
        if (!tubes.has(tid)) tubes.set(tid, []);
        tubes.get(tid).push(i);
      }
      return Array.from(tubes.values());
    }
    const visited = new Uint8Array(n);
    const groups = [];
    for (let i = 0; i < n; i++) {
      if (visited[i]) continue;
      const comp = [], queue = [i];
      visited[i] = 1;
      while (queue.length) {
        const u = queue.shift();
        comp.push(u);
        for (let v = 0; v < n; v++) {
          if (!visited[v] && _distNm(pts[u], pts[v], sp) <= maxSpacingNm) {
            visited[v] = 1;
            queue.push(v);
          }
        }
      }
      groups.push(comp);
    }
    return groups;
  }

  function _orderChain(indices, pts, recs, sp) {
    if (indices.length <= 2) return indices.slice();
    if (indices.every((i) => recs[i].trackLength != null)) {
      return indices.slice().sort((a, b) => recs[a].trackLength - recs[b].trackLength);
    }
    const cx = indices.reduce((s, i) => s + pts[i][0], 0) / indices.length;
    const cy = indices.reduce((s, i) => s + pts[i][1], 0) / indices.length;
    const cz = indices.reduce((s, i) => s + pts[i][2], 0) / indices.length;
    let start = indices[0], bestD = -1;
    for (const i of indices) {
      const d = _distNm(pts[i], [cx, cy, cz], sp);
      if (d > bestD) { bestD = d; start = i; }
    }
    const rem = new Set(indices);
    const ordered = [start];
    rem.delete(start);
    while (rem.size) {
      const cur = ordered[ordered.length - 1];
      let nxt = -1, minD = Infinity;
      for (const j of rem) {
        const d = _distNm(pts[cur], pts[j], sp);
        if (d < minD) { minD = d; nxt = j; }
      }
      ordered.push(nxt);
      rem.delete(nxt);
    }
    return ordered;
  }

  function analyzeFilamentPoses(silent = false) {
    if (!obj || obj.type !== 0 || !obj.items.length) {
      if (!silent) statusEl.textContent = "Select a Particle object (sampled or imported from RELION-5).";
      return null;
    }
    const maxSpacing = Math.max(0.5, $("#filCleanSpacing").valueAsNumber || 12);
    const maxAngle = Math.max(5, Math.min(89, $("#filCleanAngle").valueAsNumber || 35));
    const minLen = Math.max(1, Math.round($("#filCleanMinLen").valueAsNumber || 3));
    const cosTol = Math.cos((maxAngle * Math.PI) / 180);
    const sp = annSpacing();
    const pts = obj.items.map((it) => it[0]);
    const recs = Runtime.identify(obj).records;
    const rawTubes = _groupIntoTubes(obj, maxSpacing, sp);

    const counts = { tubes: 0, valid: 0, flipped: 0, misaligned: 0, isolated: 0 };
    for (const r of recs) r.cleanStatus = "isolated";

    for (const comp of rawTubes) {
      if (comp.length < minLen) {
        for (const idx of comp) { recs[idx].cleanStatus = "isolated"; counts.isolated++; }
        continue;
      }
      counts.tubes++;
      const chain = _orderChain(comp, pts, recs, sp);
      const tangents = chain.map((idx, pos) => {
        const prev = chain[Math.max(0, pos - 1)];
        const next = chain[Math.min(chain.length - 1, pos + 1)];
        return _unit([(pts[next][0] - pts[prev][0]) * sp[0], (pts[next][1] - pts[prev][1]) * sp[1], (pts[next][2] - pts[prev][2]) * sp[2]]);
      });
      let posVotes = 0, negVotes = 0;
      chain.forEach((idx, pos) => {
        const ax = _particleAxis(recs[idx], sp);
        if (!ax) return;
        const dp = _dot(ax, tangents[pos]);
        if (dp >= cosTol) posVotes++;
        else if (dp <= -cosTol) negVotes++;
      });
      const sign = negVotes > posVotes ? -1 : 1;

      chain.forEach((idx, pos) => {
        const r = recs[idx];
        let nearDist = Infinity;
        if (pos > 0) nearDist = Math.min(nearDist, _distNm(pts[idx], pts[chain[pos - 1]], sp));
        if (pos < chain.length - 1) nearDist = Math.min(nearDist, _distNm(pts[idx], pts[chain[pos + 1]], sp));
        if (nearDist > maxSpacing) {
          r.cleanStatus = "isolated";
          counts.isolated++;
          return;
        }
        const ax = _particleAxis(r, sp);
        const expected = tangents[pos].map((v) => v * sign);
        if (!ax) {
          r.cleanStatus = "valid";
          counts.valid++;
          return;
        }
        const dp = _dot(ax, expected);
        if (dp >= cosTol) {
          r.cleanStatus = "valid";
          counts.valid++;
        } else if (dp <= -cosTol) {
          r.cleanStatus = "flipped";
          counts.flipped++;
        } else {
          r.cleanStatus = "misaligned";
          counts.misaligned++;
        }
      });
    }

    statusEl.innerHTML =
      `${counts.tubes} tube(s) · <span class="fcOk">${counts.valid} valid</span> · ` +
      `<span class="fcFlip">${counts.flipped} flipped</span> · ` +
      `<span class="fcBad">${counts.misaligned} misaligned · ${counts.isolated} isolated</span>`;
    modUpdate();
    return counts;
  }

  $("#filCleanAnalyze").onclick = () => analyzeFilamentPoses(false);

  $("#filCleanFixFlip").onclick = () => {
    if (!obj || obj.type !== 0 || obj.locked) return;
    const recs = Runtime.identify(obj).records;
    if (!recs.some((r) => r.cleanStatus)) analyzeFilamentPoses(true);
    const flipped = recs.filter((r) => r.cleanStatus === "flipped");
    if (!flipped.length) {
      statusEl.textContent = "No flipped-polarity particles detected.";
      return;
    }
    modRemember();
    for (const r of flipped) {
      if (r.tail && r.head) [r.tail, r.head] = [r.head, r.tail];
      if (r.tangent) r.tangent = r.tangent.map((v) => -v);
      if (r.rel) delete r.rel;
      r.cleanStatus = "valid";
    }
    analyzeFilamentPoses(false);
    modelStatus.textContent = "Auto-fixed polarity on " + flipped.length + " flipped particle(s).";
  };

  $("#filCleanReject").onclick = () => {
    if (!obj || obj.type !== 0 || obj.locked) return;
    const recs = Runtime.identify(obj).records;
    if (!recs.some((r) => r.cleanStatus)) analyzeFilamentPoses(true);
    modRemember();
    let acc = 0, rej = 0;
    for (const r of recs) {
      if (r.cleanStatus === "valid") { r.qc = "Accepted"; acc++; }
      else if (r.cleanStatus === "misaligned" || r.cleanStatus === "isolated") { r.qc = "Rejected"; rej++; }
      else if (r.cleanStatus === "flipped") { r.qc = "Uncertain"; }
    }
    modUpdate();
    modelStatus.textContent = `QC updated: ${acc} Accepted, ${rej} Rejected. Select "Accepted" in RELION filter to export clean STAR.`;
  };

  $("#filCleanDelete").onclick = () => {
    if (!obj || obj.type !== 0 || obj.locked) return;
    const recs = Runtime.identify(obj).records;
    if (!recs.some((r) => r.cleanStatus)) analyzeFilamentPoses(true);
    const bad = [];
    recs.forEach((r, i) => {
      if (r.cleanStatus === "misaligned" || r.cleanStatus === "isolated") bad.push({ o: obj, i });
    });
    if (!bad.length) {
      statusEl.textContent = "No misaligned or isolated particles to delete.";
      return;
    }
    modRemember();
    removeEntries(bad);
    analyzeFilamentPoses(false);
    modelStatus.textContent = `Removed ${bad.length} bad particle(s) (Ctrl+Z to undo).`;
  };
})();
