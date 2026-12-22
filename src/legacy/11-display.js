function drawHistogram(v){
 const {bins,min,max,count}=sliceStats(v),g=hist.getContext('2d')
 if(!grip)domain=[Math.min(min,black),Math.max(max,white)]
 if(min<levelRange[0]||max>levelRange[1]){
  levelRange=[Math.min(min,levelRange[0]),Math.max(max,levelRange[1])]
  syncSliders()
 }
 const [lo,hi]=domain,X=n=>12+424*(n-lo)/(hi-lo)
 $('#histAxis').firstChild.textContent=+lo.toPrecision(5)
 $('#histAxis').lastChild.textContent=+hi.toPrecision(5)
 g.clearRect(0,0,448,166)
 const peak=Math.sqrt(Math.max(1,...bins))
 g.fillStyle='#557889'
 for(let n=0;n<256;n++){
  const h=108*Math.sqrt(bins[n])/peak
  g.fillRect(X(min+(max-min)*n/255),124-h,2,h)
 }
 g.beginPath()
 for(let x=0;x<=424;x++){
  const value=grayFor(lo+(hi-lo)*x/424)
  g.fillStyle='rgb('+value+','+value+','+value+')';g.fillRect(12+x,130,1,16)
  g.lineTo(12+x,123-value*105/255)
 }
 g.strokeStyle='#67dcc6';g.lineWidth=2;g.stroke()
 for(const [value,color] of [[black,'#ffb669'],[white,'#f6f9ff']]){
  const x=X(value)
  g.fillStyle=color;g.fillRect(x-1,8,2,139)
  g.beginPath();g.moveTo(x,141);g.lineTo(x-10,160);g.lineTo(x+10,160);g.fill()
 }
 $('#autoLevels').disabled=!count
 hist.title=count?'Raw range: '+min+' to '+max+' · '+count+' pixels · √count':'No finite pixels'
}
function histValue(e){
 const box=hist.getBoundingClientRect(),[a,b]=domain
 return a+clamp(((e.clientX-box.left)*448/box.width-12)/424,0,1)*(b-a)
}
function slideLevel(e){
 if(!grip)return
 const value=+histValue(e).toPrecision(9),gap=Math.min((domain[1]-domain[0])/4096,(white-black)/2)
 if(grip==='low')setLevels(Math.min(value,white-gap),white,gamma)
 else setLevels(black,Math.max(value,black+gap),gamma)
 render()
}
hist.onpointerdown=e=>{
 const value=histValue(e)
 grip=value<(black+white)/2?'low':'high'
 hist.setPointerCapture(e.pointerId);slideLevel(e)
}
hist.onpointermove=slideLevel
hist.onlostpointercapture=()=>{grip=null;drawHistogram(imageView)}

