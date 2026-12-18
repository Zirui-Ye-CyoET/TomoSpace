
const local=window.localOutput
const defaultRoot=local?.path
let directoryKey=''
window.addEventListener('keydown',e=>{
 if(document.getElementById('gallery').open){e.stopImmediatePropagation();galleryKeys(e)}
},true)
let capturing=false,chosen=null,offline=false,writing=false
function setDestination(){
 document.querySelector('#modelRecover').hidden=!!(chosen||local&&!offline)
 const label=document.querySelector('#destination')
 document.querySelector('#browse').classList.toggle('on',!!(chosen||directoryKey))
 document.querySelector('#browse').textContent=chosen||directoryKey?'✓ Browse…':'Browse…'
 label.textContent=chosen?chosen.name:local&&!offline?local.path:offline?'Service offline · Choose a folder':'Browser downloads'
 document.querySelector('#defaultPath').hidden=!chosen&&!offline&&!directoryKey
 document.querySelector('#defaultPath').textContent=local?'Use default path':'Use downloads'
}
const serverActive=()=>local&&!chosen&&!offline
function downloadBlob(name,blob){
 const a=document.createElement('a')
 a.download=name;a.href=URL.createObjectURL(blob);a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
async function postLocal(path,body){
 if(local?.remote&&path.startsWith('/pick/'))return remotePick(path.slice(6))
 let res
 try{res=await fetch(path,{method:'POST',headers:{'X-TomoSpace':local.key,'X-Directory':directoryKey},body})}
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
 if(local&&!offline&&!event?.shiftKey){
  try{
   const path=await postLocal('/pick/output','')
   if(!path)return
   $('#startPath').value=path;await applyDirectory()
   report.textContent='Ready · '+local.path
   return
  }catch(err){report.textContent=err.message}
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
function moveBox(v,target,dx,dy){
 const [lo,hi]=drag.b
 function shift(d,n){
  const [a,b]=viewBox(),delta=clamp(Math.round(n),a[d]-lo[d],b[d]-hi[d])
  R[0][d]=lo[d]+delta;R[1][d]=hi[d]+delta
  P[d]=clamp(drag.point[d]+delta,R[0][d],R[1][d]-1)
 }
 if(v.a){shift(v.a[0],dx/target.scale);shift(v.a[1],-dy/target.scale)}
 else if(drag.vertical){if(Math.abs(target.basis[2][1])>1e-8)shift(2,dy/target.basis[2][1])}
 else{
  const [[a,b],[c,d]]=target.basis,det=a*d-b*c
  if(Math.abs(det)<1e-8)return
  shift(0,(d*dx-c*dy)/det);shift(1,(a*dy-b*dx)/det)
 }
}
function measurePoint(e,v,limit){
 const {x,y,s,l,u}=v.transform,[i,j]=v.a
 const a=(e.offsetX-x(0))/s,b=(y(0)-e.offsetY)/s
 if(!limit&&(a<l[i]||a>u[i]||b<l[j]||b>u[j]))return null
 return [clamp(a,l[i],u[i]),clamp(b,l[j],u[j])]
}
function samePlane(v){
 return ruler&&!ruler.space&&ruler.v===v&&ruler.depth===P[v.a[2]]
}
let measures=[],measureUndo=[],listSignature=''
const measurePlane=m=>m.sliceFrame?"Slicer":m.space?"3D":m.v.a.slice(0,2).map(n=>axes[n]).join('')
const geometry=m=>({start:m.start.slice(),end:m.end.slice()})
function measureText(m){
 if(m.space){
  const delta=m.start.map((x,i)=>m.end[i]-x),s=metric()
  if(delta.some((d,i)=>d&&!(Number.isFinite(s[i])&&s[i]>0)))return Math.hypot(...delta).toFixed(2)+' vox'
  return (Math.hypot(...delta.map((d,i)=>d?d*s[i]:0))/10).toFixed(2)+' nm'
 }
 const [i,j]=m.v.a,dx=Math.abs(m.end[0]-m.start[0]),dy=Math.abs(m.end[1]-m.start[1]),spacing=metric()
 function length(w,h){
  if((w&&!(Number.isFinite(spacing[i])&&spacing[i]>0))||(h&&!(Number.isFinite(spacing[j])&&spacing[j]>0)))return Math.hypot(w,h).toFixed(2)+' vox'
  return (Math.hypot(w?w*spacing[i]:0,h?h*spacing[j]:0)/10).toFixed(2)+' nm'
 }
 const diagonal=length(dx,dy)
 return m.box?axes[i]+' '+length(dx,0)+'  '+axes[j]+' '+length(0,dy)+'  ↗ '+diagonal:diagonal
}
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
