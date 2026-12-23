
const appState=new Runtime.Workspace(window,navigator.deviceMemory)
const bindings={
get $(){return $},
get D(){return D},
get P(){return P},set P(value){P=value},
get R(){return R},set R(value){R=value},
get activeLayer(){return activeLayer},
get analysisBounds(){return analysisBounds},
get anchor(){return anchor},set anchor(value){anchor=value},
get appState(){return appState},
get appendInstance(){return appendInstance},
get axes(){return axes},
get ball(){return ball},
get band(){return band},
get bandDomain(){return bandDomain},set bandDomain(value){bandDomain=value},
get bandGrip(){return bandGrip},
get bandHist(){return bandHist},
get binEdited(){return binEdited},
get binInfo(){return binInfo},
get browsing(){return browsing},
get buildProjection(){return buildProjection},
get buildStack(){return buildStack},
get changedModel(){return changedModel},
get chosenViews(){return chosenViews},
get clamp(){return clamp},
get clipCrop(){return clipCrop},
get copy(){return copy},
get copyDisplay(){return copyDisplay},
get crop(){return crop},set crop(value){crop=value},
get current(){return current},set current(value){current=value},
get currentImage(){return currentImage},
get currentScale(){return currentScale},
get inspectInput(){return inspectInput},
get compactCover(){return compactCover},
get currentTomo(){return currentTomo},
get cutDrag(){return cutDrag},set cutDrag(value){cutDrag=value},
get demoObject(){return demoObject},
get fitDensityProfile(){return fitDensityProfile},
get densityProfile(){return densityProfile},
get depthPoint(){return depthPoint},
get displaySelection(){return displaySelection},
get draftBounds(){return draftBounds},set draftBounds(value){draftBounds=value},
get drag(){return drag},set drag(value){drag=value},
get draw(){return draw},set draw(value){draw=value},
get drawReviewSlab(){return drawReviewSlab},
get drawStack(){return drawStack},
get drawStartRow(){return drawStartRow},
get drawingModel(){return drawingModel},
get editCut(){return editCut},
get editReview(){return editReview},set editReview(value){editReview=value},
get enabled(){return enabled},set enabled(value){enabled=value},
get exitPicking(){return exitPicking},
get exporting(){return exporting},
get face(){return face},
get folder(){return folder},set folder(value){folder=value},
get full(){return full},
get galleryTitle(){return galleryTitle},
get geometry(){return geometry},
get gridXY(){return gridXY},
get guideColors(){return guideColors},
get guideEdges(){return guideEdges},set guideEdges(value){guideEdges=value},
get handleOf(){return handleOf},
get highlightFor(){return highlightFor},
get historyGesture(){return historyGesture},
get historyROI(){return historyROI},set historyROI(value){historyROI=value},
get imageStack(){return imageStack},set imageStack(value){imageStack=value},
get imageView(){return imageView},
get inBounds(){return inBounds},
get inCrop(){return inCrop},
get instance(){return instance},
get items(){return items},
get lastPanel(){return lastPanel},set lastPanel(value){lastPanel=value},
get lengths(){return lengths},
get listItems(){return listItems},
get listSelectionActive(){return listSelectionActive},set listSelectionActive(value){listSelectionActive=value},
get listSignature(){return listSignature},set listSignature(value){listSignature=value},
get local(){return local},
get lockedReview(){return lockedReview},
get logbook(){return logbook},
get managerUndo(){return managerUndo},
get marginPercent(){return marginPercent},
get maskAt(){return maskAt},
get mdocStem(){return mdocStem},
get mdocs(){return mdocs},
get measureText(){return measureText},
get measureUndo(){return measureUndo},
get measures(){return measures},
get measuring(){return measuring},set measuring(value){measuring=value},
get metric(){return metric},
get modAnchor(){return modAnchor},set modAnchor(value){modAnchor=value},
get modChoose(){return modChoose},
get modHistory(){return modHistory},
get modId(){return modId},
get drawAnnotation(){return drawAnnotation},
get modOn(){return modOn},
get modProject(){return modProject},
get modSelection(){return modSelection},set modSelection(value){modSelection=value},
get modSource(){return modSource},
get modVertex(){return modVertex},
get movePreview(){return movePreview},
get obj(){return obj},
get objects(){return objects},set objects(value){objects=value},
get oblique(){return oblique},
get overlapsSlab(){return overlapsSlab},
get paintChange(){return paintChange},
get paintRevision(){return paintRevision},set paintRevision(value){paintRevision=value},
get paintUndo(){return paintUndo},
get painting(){return painting},set painting(value){painting=value},
get pending(){return pending},set pending(value){pending=value},
get picked(){return picked},set picked(value){picked=value},
get planeHit(){return planeHit},
get planeName(){return planeName},
get pngBlob(){return pngBlob},
get polygonDraft(){return polygonDraft},
get pretty(){return pretty},
get profile(){return profile},
get promote(){return promote},
get provenance(){return provenance},
get qdot(){return qdot},
get rawSection(){return rawSection},
get readMRC(){return readMRC},
get refreshHistory(){return refreshHistory},
get refreshStart(){return refreshStart},
get removed(){return removed},
get render(){return render},
get resetZoom(){return resetZoom},
get revealInstance(){return revealInstance},
get reviewNow(){return reviewNow},
get reviewProfile(){return reviewProfile},
get reviewZoom(){return reviewZoom},
get rewinding(){return rewinding},set rewinding(value){rewinding=value},
get ringPath(){return ringPath},
get roiFolder(){return roiFolder},set roiFolder(value){roiFolder=value},
get roiName(){return roiName},
get ruler(){return ruler},set ruler(value){ruler=value},
get rvFrame(){return rvFrame},
get rvRound(){return rvRound},
get samePlane(){return samePlane},
get segActive(){return segActive},set segActive(value){segActive=value},
get segAnchor(){return segAnchor},
get segBusy(){return segBusy},set segBusy(value){segBusy=value},
get segMsg(){return segMsg},
get segPeek(){return segPeek},
get segPreview(){return segPreview},set segPreview(value){segPreview=value},
get selectSlab(){return selectSlab},
get selectionHistogram(){return selectionHistogram},
get sequence(){return sequence},set sequence(value){sequence=value},
get showTool(){return showTool},
get slabCamera(){return slabCamera},
get slabIndex(){return slabIndex},
get sliceCorners(){return sliceCorners},
get sliceExtents(){return sliceExtents},
get sliceStats(){return sliceStats},
get slicerMode(){return slicerMode},
get source(){return source},
get startDraft(){return startDraft},
get startSpacing(){return startSpacing},
get switching(){return switching},
get syncGallerySelection(){return syncGallerySelection},
get syncReviewLock(){return syncReviewLock},
get toParent(){return toParent},
get toggle(){return toggle},
get tomos(){return tomos},
get touchProject(){return touchProject},
get useImage(){return useImage},
get usingMask(){return usingMask},
get validBounds(){return validBounds},
get viewBox(){return viewBox},
get viewMode(){return viewMode},
get viewPlanes(){return viewPlanes},
get viewXY(){return viewXY},
get views(){return views},
get visible(){return visible},
get visibleGeometry(){return visibleGeometry},
get volume(){return volume},
get volumeOptions(){return volumeOptions},
get voxel(){return voxel},
get warmAbort(){return warmAbort},set warmAbort(value){warmAbort=value},
get warming(){return warming},set warming(value){warming=value},
get zRange(){return zRange}
}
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
 $('#startBrowse').disabled=ready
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