function planeName(v){return v===oblique?'Slicer':axes[v.a[0]]+axes[v.a[1]]}
const barUnits={px:['px',0],nm:['nm',10],um:['µm',10000],A:['Å',1]}
function barSpec(v){
 if(!$('#barOn').checked)return {}
 const i=v.a[0],steps=metric()
 const spacing=v===oblique?Math.hypot(...v.right.map((n,d)=>n===0?0:steps[d]>0?n*steps[d]:NaN)):steps[i]
 const size=$('#barSize').valueAsNumber
 const [unit,factor]=barUnits[$('#barUnit').value]
 if(!(size>0))return {error:'Enter a positive length.'}
 if(factor&&!(Number.isFinite(spacing)&&spacing>0))return {error:'Set '+(v===oblique?'XYZ':axes[i])+' voxel size or use pixels.'}
 if(!factor&&!Number.isInteger(size))return {error:'Use a whole number of pixels.'}
 const pixels=factor?size*factor/spacing:size
 const [l,u]=viewBox()
 if(pixels>u[i]-l[i])return {error:'Bar exceeds image width.'}
 return {pixels,label:size+' '+unit}
}
function scaleBar(v,g,left,bottom,zoom){
 let {pixels,label}=barSpec(v)
 if(!pixels)return
 const screen=g.canvas===v.c
 let w=g.canvas.width,h=g.canvas.height
 if(screen&&v===oblique&&v.screen){
  const {x,y,s}=v.screen
  left=Math.max(0,x);bottom=Math.min(h,y+v.h*s)
  w=Math.min(w,x+v.w*s)-left
  h=bottom-Math.max(0,y)
 }else if(screen&&v.transform){
  const {x,y,l,u}=v.transform,[i,j]=v.a
  left=Math.max(0,x(l[i]));bottom=Math.min(h,y(l[j]))
  w=Math.min(w,x(u[i]))-left
  h=bottom-Math.max(0,y(u[j]))
 }
 if(screen){
  // Snap visible image edges to canvas pixels for a stable bar during pan.
  w=Math.round(left+w)-Math.round(left)
  h=Math.round(bottom)-Math.round(bottom-h)
  left=Math.round(left);bottom=Math.round(bottom)
  if(w<8||h<8)return
 }
 if(!w||!h)return
 const margin=Math.min(12,w*.04,h*.06)
 // Keep a true, labelled length even if the requested bar exceeds the viewport.
 if(screen&&pixels*zoom>w-2*margin&&$('#barText').checked){
  const factor=2**Math.ceil(Math.log2(pixels*zoom/(w-2*margin)))
  pixels/=factor;label=parseFloat(label)/factor+' '+label.split(' ')[1]
 }
 const length=pixels*zoom,pad=screen?margin:Math.min(margin,(w-length)/2)
 if(screen&&length>w-2*pad)return
 const right=left+w-pad,y=bottom-pad
 g.save()
 g.font='600 '+Math.min(16,h*.22,w*.12)+'px Segoe UI, sans-serif'
 g.textAlign='right';g.textBaseline='bottom'
 const thick=Math.min(4,h*.06)
 g.strokeStyle='#000';g.lineWidth=3;g.lineJoin='round'
 const outline=$('#barStyle').value==='outline'
 if($('#barText').checked){
 if(outline)g.strokeText(label,right,y-thick-2,w-2*pad)
 g.fillStyle='#fff';g.fillText(label,right,y-thick-2,w-2*pad)
 }
 if(outline){g.fillStyle='#000';g.fillRect(right-length-1,y-thick-1,length+2,thick+2)}
 g.fillStyle='#fff';g.fillRect(right-length,y-thick,length,thick)
 g.restore()
}
function mainView(){
 if(oblique.on)return oblique
 return views.find(v=>v.c.parentElement.classList.contains('big'))||views[primary]
}
function refreshImagePanel(){
 const v=imageView,[i,j,k]=v.a,[l,u]=viewBox()
 if(v!==oblique)imageFor(v,i,j,k)
 $('#plane').textContent=v===oblique?'SLICER':planeName(v)+' · '+axes[k]+' '+P[k]
 if($('#adjust').open&&!v.interactive)drawHistogram(v)
 if(densityActive()&&v!==oblique&&$('#scenePanel').open)drawBand(v)
 $('#barOptions').hidden=!$('#barOn').checked
 $('#barLabel').textContent='Length ('+barUnits[$('#barUnit').value][0]+')'
 const warnings=new Map()
 for(const t of oblique.on?[oblique]:views.filter(t=>t.a)){
  const error=barSpec(t).error
  if(error)warnings.set(error,[...(warnings.get(error)||[]),planeName(t)])
 }
 $('#barNote').textContent=Array.from(warnings,([msg,planes])=>planes.join('/')+': '+msg).join(' ')
 const target=mainView()
 $('#png').title=target.a&&barSpec(target).error||'Snapshot · '+(target.a?planeName(target):'3D')
 $('#png').disabled=capturing||writing||exporting||!!(target.a&&barSpec(target).error)
}
$('#adjust').ontoggle=refreshImagePanel
$('#barStyle').onchange=$('#barText').onchange=$('#barOn').onchange=$('#barSize').oninput=render
$('#barUnit').onchange=()=>{
 $('#barOn').checked=true
 render()
}
// The screen and snapshot share a single projection and orientation path.
function paintPlane(g,v,left,top,zoom){
 const [i,j,k]=v.a,[l,u]=viewBox(),w=u[i]-l[i],h=u[j]-l[j]
 g.save()
 g.translate(left,top);g.scale(zoom,zoom)
 g.imageSmoothingEnabled=oblique.high||zoom<2
 if(v===oblique)g.drawImage(v.real,0,0,w,h)
 else{
  g.drawImage(imageFor(v,i,j,k),l[i],D[j]-u[j],w,h,0,0,w,h)
  if(densityActive()&&$('#previewBand').checked&&!(hasMarks()&&$('#paintTint').checked&&$('#paintMode').value!=='Off'))paintBand(g,v,l,u)
  if(!segPeek&&hasMarks()&&$('#paintTint').checked&&$('#paintMode').value!=='Off'){
   g.imageSmoothingEnabled=false;g.drawImage(selectionSlice(v).canvas,0,0)
  }
 }
 g.restore()
}
// Server-backed sessions share a counter across tabs. Standalone HTML uses the tab session.
let lastSlice=0
function rememberSlice(n){
 lastSlice=n
 try{sessionStorage.setItem('TomoSpace.slice',String(n))}catch{}
}
// Uncompressed RGB TIFF for viewers that need a lossless file outside PNG.
function snapshotTIFF(canvas){
 const w=canvas.width,h=canvas.height,header=new DataView(new ArrayBuffer(152))
 const u16=(p,n)=>header.setUint16(p,n,true),u32=(p,n)=>header.setUint32(p,n,true)
 u16(0,0x4949);u16(2,42);u32(4,8);u16(8,11)
 const tags=[[256,4,w],[257,4,h],[258,3,146,3],[259,3,1],[262,3,2],[273,4,152],
  [274,3,1],[277,3,3],[278,4,h],[279,4,3*w*h],[284,3,1]]
 tags.forEach(([id,type,value,count=1],i)=>{
  const p=10+12*i;u16(p,id);u16(p+2,type);u32(p+4,count);u32(p+8,value)
 })
 for(const p of [146,148,150])u16(p,8)
 const pixels=canvas.getContext('2d').getImageData(0,0,w,h).data,rgb=new Uint8Array(w*h*3)
 for(let i=0,j=0;i<pixels.length;i+=4){rgb[j++]=pixels[i];rgb[j++]=pixels[i+1];rgb[j++]=pixels[i+2]}
 return new Blob([header.buffer,rgb],{type:'image/tiff'})
}

