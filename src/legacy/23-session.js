// Optional TSP2 fields. Only known, passive form controls can be restored.
const projectFields='skipRated requireRatings autoNext coverMode gridSort paintMode qualityMode qualityAhead qualityLimit autoOriginal originalBudget sumSource sumQC sumTitle sumDate sumNotes sumMeta sumUnits sumLength sumPos sumStyle sumLabel sumLayout sumOrder rvScale rvLength setupBase setupFrom nameMode nameFind nameText barOn barUnit barSize rayOpacity rayPolarity previewBand invert3D'.split(' ')
function projectUI(){
 const panel=$('#galleryView')
 const fast=$('#fastNav[open]')?.session?.()
 const page=fast?'stream':!gallery.open?'navigate':!$('#startPage').hidden?'start':!$('#summaryWorkspace').hidden?'summary':browsing>=0?'view':'gallery'
 return {page,fast,rapid:rapidMode.classList.contains("on"),painting,summaryPage:sumPageIndex,scroll:gridXY.scrollTop,startScroll:$('#startTable').scrollTop,hideLeft:document.body.classList.contains('hideLeft'),hideRight:document.body.classList.contains('hideRight'),labels:!panel.classList.contains('hideReviewLabels'),mode:viewMode,focus:panel.classList.contains('viewFocus'),dock:!panel.classList.contains('hideDock'),
  tools:!panel.classList.contains('hideTools'),guides:!guidesHidden(),rotate:rvRotateOn,
  selected:tomos.map(t=>startSelection.has(t)),drafts:tomos.map(t=>changes.get(t)||null),
  importTarget,mdocPath,mdocs,fields:Object.fromEntries(projectFields.map(id=>{
   const el=$('#'+id);return [id,el.type==='checkbox'?el.checked:el.value]
  })),sections:[...document.querySelectorAll('#startTools details,#summaryTools details,#reviewDock details,#reviewPanel details')].map(d=>d.open)}
}
function restoreProjectUI(ui,entries){
 changes.clear();startSelection.clear();binEdited=false
 mdocs=Array.isArray(ui?.mdocs)?ui.mdocs:[]
 mdocPath=$('#mdocPath').value=ui?.mdocPath||''
 importTarget=ui?.importTarget||null;updateStartTarget()
 entries.forEach((t,i)=>{
  if(ui?.selected?.[i]||!ui&&t.selected)startSelection.add(t)
  const draft=ui?.drafts?.[i]
  if(!draft)return
  if(draft.restore){if(t.previous)changes.set(t,{restore:true});return}
  if(draft.name&&!validTomoName(draft.name))return
  if(draft.spacing&&(!Array.isArray(draft.spacing)||draft.spacing.length!==3||!draft.spacing.every(Science.validSpacing)))return
  if(draft.input!=null&&(!Number.isSafeInteger(draft.input)||draft.input<1))return
  if(draft.target&&(!draft.input||!Number.isSafeInteger(draft.target)||draft.target<=draft.input||draft.target%draft.input))return
  changes.set(t,draft)
 })
 rapidMode.classList.toggle("on",!!ui?.rapid)
 if(!ui)return
 for(const key of ['hideLeft','hideRight'])if(typeof ui[key]==='boolean')document.body.classList.toggle(key,ui[key])
 for(const id of projectFields){
  if(id==='autoOriginal' && local?.streaming){$('#autoOriginal').checked=false;continue}
  const el=$('#'+id),value=ui.fields?.[id]
  if(typeof value==='boolean'&&el.type==='checkbox')el.checked=value
  else if(typeof value==='string'&&(!el.options||[...el.options].some(o=>o.value===value)))el.value=value
 }
 trimPlanes()
 $('#sumLength').disabled=['auto','off'].includes($('#sumUnits').value)
 document.querySelectorAll('#startTools details,#summaryTools details,#reviewDock details,#reviewPanel details').forEach((d,i)=>{
  const extras=ui.fields?.coverMode?[]:[$('#rapidPrefs'),$('#toneTools')]
  if(extras.includes(d))return
  const slot=i-(ui.fields?.originalBudget===undefined?1:0)-extras.filter(el=>el.compareDocumentPosition(d)&Node.DOCUMENT_POSITION_FOLLOWING).length
  if(typeof ui.sections?.[slot]==='boolean')d.open=ui.sections[slot]
 })
 $('#galleryView').classList.toggle('viewFocus',!!ui.focus)
 $('#viewFocus').textContent=ui.focus?'Panels':'Focus'
 $('#galleryView').classList.toggle('hideTools',ui.tools===false)
 $('#galleryView').classList.toggle('hideReviewLabels',ui.labels===false)
 setReviewDock(ui.dock!==false)
 if(guidesHidden()!==(ui.guides===false))$('#toggleGuides').click()
}

