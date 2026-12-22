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