async function saveSnapshot(blob,area,format){
 const ext=format.toLowerCase()
 let folder=null
 if(chosen)folder=await (await chosen.getDirectoryHandle('Image',{create:true})).getDirectoryHandle(format,{create:true})
 else if(local&&!serverActive())throw Error('Select a working directory.')
 if(!local||offline){
  try{lastSlice=Math.max(lastSlice,Number(sessionStorage.getItem('TomoSpace.slice'))||0)}catch{}
 }
 if(folder){
  for await(const entry of folder.keys()){
   const match=/^Slice_(\d+)\.(png|tiff|jpeg|webp)$/i.exec(entry)
   if(match&&Number.isSafeInteger(+match[1]))lastSlice=Math.max(lastSlice,+match[1])
  }
 }
 for(;;){
  let n=lastSlice+1
  if(!Number.isSafeInteger(n))throw Error('Snapshot number out of range.')
  if(local&&!offline){
   try{n=Number(await postLocal('/next-slice/'+n,null))}
   catch(err){if(!folder||!offline)throw err}
  }
  rememberSlice(n)
  const name='Slice_'+String(n).padStart(3,'0')+'.'+ext
  if(folder){
   try{await writeNew(folder,name,blob)}
   catch(err){if(err.message.startsWith('File already exists:'))continue;throw err}
  }else if(local){
   const saved=await saveLocal(name,blob,'Image')
   rememberSlice(Number(saved.slice(6,saved.lastIndexOf('.'))))
   area.textContent='Saved · Image/'+format+'/'+saved
   return
  }else{
   downloadBlob(name,blob);area.textContent='Downloaded · '+name
   return
  }
  area.textContent='Saved · Image/'+format+'/'+name
  return
 }
}
$('#png').onclick=async()=>{
 if(writing||exporting||capturing)return
 if(oblique.on){
  cancelAnimationFrame(sliceFrameId);sliceFrameId=0;clearTimeout(sliceTimer);sliceTimer=0
  cancelRefinement();syncSlice()
  const job=sampleSlice(oblique,false,true)
  while(!job.next().done){ /* native snapshot, independent of viewport scale */ }
  paintSlicer()
 }
 const v=mainView(),img=document.createElement('canvas'),area=$('#pngNote')
 if(v.a){
  const [i,j,k]=v.a,[l,u]=viewBox()
  img.width=u[i]-l[i];img.height=u[j]-l[j]
  const g=img.getContext('2d')
  paintPlane(g,v,0,0,1)
  scaleBar(v,g,0,img.height,1)
 }else{
  img.width=v.c.width;img.height=v.c.height
  const g=img.getContext('2d')
  g.fillStyle='#10151c';g.fillRect(0,0,img.width,img.height);g.drawImage(v.c,0,0)
 }
 capturing=true;area.textContent='Saving…';updatePanel()
 try{
  const format=$('#snapFormat').value,mime='image/'+format.toLowerCase()
  const blob=format==='TIFF'?snapshotTIFF(img):await new Promise(resolve=>img.toBlob(resolve,mime,.96))
  if(!blob||blob.type!==mime)throw Error(format+' encoding unavailable.')
  await saveSnapshot(blob,area,format)
 }catch(e){area.textContent=e.message}
 finally{capturing=false;updatePanel()}
}
const fields=['#vx','#vy','#vz'].map($),editor=$('#editor')
const fmt=x=>Number.isFinite(x)&&x>0?String(+x.toPrecision(7)):'?'
const triple=a=>a.map(fmt).join(' / ')+' Å'
function showVoxel(){
 activeFilter=null;$('#filterState').textContent='';filterControls()
 for(const v of [...views,oblique]){v.processed=null;v.realKey=null}
 if(modOn&&obj)syncRadius()
 $('#voxel').hidden=false
 $('#voxel').textContent='Voxel size · Edit   ✎\n'+triple(volume.spacing)
 $('#voxel').style.whiteSpace='pre-line'
}
const values=()=>fields.map(i=>i.valueAsNumber)
function patch(){
 const data=new DataView(new ArrayBuffer(12))
 values().forEach((x,i)=>{
  const length=x===Number(fmt(volume.disk[i]))?volume.header.getFloat32(40+4*i,volume.le):Math.fround(x*volume.grid[i])
  if(!(length>0&&Number.isFinite(length)&&volume.grid[i]>0))throw Error('Invalid sampling grid or cell size')
  data.setFloat32(i*4,length,volume.le)
 })
 return new Uint8Array(data.buffer)
}
function review(reset=true){

 const link=$('#link').checked
 for(const f of fields.slice(1)){f.disabled=link;if(link)f.value=fields[0].value}
 const valid=values().every(x=>Number.isFinite(x)&&x>0)
 let reason=''
 try{patch()}catch(e){reason=e.message}
 if(!valid)reason='Enter positive, finite values.'
 $('#apply').disabled=!valid
 $('#review').textContent='File: '+triple(volume.disk)+' → '+triple(values())
 $('#download').hidden=false
 $('#download').disabled=!!reason
 $('#message').textContent=reason||'Original locked. Apply for this session or save a calibrated copy.'
}
$('#voxel').onclick=()=>{
 fields.forEach((f,i)=>f.value=fmt(volume.spacing[i]).replace('?',''))
 $('#link').checked=fields.every(f=>f.value===fields[0].value)
 review();editor.showModal()
}
fields.forEach(f=>f.oninput=()=>review())
$('#link').onchange=()=>review()