function placeReviewPoint(point){
 const r=reviewNow(),s=tomos[browsing].stack
 if(!point.every((v,i)=>v>=-.5&&v<s.shape[i]-.5))return
 point=point.map((v,i)=>clamp(v,0,s.shape[i]-1))
 r.cursorXYZ=point
 if(viewMode===4&&r.pin){
  Object.assign(r.pose,{pivot:point.slice(),pan:[0,0],offset:0})
 }
 if(viewMode<3)s.position=point.map(Math.round)
 queueView()
}
$('#rvPin').onclick=()=>{
 const r=reviewNow()
 r.pin=!r.pin
 if(r.pin&&rvFrame)placeReviewPoint(r.cursorXYZ||rvFrame.center.map((n,i)=>clamp(n,0,tomos[browsing].stack.shape[i]-1)))
 queueView()
}
let reviewPress=null
viewXY.addEventListener('pointerdown',e=>{
 reviewPress=e.button===0&&!e.ctrlKey&&!e.metaKey&&!pointFit&&!e.shiftKey?[e.clientX,e.clientY]:null
},true)
viewXY.addEventListener('pointerup',e=>{
 const start=reviewPress;reviewPress=null
 if(!start||Math.hypot(e.clientX-start[0],e.clientY-start[1])>3||browsing<0||viewMode===3)return
 const rect=viewXY.getBoundingClientRect(),x=(e.clientX-rect.left)/rect.width,y=(e.clientY-rect.top)/rect.height
 if(viewMode===4&&rvFrame)return placeReviewPoint(rvFrame.point(x*rvFrame.W-.5,y*rvFrame.H-.5))
 if(viewMode>=3)return
 const [i,j]=viewPlanes[viewMode],s=tomos[browsing].stack,p=s.position.slice()
 p[i]=Math.floor(((x-.5)/reviewZoom()+.5)*s.shape[i])
 p[j]=s.shape[j]-1-Math.floor(((y-.5)/reviewZoom()+.5)*s.shape[j])
 placeReviewPoint(p)
})
function reviewMarker(){
 const marker=$('#rvCursor'),stack=tomos[browsing].stack,p=viewMode===4?(reviewNow().cursorXYZ||rvFrame?.center):stack.position
 marker.hidden=true
 if(!p||viewMode===3)return
 let x,y
 if(viewMode===4){
  const {center,u,v,fx,fy,cx,cy,W,H}=rvFrame
  const delta=qminus(p,center)
  x=(cx+.5+qdot(delta,u)/fx)/W
  y=(cy+.5-qdot(delta,v)/fy)/H
 }else{
  const [i,j]=viewPlanes[viewMode],s=tomos[browsing].stack
  x=.5+((p[i]+.5)/s.shape[i]-.5)*reviewZoom()
  y=.5-((p[j]+.5)/s.shape[j]-.5)*reviewZoom()
 }
 if(x<0||x>1||y<0||y>1)return
 const box=$('#reviewStage').getBoundingClientRect(),area=viewXY.getBoundingClientRect()
 Object.assign(marker.style,{left:area.left-box.left+'px',top:area.top-box.top+'px',width:area.width+'px',height:area.height+'px'})
 marker.style.setProperty('--x',Math.floor(x*area.width)+'px')
 marker.style.setProperty('--y',Math.floor(y*area.height)+'px')
 marker.hidden=false
}

async function projectVolumeRef(t){
 if(!local)return null
 if(t.index!=null)return postLocal('/project/ref',String(t.index))
 if(t.saved?.key===directoryKey)return postLocal('/project/ref','saved:'+t.saved.saved)
 return null
}
async function previousVolumes(t){
 const list=[]
 for(let v=t.previous;v&&list.length<32;v=v.previous){
  if(v.pendingSource){list.push(...v.pendingSource);break}
  const ref=await projectVolumeRef(v)
  if(!ref)break
  list.push({ref,hash:await fingerprint(v),name:v.name,originalName:v.originalName,factor:v.factor,
    leveling:v.leveling,relGrid:v.relGrid,annotationObjects:v.state?.model?.objects||v.annotationObjects,annotationLabels:v.state?.layers||v.annotationLabels,calibration:v.calibration,library:v.library,tags:v.tags,binRecipe:v.binRecipe,review:v.review})
 }
 return list
}
function previousStub(list){
 return Array.isArray(list)&&list.length&&typeof list[0]?.name==='string'?{name:list[0].name,pendingSource:list}:null
}
async function restorePrevious(t){
 if(!t.previous?.pendingSource)return t.previous
 const [item,...rest]=t.previous.pendingSource
 const source=JSON.parse(await postLocal('/project/resolve',item.ref))
 if(!source||await fingerprint(source)!==item.hash)throw Error('Previous volume missing or changed · '+item.name)
 const prior={...source,name:item.name,originalName:item.originalName,factor:item.factor,calibration:item.calibration,
   leveling:item.leveling,relGrid:item.relGrid,annotationObjects:item.annotationObjects,annotationLabels:item.annotationLabels,tags:item.tags,library:item.library,binRecipe:item.binRecipe,review:item.review,previous:previousStub(rest)}
 await registerSources([prior],{},true)
 return prior
}
