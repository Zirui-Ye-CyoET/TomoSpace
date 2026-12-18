function modelStem(){return source().replace(/\.[^.]+$/,'').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,110)||'Volume'}
function particleCoordinates(){
 const offset=volume?.offsetXYZ??[0,0,0]
 const regions=items.map((roi,index)=>{
  const [start,endExclusive]=roi.bounds
  return {name:roiName(index),label:roi.label||'',folder:roi.folder,start,endExclusive,
   parentStartXYZ:toParent(start),parentEndExclusiveXYZ:toParent(endExclusive),shapeXYZ:lengths(roi.bounds),particles:[]}
 })
 let row=0
 objects.forEach((o,objectIndex)=>{
  if(o.type)return
  o.items.forEach(([xyz],instanceIndex)=>{
   row++
   const parentXYZ=xyz.map((n,i)=>n+offset[i])
   items.forEach(({bounds},j)=>{
    if(!inBounds(xyz,bounds))return
    const roi=regions[j]
    roi.particles.push({particleRow:row,objectIndex,instanceIndex,object:o.name,instance:modId(o,instanceIndex),
     parentXYZ,volumeXYZ:xyz,localXYZ:xyz.map((n,i)=>n-roi.start[i])})
   })
  })
 })
 return {source:source(),units:'zero-based XYZ voxel centers; start inclusive, end exclusive',
  formula:'parentXYZ = localXYZ + parentStartXYZ',volumeOffsetXYZ:offset,voxelSizeAngstrom:metric(),
  activeROI:crop?regions[current]?.name:null,analysis:analysisBounds(),regions}
}
function nativeModel(includeCoordinates=true){
 return JSON.stringify({...(includeCoordinates&&items.length?{roiCoordinates:particleCoordinates()}:{}),format:'TomoSpace.Model',version:1,source:source(),dimensions:D,spacing:metric(),offset:volume?.offsetXYZ??null,
  coordinates:'XYZ voxel centers',active:objects.indexOf(obj),instance,objects})
}
function validateModel(data){
 if(data?.format!=='TomoSpace.Model'||data.version!==1||!Array.isArray(data.objects))throw Error('Invalid model format')
 if(JSON.stringify(data.dimensions)!==JSON.stringify(D))throw Error('Volume dimensions differ')
 for(const o of data.objects){
  if(!o||![0,1,2].includes(o.type)||!['name','base','color'].every(k=>typeof o[k]==='string')||
   (o.highlight!==undefined&&!/^#[\da-f]{6}$/i.test(o.highlight))||!/^#[\da-f]{6}$/i.test(o.color)||![o.size,o.width].every(n=>Number.isFinite(n)&&n>0)||
   !['shown','locked','expanded'].every(k=>typeof o[k]==='boolean')||!Number.isSafeInteger(o.next)||o.next<1||o.next>1e12||
   !Array.isArray(o.items)||!Array.isArray(o.names)||o.names.length!==o.items.length||o.names.some(n=>typeof n!=='string'))throw Error('Invalid object')
  for(const a of o.items)if(!Array.isArray(a)||!a.length||(!o.type&&a.length!==1)||a.some(p=>!Array.isArray(p)||p.length!==3||!p.every(Number.isFinite)))throw Error('Invalid geometry')
 }
 return data
}
// IMOD V1.2 big endian. X/Y pixel centers are half-integers in IMOD.
function encodeMod(){
 const enc=new TextEncoder(),parts=[]
 function block(n){
  const bytes=new Uint8Array(n),dv=new DataView(bytes.buffer)
  parts.push(bytes)
  return {str:(i,len,t)=>enc.encodeInto(t,bytes.subarray(i,i+len)),int:(i,v)=>dv.setInt32(i,v),flt:(i,v)=>dv.setFloat32(i,v),bytes}
 }
 const h=block(240),[sx,,sz]=metric()
 h.str(0,8,'IMODV1.2');h.str(8,127,source())
 D.forEach((n,i)=>h.int(136+i*4,n))
 h.int(148,objects.length);h.int(152,0x3e00);h.int(156,1);h.int(160,1);h.int(168,255)
 h.flt(184,1);h.flt(188,1);h.flt(192,sx>0&&sz>0?sz/sx:1)
 h.int(196,objects.length?0:-1);h.int(200,-1);h.int(204,-1);h.int(208,3);h.int(212,128)
 h.flt(216,sx>0?sx:1);h.int(220,sx>0?-10:0)
 for(const o of objects){
  const b=block(180)
  b.str(0,4,'OBJT');b.str(4,63,o.name);b.int(132,o.items.length)
  b.int(136,([536,24,0][o.type])|(o.shown?0:2))
  for(let j=0;j<3;j++)b.flt(148+4*j,parseInt(o.color.slice(1+2*j,3+2*j),16)/255)
  b.int(160,o.type?0:Math.round(o.size));b.bytes[164]=1;b.bytes[165]=3
  b.bytes[166]=b.bytes[167]=clamp(Math.round(o.width),1,255)
  o.items.forEach((pts,i)=>{
   const c=block(20+12*pts.length)
   c.str(0,4,'CONT');c.int(4,pts.length)
   if(pts.some(p=>p[2]!==pts[0][2]))c.int(8,16)
   pts.forEach((p,j)=>p.forEach((n,k)=>c.flt(20+j*12+k*4,n+(k===2?0:.5))))
   const label=enc.encode(o.names[i]),len=Math.ceil((label.length+1)/4)*4,l=block(16+len)
   l.str(0,4,'LABL');l.int(4,len+8);l.int(12,len);l.bytes.set(label,16)
  })
 }
 block(4).str(0,4,'IEOF')
 return new Blob(parts,{type:'application/octet-stream'})
}
function decodeMod(buffer){
 const d=new DataView(buffer),dec=new TextDecoder(),list=[],notes=new Set()
 let pos=0,o,remaining=0,last=[],ended=false
 function take(n){
  if(n<0||pos+n>d.byteLength)throw Error('Truncated IMOD file')
  pos+=n;return pos-n
 }
 const int=()=>d.getInt32(take(4)),flt=()=>d.getFloat32(take(4))
 const str=n=>dec.decode(new Uint8Array(buffer,take(n),n)).split('\0')[0]
 if(!/^IMODV1\.[12]$/.test(str(8)))throw Error('Unsupported IMOD version')
 take(128)
 const dimensions=[int(),int(),int()],count=int(),flags=int()
 if(!(flags&1024))notes.add('Legacy Z')
 take(84)
 while(pos<buffer.byteLength){
  const tag=str(4)
  if(tag==='IEOF'){ended=true;break}
  if(tag==='OBJT'){
   if(remaining)throw Error('Missing contours')
   const name=str(64);take(64);remaining=int()
   const f=int(),type=f&512?0:f&8?1:2
   take(8)
   const color='#'+[flt(),flt(),flt()].map(n=>clamp(Math.round(n*255),0,255).toString(16).padStart(2,'0')).join('')
   const radius=int();take(2);const width=d.getUint8(take(1));take(13)
   o=demoObject(name||'Object '+(list.length+1),type,color,clamp(radius||5,1,100))
   o.width=clamp(width||1,1,12);o.shown=!(f&2)
   list.push(o);last=[]
  }else if(tag==='CONT'){
   if(!o||remaining--<=0)throw Error('Unexpected contour')
   const n=int(),cf=int();take(8)
   if(n<0||12*n>buffer.byteLength-pos)throw Error('Invalid point count')
   if((cf&8)&&o.type===2)notes.add('Open contour in closed object')
   if(!n)notes.add('Empty contours')
   last=[]
   for(let i=0;i<n;i++){
    if(!i||!o.type)last.push(appendInstance(o,true))
    const p=[flt()-.5,flt()-.5,flt()-(flags&1024?0:.5)]
    o.items[last.at(-1)].push(p)
   }
  }else if(tag==='MESH'){
   const verts=int(),indices=int()
   if(verts<0||indices<0)throw Error('Invalid mesh')
   take(8+12*verts+4*indices);notes.add('Mesh skipped')
  }else{
   const len=int(),end=pos+len
   if(len<0||end>buffer.byteLength)throw Error('Invalid '+tag)
   if(tag==='LABL'&&last.length){
    const n=int(),text=str(int())
    if(text&&last.length===1)o.names[last[0]]=text
    for(let j=0;j<n;j++){
     const i=int(),label=str(int())
     if(!o.type&&label&&last[i]!=null)o.names[last[i]]=label
    }
    if(pos>end)throw Error('Invalid label')
   }
   if(tag==='SIZE')notes.add('Object radius only')
   pos=end
  }
 }
 if(!ended||remaining||count!==list.length)throw Error('Incomplete IMOD model')
 if(notes.has('Mesh skipped')&&!list.some(x=>x.items.length))throw Error('Mesh-only model')
 return {format:'TomoSpace.Model',version:1,dimensions,objects:list,notes:[...notes],active:0,instance:-1}
}


let saveTimer=0,autoQueue=Promise.resolve(),modelRevision=0,dirtyModel=false,autoName=''
const recoveryKey=()=>JSON.stringify([source(),D,volume?.offsetXYZ,volume?.file.size,volume?.file.lastModified,currentTomo?.label])
function recoveryStore(key,text){
 return new Promise((resolve,reject)=>{
  const open=indexedDB.open('TomoSpaceRecovery',1)
  open.onupgradeneeded=()=>open.result.createObjectStore('models')
  open.onerror=()=>reject(open.error)
  open.onsuccess=()=>{
   const db=open.result,tx=db.transaction('models',text===undefined?'readonly':'readwrite'),store=tx.objectStore('models')
   const req=text===undefined?store.get(key):store.put(text,key)
   tx.oncomplete=()=>{db.close();resolve(req.result)}
   tx.onabort=()=>{db.close();reject(tx.error)}
  }
 })
}
function changedModel(){
 if(modSource!==volume)return
 dirtyModel=true;modelRevision++
 modelAuto.textContent='Pending'
 if(!saveTimer)saveTimer=setTimeout(flushModel,600)
}
function flushModel(){
 clearTimeout(saveTimer);saveTimer=0
 if(!dirtyModel||modSource!==volume)return autoQueue
 const key=recoveryKey(),text=nativeModel(false),rev=modelRevision,dir=chosen,server=serverActive()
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
    await postLocal('/autosave/Model/'+encodeURIComponent(name),new Blob([text]));disk=true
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
function starSpacing(){
 const s=metric()
 if(!s.every(x=>Number.isFinite(x)&&x>0))throw Error('Set XYZ voxel size for RELION 5')
 return s
}
function starValue(t){
 if(!t||/[\r\n]/.test(t))throw Error('Invalid tomogram name')
 if(!/[\s#'"]|^[_;]/.test(t)&&!/^(data_|loop_|stop_)/i.test(t))return t
 const quote=t.includes("'")?'"':"'"
 if(t.includes(quote))throw Error('Invalid quotes in tomogram name')
 return quote+t+quote
}
function encodeStar(version){
 const centered=version===5,spacing=centered?starSpacing():null
 const tomo=starValue($('#starTomo').value.trim()||modelStem())
 const cols=[centered?'TomoName':'MicrographName',...['X','Y','Z'].map(axis=>centered?'CenteredCoordinate'+axis+'Angst':'Coordinate'+axis),'ClassNumber']
 const lines=[centered?'data_particles':'data_','','loop_',...cols.map((c,i)=>'_rln'+c+' #'+(i+1))]
 const reserved=new Set(objects.map(o=>o.starClass).filter(n=>Number.isSafeInteger(n)&&n>0)),used=new Set()
 let next=1
 for(const o of objects){
  if(o.type||!o.items.length)continue
  while(reserved.has(next)||used.has(next))next++
  const cls=reserved.has(o.starClass)&&!used.has(o.starClass)?o.starClass:next
  used.add(cls)
  for(const [p] of o.items){
   const xyz=p.map((x,i)=>centered?(x-Math.floor(D[i]/2))*spacing[i]:x)
   lines.push([tomo,...xyz.map(n=>Number(n.toFixed(8))),cls].join(' '))
  }
 }
 if(!used.size)throw Error('No particles')
 return new Blob([lines.join('\n')+'\n'],{type:'text/plain'})
}
function readStar(text){
 // STAR loops may span lines and include quoted paths, comments and optics blocks.
 const words=text.match(/#[^\n]*|'[^'\n]*'|"[^"\n]*"|[^\s]+/g)?.filter(t=>t[0]!=='#')||[]
 const unquote=t=>/^['"]/.test(t)?t.slice(1,-1):t
 for(let i=0;i<words.length;i++){
  if(words[i].toLowerCase()!=='loop_')continue
  const cols=[]
  while(words[i+1]?.startsWith('_'))cols.push(words[++i].toLowerCase())
  const index=name=>cols.indexOf('_rln'+name.toLowerCase())
  const centered=index('CenteredCoordinateXAngst')>=0
  const axes=['X','Y','Z'].map(k=>index(centered?'CenteredCoordinate'+k+'Angst':'Coordinate'+k))
  if(axes.some(k=>k<0))continue
  const name=index('TomoName')>=0?index('TomoName'):index('MicrographName')
  const groups=new Map(),cls=index('ClassNumber'),id=index('TomoParticleName')
  let j=i+1
  while(j<words.length&&!/^(?:data_|loop_|stop_|save_|_)/i.test(words[j])){
   if(j+cols.length>words.length)throw Error('Truncated STAR row')
   const row=words.slice(j,j+cols.length).map(unquote)
   j+=cols.length
   const tomo=row[name]??modelStem()
   const xyz=axes.map(k=>row[k].trim()?Number(row[k]):NaN)
   if(!xyz.every(Number.isFinite))throw Error('Invalid STAR coordinates')
   if(!groups.has(tomo))groups.set(tomo,[])
   groups.get(tomo).push({xyz,group:row[cls]||'1',id:row[id]})
  }
  if(groups.size)return {groups,centered}
 }
 throw Error('No RELION XYZ particle loop')
}
function starModel(star,tomo){
 const {groups,centered}=star,spacing=centered?starSpacing():null
 const classes=new Map(),palette=['#56eed0','#ffba67','#8bb4ff','#d9a6ff']
 let outside=0
 for(const {xyz,group,id} of groups.get(tomo)){
  if(!classes.has(group))classes.set(group,demoObject('Class '+group,0,palette[classes.size%palette.length],10))
  const o=classes.get(group),n=appendInstance(o,true)
  if(Number.isSafeInteger(+group)&&+group>0)o.starClass=+group
  const pt=xyz.map((x,k)=>centered?x/spacing[k]+Math.floor(D[k]/2):x)
  if(pt.some((x,k)=>x<-.5||x>D[k]-.5))outside++
  if(id)o.names[n]=id
  o.items[n].push(pt)
 }
 const notes=['RELION '+(centered?5:3),tomo]
 if(outside)notes.push(outside+' outside volume')
 return {format:'TomoSpace.Model',version:1,dimensions:D,objects:[...classes.values()],active:0,instance:-1,notes}
}
let pendingStar=null
function closeStar(){pendingStar=null;$('#starPick').hidden=true}
$('#starCancel').onclick=closeStar
$('#starLoad').onclick=()=>{
 const request=pendingStar
 closeStar()
 if(request&&request.volume===volume)openModel(request.file,request.star,$('#starNames').value)
}
async function saveModel(format){
 const name=modelStem()+({mod:'.mod',r3:'.relion3.star',r5:'.relion5.star',native:'.model.json'})[format],rev=modelRevision
 try{
  const blob=format==='mod'?encodeMod():format==='native'?new Blob([nativeModel()],{type:'application/json'}):encodeStar(format==='r5'?5:3)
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
   star=readStar(await file.text())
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
  const data=validateModel(star?starModel(star,tomo):file?(/\.mod$/i.test(file.name)?decodeMod(await file.arrayBuffer()):JSON.parse(await file.text())):
    JSON.parse(await recoveryStore(recoveryKey())||await recoveryStore(JSON.stringify([source(),D,volume?.offsetXYZ]))||'null'))
  if(volume!==sourceVolume||!modOn)return
  const apply=async()=>{
   await flushModel()
   if(dirtyModel||sourceVolume!==volume||!modOn)return
   modRemember();resetAutosave()
   if(star)$('#starTomo').value=tomo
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
$('#modelFile').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)openModel(f)}
$('#modelSave').onclick=()=>saveModel('native')
function exportMenu(open){
 $('#exportFormats').hidden=!open
 $('#modelExport').setAttribute('aria-expanded',String(open))
 if(open&&!$('#starTomo').value)$('#starTomo').value=modelStem()
}
$('#modelExport').onclick=()=>exportMenu($('#exportFormats').hidden)
for(const [id,format] of [['exportMod','mod'],['exportR3','r3'],['exportR5','r5']]){
 $('#'+id).onclick=()=>{exportMenu(false);saveModel(format)}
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
  o.items.splice(i,1);o.names.splice(i,1)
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
  target.items.push(a);target.names.push(name);names.add(name)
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
function modelMode(on){
 if(on===modOn||drag)return
 if(!on&&dirtyModel)flushModel()
 if(on&&(pending||draw||measuring)){
  $('#local').textContent='Finish ROI or measurement before opening Model'
  return
 }
 modOn=on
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
function modRemember(){
 changedModel()
 modHistory.push(copy({objects,index:objects.indexOf(obj),instance,modAnchor,modSelection}))
 if(modHistory.length>30)modHistory.shift()
}
function modUpdate(){
 modelUI();modPaint()
}
function modChoose(o,n=-1,locate=true,row=null,keep=false){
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
    const info=document.createElement('span');info.textContent=type?a.length+' pts':'Z '+Math.round(a[0][2]);b.append(info)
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
 $('#modelRecover').hidden=!!(chosen||serverActive())
 $('#modManager .modHead strong').textContent=crop?'Model · '+roiName(current):'Model Manager'
 for(const id of ['modelSave','modelExport'])$('#'+id).title=crop?'Full model with ROI coordinates':''
 $('#modInspector').hidden=!obj
 $('#modDel').disabled=!obj||obj.locked
 $('#modDel').title=obj?'Delete '+obj.name+' and all '+obj.items.length+' instances':'No object selected'
 $('#modBack').disabled=!modHistory.length
 $('#modSelect').disabled=!obj
 if(!obj){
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
 $('#modAdd').textContent=['＋ Pick','＋ Trace','＋ Outline'][obj.type]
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
function modelOverlay(v){
 if(!modOn||modSource!==volume)return
 const g=v.c.getContext('2d'),scale=v===oblique?v.screen.s:v.transform.s
 g.save();g.lineJoin='round'
 if(crop||zRange)clipCrop(g,v)
 for(const o of objects)if(o.shown)o.items.forEach((a,i)=>{
  if(!visibleGeometry(a))return
  const selected=modSelection.has(a),pts=a.map(p=>modProject(v,p)),highlight=highlightFor(o)
  const [x,y,z]=pts[0]
  g.strokeStyle=o.color;g.fillStyle=o.color;g.lineWidth=o.width
  g.beginPath()
  if(!o.type){
   if(Math.abs(z)>o.size)return
   const r=Math.max(4,Math.sqrt(o.size**2-z*z)*scale)
   g.arc(x,y,r,0,7);g.stroke()
   if(selected){
    g.beginPath();g.strokeStyle=highlight;g.lineWidth=1.5;g.arc(x,y,r+2.5+o.width/2,0,7);g.stroke()
    if(o!==obj||i!==instance)return
    g.font='bold 12px Consolas';g.fillStyle='#101b24';const w=Math.min(g.measureText(modId(o,i)).width+9,v.c.width)
    const left=clamp(x+r+6+w>v.c.width?x-r-w-6:x+r+6,0,v.c.width-w)
    g.fillRect(left,y-10,w,19);g.fillStyle=o.color;g.fillText(modId(o,i),left+4,y+4,w-8)
   }
  }else{
   const visible=(p,j)=>inCrop(a[j])&&Math.abs(p[2])<=.55
   pts.forEach((p,j)=>{
    if(visible(p,j)&&j&&visible(pts[j-1],j-1))g.lineTo(p[0],p[1])
    else g.moveTo(p[0],p[1])
   })
   if(o.type===2&&pts.every(visible)&&!(selected&&drawingModel))g.closePath()
   g.stroke()
   if(selected)g.fillStyle=highlight
   if(selected)pts.forEach((p,j)=>{
    if(!visible(p,j))return
    g.fillRect(p[0]-3,p[1]-3,6,6)
    if(a[j]===modVertex){
     g.strokeStyle=highlight;g.lineWidth=2;g.beginPath();g.arc(p[0],p[1],7,0,7);g.stroke()
    }
   })
  }
 })
 g.restore()
}
let modVertex=null
function modHit(v,x,y){
 let hit=null,best=Infinity
 if(crop||zRange){
  const g=v.c.getContext('2d')
  g.save();clipCrop(g,v)
  const inside=g.isPointInPath(x,y)
  g.restore()
  if(!inside)return null
 }
 for(const o of objects)if(o.shown)o.items.forEach((points,n)=>{
  for(const point of points){
   if(!inCrop(point))continue
   const [u,t,z]=modProject(v,point)
   if(Math.abs(z)>(o.type ? .55 : o.size))continue
   const r=o.type?0:Math.max(4,Math.sqrt(o.size**2-z*z)*currentScale(v))
   const dist=Math.hypot(u-x,t-y)
   if(dist<=Math.max(8,r+o.width/2+3)&&dist<best){
    best=dist;hit={o,n,point}
   }
  }
 })
 return hit
}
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
 const hit=e.button===0?modHit(v,x,y):null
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
  obj=o;instance=n;modVertex=point
  modReveal();return
 }
 if(obj.locked||!obj.shown)return
 const base=v===oblique?v.center:P
 const [cx,cy]=modProject(v,base),d=modDelta(v,x-cx,y-cy)
 const p=base.map((n,k)=>n+d[k])
 const [lo,hi]=viewBox()
 if(!inBounds(p,[lo,hi])||p.some((n,k)=>n>D[k]-1))return
 if(e.button===2){
  if(modSelection.size>1)return
  const points=obj.items[instance]
  const point=obj.type?modVertex:points?.[0]
  if(!point||!points?.includes(point)||!inCrop(point))return
  modRemember();point.splice(0,3,...p);modVertex=point
  modReveal();return
 }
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
$('#modSearch').oninput=()=>{objectSelected=false;instance=-1;modVertex=null;drawingModel=false;singleInstance();modUpdate()}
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
 obj.type=e.target.selectedIndex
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
$('#modSelect').onclick=()=>{adding=drawingModel=false;modUpdate()}
$('#modAdd').onclick=()=>{objectSelected=false;adding=true;modelUI()}
$('#modFinish').onclick=()=>{drawingModel=false;modUpdate()}
$('#modBack').onclick=()=>{
 const prior=modHistory.pop()
 if(!prior)return
 changedModel();objects=prior.objects;modSelection=prior.modSelection;modAnchor=prior.modAnchor;modChoose(objects[prior.index]??null,prior.instance,false,null,true)
}
$('#modFocus').onclick=()=>{
 const compact=document.body.classList.toggle('compact')
 $('#modFocus').textContent=compact?'Panels':'Focus';render()
}
for(const id of ['nav','measure','box'])$('#'+id).addEventListener('click',()=>{if(modOn)modelMode(false)},true)
window.addEventListener('keydown',e=>{
 if(!modOn||e.target.closest('dialog,textarea,select,input:not([type=range]),[contenteditable=true]'))return
 if(e.key==='Delete'){
  e.preventDefault();e.stopImmediatePropagation()
  if(!e.repeat){if(objectSelected)deleteObject();else deleteInstance()}
  return
 }
 if(e.target.matches('input:not([type=range])'))return
 if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&['d','r'].includes(e.key.toLowerCase()))modelMode(false)
 else if(e.key==='Escape'&&(adding||drawingModel)){e.stopImmediatePropagation();$('#modSelect').click()}
 else if(e.key==='Enter'&&drawingModel){e.stopImmediatePropagation();e.preventDefault();$('#modFinish').click()}
 else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.stopImmediatePropagation();$('#modBack').click()}
},true)


// Theme colors affect chrome only. Keep raw pixels, density colors and annotation keys fixed.
const themeMenu=$('#themeMenu')
function setTheme(id){
 themeMenu.value=id
 if(!themeMenu.value)themeMenu.value='classic'
 document.documentElement.dataset.theme=themeMenu.value
 try{localStorage.setItem('TomoSpace.theme',themeMenu.value)}catch{}
}
themeMenu.onchange=()=>{setTheme(themeMenu.value);themeMenu.blur()}
try{setTheme(localStorage.getItem('TomoSpace.theme')||'classic')}catch{setTheme('classic')}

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
 return modOn?(adding?'MODEL · ADD':'MODEL · SELECT'):segPreview?'PREVIEW':ball?(ball.active?'CONTOUR · EDIT':ball.browse?'CONTOUR · BROWSE':'CONTOUR · DRAW'):painting?'PAINT':measuring?'MEASURE':draw?'ROI · DRAW':pending?'ROI · DRAFT':oblique.on?'SLICER':crop?'VIRTUAL CROP':'NAVIGATE'
}

// TSP2. A reference table preserves identity across history, layers and annotations.
function packSession(root){
 const ids=new Map(),nodes=[],skip=new Set(['paintUndo','managerUndo','modHistory','undo','measureUndo'])
 function link(x){
  if(typeof x==='number'&&!Number.isFinite(x))return String(x)
  if(x==null||typeof x!=='object')return x
  if(ids.has(x))return [ids.get(x)]
  const n=nodes.length;ids.set(x,n);nodes.push(null)
  if(views.includes(x)||x===oblique)nodes[n]=['plane',views.indexOf(x)]
  else if(ArrayBuffer.isView(x)&&x.BYTES_PER_ELEMENT)nodes[n]=[x.constructor.name,segEncode(new Uint8Array(x.buffer,x.byteOffset,x.byteLength))]
  else if(x instanceof Set)nodes[n]=['set',Array.from(x,link)]
  else if(Array.isArray(x))nodes[n]=['list',x.map(link)]
  else{
   if(![Object.prototype,null].includes(Object.getPrototypeOf(x)))throw Error('Unsupported project field · '+x.constructor.name)
   nodes[n]=['obj',Object.entries(x).filter(([,v])=>v!==undefined).map(([k,v])=>[k,link(skip.has(k)?[]:k==='autoName'?'':v)])]
  }
  return [n]
 }
 link(root);return nodes
}
function unpackSession(nodes){
 const typed={Uint8Array,Uint8ClampedArray,Uint16Array,Uint32Array,Float32Array,Float64Array,Int8Array,Int16Array,Int32Array}
 const bad=()=>{throw Error('Invalid project data')}
 if(!Array.isArray(nodes)||nodes.length>5000000)bad()
 const table=nodes.map(([k,x])=>{
  if(k==='obj')return {}
  if(k==='set')return new Set()
  if(k==='list')return []
  if(k==='plane')return x===-1?oblique:views[x]||bad()
  if(!Object.hasOwn(typed,k))bad()
  const bytes=atob(x),out=new Uint8Array(bytes.length)
  for(let i=0;i<out.length;i++)out[i]=bytes.charCodeAt(i)
  return new typed[k](out.buffer)
 })
 function get(v){
  if(v===null||typeof v!=='object')return v
  if(!Array.isArray(v)||v.length!==1||!Number.isInteger(v[0]))bad()
  return table[v[0]]??bad()
 }
 nodes.forEach(([k,x],i)=>{
  if(k==='obj')for(const [name,v] of x){
   if(typeof name!=='string'||['constructor','prototype','__proto__'].includes(name))bad()
   table[i][name]=get(v)
  }
  if(k==='list')for(const v of x)table[i].push(get(v))
  if(k==='set')for(const v of x)table[i].add(get(v))
 })
 const doc=table[0]
 if(!Number.isSafeInteger(doc?.layerSerial)||!Number.isSafeInteger(doc?.sequence)||!Number.isInteger(doc.active))bad()
 if(!Array.isArray(doc.entries)||!doc.entries[doc.active]||(!doc.entries[doc.active].state&&!doc.reviewOnly))bad()
 for(const {hash,name,state:s} of doc.entries){
  if(typeof name!=='string'||!/^[a-f0-9]{64}$/.test(hash))bad()
  if(!s)continue
  if(!s.imageStack?.includes(s.currentImage)||!s.imageStack[0].locked||!s.logbook?.entries?.[s.logbook.pos]||s.planes?.length!==views.length||
    !views[s.primary]||!views[s.selected]||!Array.isArray(s.R)||s.R.length!==2||
    s.measures.some(m=>!views.includes(m.v)&&m.v!==oblique)||
    ![s.P,s.spacing].every(a=>a?.length===3&&a.every(Number.isFinite))||
    ![s.measures,s.items,s.layers,s.planes,s.folders,s.roiFolders].every(Array.isArray))bad()
  for(const row of s.imageStack){
   if(!Array.isArray(row.state.marks)||!Array.isArray(row.ancestors)||Object.keys(row.state.controls).some(k=>!displayFields.includes(k)))bad()
   const seen=new Set()
   for(let t=row.trace;t;t=t.prev){if(seen.has(t))bad();seen.add(t)}
  }
 }
 return doc
}
const projectID=()=>crypto.randomUUID().replaceAll('-','')
let projectId=projectID(),projectName='',projectBusy=false,projectPending=null,projectDirty=false,projectRev=0,autoRev=-1
const projectPanel=$('#projectMenu'),projectField=$('#projectName')
function projectNote(msg,err=false){
 $('#projectStatus').textContent=msg;$('#projectStatus').classList.toggle('error',err)
 $('#projectBadge').textContent=msg;$('#projectsBtn').title=msg
 $('#projectsBtn').classList.toggle('dirty',projectDirty)
}
function touchProject(){
 if(!tomos.length||switching)return
 projectRev++;projectDirty=true;$('#projectsBtn').classList.add('dirty')
}
function projectAllowed(){
 return !(drag||draw||pending||ruler?.waiting||switching||exporting||writing||capturing||ball||segPreview||polygonDraft||segBusy||movePreview||selectionPending||modTransfer)
}
async function fingerprint(t){
 const f=await middleFile(t)
 if(f.size==null)await f.slice(0,1024).arrayBuffer()
 if(t.digestStamp===t.stamp&&t.digest)return t.digest
 if(local?.remote&&t.index!=null){
  const info=JSON.parse(await postLocal('/remote/digest',JSON.stringify({index:t.index})))
  if(info.stamp!==t.stamp)throw Error('Source changed · '+t.name)
  t.digestStamp=info.stamp
  return t.digest=info.hash
 }
 const chunk=8*1024*1024,hashes=new Uint8Array(32*Math.ceil(f.size/chunk))
 const sha=async bytes=>new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
 for(let i=0;i<f.size;i+=chunk){
  const end=Math.min(f.size,i+chunk),bytes=await f.slice(i,end).arrayBuffer()
  if(bytes.byteLength!==end-i)throw Error('Incomplete source · '+t.name)
  hashes.set(await sha(bytes),i/chunk*32)
 }
 t.digestStamp=t.stamp
 return t.digest=Array.from(await sha(hashes),x=>x.toString(16).padStart(2,'0')).join('')
}