$('#cancel').onclick=()=>editor.close()
$('#apply').onclick=()=>{
 volume.spacing=values();showVoxel();render();$('#status').textContent='Mode '+volume.mode+' · Session only';editor.close()
}
$('#download').onclick=()=>{
 if(chosen||local)return localCopy('edited-'+volume.name,new Blob([volume.file.slice(0,40),patch(),volume.file.slice(52)]),$('#message'),'Volume')
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([volume.file.slice(0,40),patch(),volume.file.slice(52)]))
 a.download='edited-'+volume.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
// Session originals are managed separately from annotation state.
const tomos=appState.tomos,tomoList=$('#tomoList'),tomoNote=$('#tomoNote')
let currentTomo=null,switching=false
appState.tools.shortcut('display',e=>{
 if(switching){e.stopImmediatePropagation();e.preventDefault()}
},true)
function listTomos(){
 for(const t of originals.keys())if(!tomos.includes(t))discardOriginal(t)
 const i=tomos.indexOf(currentTomo)
 $('#tomoPanel').hidden=!tomos.length
 $('#tomoCount').textContent=(i+1)+' / '+tomos.length
 tomoList.replaceChildren(...tomos.map((t,n)=>{
  const row=new Option((n+1)+' · '+t.name+(t.failed?' ⚠':''),n)
  row.title=t.label||t.name
  return row
 }))
 tomoList.selectedIndex=i
 $('#tomoPrev').disabled=i<=0
 $('#tomoNext').disabled=i>=tomos.length-1
 $('#tomoRemove').disabled=!currentTomo||tomos.length<2
}
function rememberTomo(){
 if(!currentTomo)return
 if(currentTomo.handle)currentTomo.stamp=[volume.file.size,volume.file.lastModified].join()
 currentTomo.state={
  renderStyle:$('#renderStyle').value,
  imageStack,currentImage,nextImage,logbook,zRange,slabIndex,profile,returnScope,
  layers,activeLayer,paintUndo,band,
  primary,selected,P,R,historyROI,crop,angle,elevation,roiFolders,roiFolder,items,current,enabled,picked,removed,
  folders,folder,measures,measureUndo,managerUndo,black,white,gamma,brightness,inverted,activeFilter,
  spacing:volume.spacing.slice(),depth:$('#depth').value,mode:$('#mode').value,
  star:$('#starTomo').value,filter:filterMode.value,params:Array.from(document.querySelectorAll('#filterParams input'),el=>el.value),
  filterText:$('#filterState').textContent,
  planes:views.map(({pan,zoom,linkRatio,manualAboveLimit,manualDetail,detail,followParticle})=>
   ({pan:pan.slice(),zoom,linkRatio,manualAboveLimit,manualDetail,detail,followParticle})),
  model:modSource===volume?{objects,obj,instance,modSelection,modAnchor,modHistory,autoName}:null
 }
}
