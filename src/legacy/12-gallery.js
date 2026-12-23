function restoreTomo(state){
 if(!state)return
 layers=state.layers||[];activeLayer=state.activeLayer;paintUndo=state.paintUndo||[];paintRevision++;paintList();if(state.band)setBand(...state.band)
 ;({P,R,historyROI,crop,angle,elevation,roiFolders,roiFolder,items,current,enabled,picked,removed,
   folders,folder,measures,measureUndo,managerUndo,black,white,gamma,brightness,inverted,activeFilter}=state)
 $('#depth').value=state.depth;$('#mode').value=state.mode
 $('#invert').checked=inverted;syncSliders()
 $('#starTomo').value=state.star
 filterMode.value=state.filter;filterControls()
 document.querySelectorAll('#filterParams input').forEach((el,i)=>el.value=state.params[i])
 $('#filterState').textContent=state.filterText
 if(state.model){
  modSource=volume
  ;({objects,obj,instance,modSelection,modAnchor,modHistory,autoName}=state.model)
 }
 arrangePlanes(state.primary);selectView(state.selected)
 listSignature='';listItems()
}
function entryFile(...args){return features.gallery.entryFile(...args)}
const gallery=$('#gallery'),gridXY=$('#galleryGrid'),viewXY=$('#viewXY')
let browsing=-1,enterTime=null,opening=false,gridScroll=0
function galleryTitle(el,i,indices=null){
 const entry=tomos[i],name=document.createElement('span')
 name.textContent=entry.name+(entry.variant&&indices?" · "+gridTitle(entry):"");el.title=entry.label||entry.name
 el.replaceChildren(name)
 function mark(end){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  svg.setAttribute('viewBox','0 0 6 15')
  svg.setAttribute('aria-label',end?'Last':'First')
  svg.innerHTML='<path fill="currentColor" d="'+(end?'M0 0h1v15H0zM3 0h3v15H3z':'M0 0h3v15H0zM5 0h1v15H5z')+'"/>'
  return svg
 }
 if(i===indices?.[0])el.prepend(mark(false))
 if(i===indices?.at(-1))el.append(mark(true))
}
// Reserve equal shares for the view cache, with every Z plane represented.
const viewBudget=appState.previews.budget
const viewPlanes=[[0,1,2],[0,2,1],[1,2,0]]
let warmAbort=null,warming=false,viewMode=0,viewFrame=0,orbit=null
const depthBar=$('#viewDepth')

async function buildStack(v,budget,progress){
 const [nx,ny,nz]=v.shape,bytes=v.blocks.reduce((s,a)=>s+a.byteLength,0)
 const scale=Math.min(1,Math.sqrt(budget/(nx*ny*nz)))
 const w=Math.max(1,Math.floor(nx*scale)),h=Math.max(1,Math.floor(ny*scale))
 const stack={shape:v.shape,offsetXYZ:v.offsetXYZ,position:v.shape.map(n=>n>>1),angles:[-20,24,0],w,h,lo:v.center-v.width/2,gain:255/v.width}
 if(bytes<=budget){
  stack.full=v
  return stack
 }
 // Store one byte per display voxel. Average within XY only, never between slices.
 const data=stack.data=new Uint8ClampedArray(w*h*nz)
 const [sx,sy,sz]=v.stride
 let last=performance.now()
 for(let z=0,n=0;z<nz;z++){
  for(let y=0;y<h;y++){
   const y0=Math.floor(y*ny/h),y1=Math.floor((y+1)*ny/h)
   for(let x=0;x<w;x++){
    const x0=Math.floor(x*nx/w),x1=Math.floor((x+1)*nx/w)
    let sum=0,count=0
    for(let j=y0;j<y1;j++){
     let k=z*sz+j*sy+x0*sx
     for(let i=x0;i<x1;i++,k+=sx){
      const value=voxel(v,k)
      if(Number.isFinite(value)){sum+=value;count++}
     }
    }
    data[n++]=(sum/count-stack.lo)*stack.gain
   }
  }
  if(performance.now()-last>40){
   progress((z+1)/nz);await new Promise(done=>setTimeout(done,0));last=performance.now()
  }
 }
 return stack
}
function planeImage(canvas,s,mode,limit,thumb=false){
 const [i,j,k]=viewPlanes[mode],dims=[s.w,s.h,s.shape[2]],w=dims[i],h=dims[j]
 const scale=Math.min(1,limit/Math.max(w,h)),W=Math.max(1,Math.round(w*scale)),H=Math.max(1,Math.round(h*scale))
 if(canvas.width!==W)canvas.width=W
 if(canvas.height!==H)canvas.height=H
 const ctx=canvas.getContext('2d'),im=ctx.createImageData(W,H),a=im.data
 const raw=thumb?null:new Float32Array(W*H)
 const v=s.full,stride=v?v.stride:[1,s.w,s.w*s.h]
 const pos=thumb?s.shape[k]>>1:s.position[k]
 const origin=Math.min(dims[k]-1,Math.floor((pos+.5)*dims[k]/s.shape[k]))*stride[k]
 const dx=stride[i],dy=stride[j]
 const hq=!thumb&&reviewTone().high&&(W!==w||H!==h)
 const read=n=>v?(voxel(v,n)-s.lo)*s.gain:s.data[n]
 for(let y=0,p=0;y<H;y++){
  const base=origin+(h-1-Math.floor((y+.5)*h/H))*dy
  for(let x=0;x<W;x++){
   const xx=(x+.5)*w/W,ix=Math.floor(xx),n=base+ix*dx
   const mid=read(n)
   let gray=mid
   if(hq){
    const yy=(y+.5)*h/H,iy=Math.floor(yy)
    gray+=reviewCurve(ix?read(n-dx):mid,mid,ix+1<w?read(n+dx):mid,xx-ix-.5)
    gray+=reviewCurve(iy?read(n+dy):mid,mid,iy+1<h?read(n-dy):mid,yy-iy-.5)
   }
   if(raw)raw[p>>2]=gray
   a[p++]=gray;a[p++]=gray;a[p++]=gray;a[p++]=255
  }
 }
 if(raw)reviewPixels(raw,im);else ctx.putImageData(im,0,0)
}
function buildProjection(s,budget){
 const extent=Math.max(...s.shape),scale=Math.min(1,180/extent,Math.cbrt(budget/(s.w*s.h*s.shape[2])))
 const [w,h,d]=s.shape.map(n=>Math.max(1,Math.round(n*scale)))
 const samples=new Uint8ClampedArray(w*h*d),v=s.full
 const [sx,sy,sz]=v?v.stride:[1,s.w,s.w*s.h]
 for(let z=0,n=0;z<d;z++)for(let y=0;y<h;y++){
  const base=Math.floor((z+.5)*s.shape[2]/d)*sz+Math.floor((y+.5)*s.h/h)*sy
  for(let x=0;x<w;x++){
   const i=base+Math.floor((x+.5)*s.w/w)*sx
   samples[n++]=v?(voxel(v,i)-s.lo)*s.gain:s.data[i]
  }
 }
 s.projection={w,h,d,samples}
}
let reviewRay,reviewSerial=0
function volumeOptions(){
 return reviewNow().volume??={low:0,high:110,opacity:34,invert:false}
}
function reviewVolume(s,c,side=false){
 if(s.remote&&side){c.width=s.side.width;c.height=s.side.height;c.getContext("2d").putImageData(s.side,0,0);return}
 const {w,h,d,samples}=s.projection,settings=side?{low:0,high:170,opacity:Math.sqrt(2/h)*100}:volumeOptions()
 const [u,v,n]=side?[[1,0,0],[0,0,1],[0,-1,0]]:sliceBasis(s.angles)
 const spacing=startSpacing(tomos[browsing])
 const units=spacing?.every(x=>x>0)?spacing:[1,1,1]
 const dims=s.shape.map((x,i)=>units[i]*x)
 const W=c.width=side?520:Math.min(850,Math.max(320,$('#reviewStage').clientWidth))
 const H=c.height=side?clamp(Math.round(W*dims[2]/dims[0]),65,300):Math.max(200,$('#reviewStage').clientHeight)
 const m=side?W/dims[0]:Math.min(W,H)/Math.max(...dims)*.9*reviewZoom()
 const g=c.getContext('2d'),down=v.map(x=>-x)
 const scale=side?[units[0],units[1],H/m/s.shape[2]]:units
 const pan=[0,0]
 if(!side)slabCamera={s,u,down,m,dims,W,H}
 if(s.remote)return paintServerRay(s,c,u,down,n,W,H,m,scale,dims,settings)
 try{
  if(reviewRay===undefined)reviewRay=makeRayRenderer(true)
  if(reviewRay){
   s.rayId??=++reviewSerial
   reviewRay({g,pan},W,H,[0,0,0],s.shape,scale,m,u,down,n,{...settings,w,h,d,samples,id:s.rayId})
   return
  }
 }catch{reviewRay?.dispose();reviewRay=null}
 // Front-to-back compositing for hosts without WebGL2.
 const image=g.createImageData(W,H),data=image.data,extent=Math.hypot(...dims)
 const speed=Math.max(...n.map((x,i)=>Math.abs(x)*[w,h,d][i]/(scale[i]*s.shape[i])))
 const steps=Math.ceil(extent*speed),a=settings.opacity**2/10000
 const dir=n.map((x,i)=>x/(scale[i]*s.shape[i])),delta=dir.map(x=>-x*extent/steps)
 for(let y=0,k=0;y<H;y++)for(let x=0;x<W;x++,k+=4){
  const p=u.map((r,i)=>.5+(r*(x+.5-W/2)+down[i]*(y+.5-H/2))/(m*scale[i]*s.shape[i])+dir[i]*extent/2)
  let sum=0,alpha=0
  for(let j=0;j<steps&&alpha<.995;j++,p[0]+=delta[0],p[1]+=delta[1],p[2]+=delta[2]){
   if(p[0]<0||p[0]>=1||p[1]<0||p[1]>=1||p[2]<0||p[2]>=1)continue
   const val=samples[(p[0]*w|0)+w*((p[1]*h|0)+h*(p[2]*d|0))]
   if(val<settings.low||val>settings.high)continue
   const inc=a*(1-alpha)*(1-.92*(val-settings.low)/(settings.high-settings.low||1))
   sum+=inc*(1-.62*j/steps);alpha+=inc
  }
  for(let l=0;l<3;l++)data[k+l]=255*(settings.invert?1-sum*[.84,.94,1][l]:sum*[.84,.94,1][l])
  data[k+3]=255
 }
 g.putImageData(image,0,0)
}
function reviewZoom(){return viewMode===4?reviewNow().pose.zoom:reviewNow().magnification||1}
function zoomReview(delta){
 const value=delta===0?1:clamp(reviewZoom()*2**(delta/4),.25,32)
 if(viewMode===4)reviewNow().pose.zoom=value
 else reviewNow().magnification=value
 queueView()
}
let slabCamera=null,guideDrag=null,guideEdges=[]
function drawVolumeGuides(...args){return features.overlays.drawVolumeGuides(...args)}
function guidePoint(e){
 const r=viewXY.getBoundingClientRect(),k=Math.min(r.width/viewXY.width,r.height/viewXY.height)
 return [(e.clientX-r.left-r.width/2)/k+viewXY.width/2,(e.clientY-r.top-r.height/2)/k+viewXY.height/2]
}
function pickGuide(e){
 if(viewMode!==3||!$('#rvSlab').open||lockedReview()||!guideEdges.length)return
 const p=guidePoint(e)
 let best=10,hit
 for(const edge of guideEdges){
  const ab=qminus(edge.b,edge.a),ap=qminus(p,edge.a),f=clamp(qdot(ap,ab)/(qdot(ab,ab)||1),0,1)
  const d=Math.hypot(...ap.map((v,i)=>v-f*ab[i]))
  if(d<best){best=d;hit=edge}
 }
 return hit
}
$('#rvSlab').ontoggle=()=>{if(browsing>=0)drawVolumeGuides()}
let faceReturn=null
function endFaceXZ(){
 const saved=faceReturn
 if(!saved)return
 saved.stack.angles=saved.angles
 saved.stack.position=saved.position
 saved.review.magnification=saved.zoom
 faceReturn=null
 $('#rvFace').textContent='3D · Face XZ'
 $('#rvFace').setAttribute('aria-pressed','false')
 return saved
}
$('#rvFace').onclick=()=>{
 const saved=endFaceXZ()
 if(saved){chooseView(saved.mode);return}
 const stack=tomos[browsing].stack,review=reviewNow()
 faceReturn={stack,review,mode:viewMode,position:stack.position.slice(),angles:stack.angles.slice(),zoom:review.magnification??1}
 stack.angles=[-90,0,0];review.magnification=1;chooseView(3)
 $('#rvFace').textContent='↩ Return to '+['XY','XZ','YZ','3D','Slicer'][faceReturn.mode]
 $('#rvFace').setAttribute('aria-pressed','true')
}
$('#rvContrast').oninput=e=>{reviewNow().contrast=+e.target.value;slabMini()}
function miniImage(c,r){
 const gain=r.contrast??1
 if(c.applied===gain&&c.adjusted)return c.adjusted
 c.applied=gain
 const out=c.adjusted=new ImageData(c.width,c.height),src=c.base.data
 for(let i=0;i<src.length;i+=4){
  const v=128+(src[i+1]-c.mid)*gain*c.span
  out.data[i]=out.data[i+1]=out.data[i+2]=v;out.data[i+3]=255
 }
 return out
}
function slabMini(){
 const t=tomos[browsing],r=reviewNow(),c=$('#rvXZ')
 if(!t?.stack)return
 if(t.stack.remote&&!t.stack.side){c.getContext("2d").clearRect(0,0,c.width,c.height);return}
 if(c.stack!==t.stack||c.metric!==String(startSpacing(t))){
  c.metric=String(startSpacing(t))
  reviewVolume(t.stack,c,true);c.stack=t.stack
  c.base=c.getContext('2d').getImageData(0,0,c.width,c.height)
  c.adjusted=null
  const vals=[]
  for(let i=1;i<c.base.data.length;i+=16)vals.push(c.base.data[i])
  vals.sort((a,b)=>a-b)
  c.mid=vals[vals.length>>1];c.span=100/Math.max(3,c.mid-vals[Math.floor(vals.length*.02)],vals[Math.floor(vals.length*.98)]-c.mid)
 }
 const g=c.getContext('2d')
 g.putImageData(miniImage(c,r),0,0)
 if(!r.slab)return
 for(const [i,z] of r.slab.cuts.entries()){
  const y=clamp(c.height*(1-z/t.stack.shape[2]),2,c.height-2)
  g.fillStyle='#0009';g.fillRect(0,y-3,c.width,6)
  g.fillStyle=i?'#81dcff':'#ffb960';g.fillRect(0,y-1.5,c.width,3)
  g.fillRect(i?0:c.width-14,y-7,14,14)
 }
}
for(const key of ['low','high','opacity','invert']){
 const el=$('#vol'+key)
 el.oninput=()=>{
  const opt=volumeOptions()
  opt[key]=key==='invert'?el.checked:el.valueAsNumber
  if(opt.low>opt.high)opt[key==='low'?'high':'low']=opt[key]
  queueView()
 }
}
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
 if(projection)for(const [key,value] of Object.entries(volumeOptions())){
  if(['low','high','opacity','invert'].includes(key))$('#vol'+key)[key==='invert'?'checked':'value']=value
 }
 depthBar.hidden=projection
 $('#rvMarks').hidden=viewMode!==4
 $('#rvAxes').hidden=viewMode!==4
 $('#rvTwo').parentElement.hidden=viewMode!==4
 $('#rvHelp').hidden=viewMode!==4
 $('#rvScale').disabled=projection
 $('#rvLength').disabled=projection
 $('#galleryView').classList.toggle('rotating',projection)
 if(viewMode===4){
  rvRender(s);reviewMarker();$('#rvUnit').textContent=rvState(tomos[browsing]).unit;return
 }
 $('#rvRead').textContent=projection?'Volume · preview density 0–255':'Use Slicer for oblique sections'
 $('#rvUnit').textContent=projection?'—':rvState(tomos[browsing]).unit
 depthBar.min=0;depthBar.step=1
 if(projection){
  const rendered=reviewVolume(s,viewXY);qualityLabel(s,false)
  if(s.remote&&!rendered){$('#galleryPlane').textContent='3D · Rendering on server';return}
  const im=viewXY.getContext('2d').getImageData(0,0,viewXY.width,viewXY.height)
  const raw=new Float32Array(im.width*im.height)
  for(let i=0;i<raw.length;i++)raw[i]=im.data[4*i+1]
  reviewPixels(raw,im);drawVolumeGuides();$('#galleryPlane').textContent='3D · Volume';return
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
   // Keep a dimmed last frame only within the same plane and source.
   if(viewXY.frameStack!==s||viewXY.frameMode!==viewMode){viewXY.width=1;viewXY.height=1}
   viewXY.style.opacity='.55'
   $('#galleryPlane').textContent=axes[i]+axes[j]+' · Loading '+axes[k]+' '+s.position[k]
   $('#qualityInfo').textContent='Waiting for server frame'
   return
  }
  viewXY.width=s.shape[i];viewXY.height=s.shape[j]
 }
 else if(!refined)planeImage(viewXY,s,viewMode,Math.ceil(Math.max(width,width/aspect)*devicePixelRatio))
 qualityLabel(s,refined)
 const zoom=reviewZoom()
 if(zoom!==1){
  const tmp=document.createElement('canvas'),W=tmp.width=viewXY.width,H=tmp.height=viewXY.height
  tmp.getContext('2d').drawImage(viewXY,0,0)
  const g=viewXY.getContext('2d');g.clearRect(0,0,W,H);g.imageSmoothingEnabled=reviewTone().high;g.imageSmoothingQuality='high';g.drawImage(tmp,W*(1-zoom)/2,H*(1-zoom)/2,W*zoom,H*zoom)
 }
 reviewMarker()
 $('#galleryPlane').textContent=axes[i]+axes[j]+' · '+axes[k]+' '+s.position[k]+' / '+(s.shape[k]-1)+(refined?' · Stream':localV?' · Local':quality()==='Original'?' · Waiting':s.w<s.shape[0]?' · Preview '+s.w+'×'+s.h:'')
}
function queueView(){if(!viewFrame)viewFrame=requestAnimationFrame(paintView)}
function chooseView(mode){
 cineStop()
 if(mode!==3){serverRay?.controller.abort();serverRay=null}
 if(mode!==3)endFaceXZ()
 pointFit=rvDrag=null;alignHint()
 viewXY.style.cursor='';viewMode=mode;viewCinema.sync();guideDrag=orbit=null
 document.querySelectorAll('#viewTools button').forEach((b,i)=>b.classList.toggle('on',i===mode))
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
depthBar.oninput=()=>{
 cineStop()
 if(viewMode===4){reviewNow().pose.offset=depthBar.valueAsNumber+Number(depthBar.dataset.origin);queueView()}
 else setDepth(depthBar.valueAsNumber)
}
$('#reviewStage').onwheel=depthBar.onwheel=e=>{
 if(viewMode===3||e.ctrlKey||e.metaKey){e.preventDefault();zoomReview(-Math.sign(e.deltaY));return}
 if(viewMode===4&&tomos[browsing]?.stack){e.preventDefault();rvWheel(e);return}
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
 orbit=[e.clientX,e.clientY]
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
 orbit=[e.clientX,e.clientY];queueView()
}
viewXY.onlostpointercapture=()=>{guideDrag=orbit=rvDrag=null}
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
 const hint=t.originalName.match(/(?:^|[_. -])bin(?:ning)?[_ -]?(\d+)(?=[_. -]|$)/i)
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
  const targets=new Set([...startSelection].map(t=>startDraft(t).target||t.binRecipe?.target||''))
  binOut.value=targets.size===1?[...targets][0]:''
 }
 updateStartTools()
}
function updateStartTools(){
 if($('#setupLink').checked)for(const el of setupAxes.slice(1))el.value=setupAxes[0].value
 for(const el of setupAxes.slice(1))el.disabled=$('#setupLink').checked
 $('#setupPreview').textContent=$('#setupBase').value.trim()?$('#setupBase').value.trim().replace(/_+$/,'')+'_'+String($('#setupFrom').valueAsNumber).padStart(3,'0'):''
 const recipe=startSelection.size===1&&[...startSelection][0].binRecipe
 $('#binPreview').textContent=recipe&&!binEdited&&!changes.has([...startSelection][0])?binDescription(recipe):binOut.value?((binIn.value||'?')+'× → '+binOut.value+'×'):''
}
function pickStart(i,e){
 if(!flushBin())return
 const ctrl=e.ctrlKey||e.metaKey
 if(!ctrl)startSelection.clear()
 if(e.shiftKey&&startAnchor!==null){
  for(const row of visualRange($('#startRows'),tomos[startAnchor],tomos[i]))startSelection.add(row)
 }else{
  const t=tomos[i];startAnchor=i
  if(ctrl&&startSelection.has(t))startSelection.delete(t);else startSelection.add(t)
 }
 refreshStart()
}
function refreshStart(){
 tomos.forEach(drawStartRow);syncStart()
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
 if(!gallery.open)gallery.showModal()
 openStart()
}
$('#backStart').onclick=()=>tomos.length?showGallery():startWorkspace()
function openStart(){
 if(applyingStart||savingSummary||opening)return
 galleryMode(-1);gridXY.hidden=true
 $('#galleryTab').classList.remove('on');$('#startTab').classList.add('on')
 $('#gallerySelect').hidden=true;$('#startPage').hidden=$('#startFooter').hidden=false
 $('#startAll').before($('#galleryAdd'))
 $('#startFolders').hidden=!(local&&window!==window.top&&window.parent.pickForStart)
 $('#startFolders').onclick=()=>window.parent.pickForStart(directoryKey,importTarget)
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
$('#startAll').onclick=()=>{if(!flushBin())return;tomos.forEach(t=>startSelection.add(t));refreshStart()}
$('#startNone').onclick=()=>{if(!flushBin())return;startSelection.clear();startAnchor=null;refreshStart()}
$('#startReset').onclick=()=>{changes.clear();openStart();if(mdocs.length)applyMdocs()}
$('#startTools').oninput=e=>{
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
$('#editNames').onclick=()=>stageStart(t=>{
 const current=startDraft(t).name||t.name,ext=current.match(/\.(mrc|map|rec|st)$/i)?.[0]||''
 const stem=current.slice(0,current.length-ext.length),mode=$('#nameMode').selectedIndex
 const find=$('#nameFind').value,text=$('#nameText').value
 if(!find)throw Error('Enter a match or index')
 let next
 if(mode===4){
  const i=Number(find),chars=Array.from(stem)
  if(!/^\d+$/.test(find)||i>chars.length)throw Error('Index outside '+stem)
  chars.splice(i,0,text);next=chars.join('')
 }else next=stem.split(find).join([text,'',text+find,find+text][mode])
 if(!validTomoName(next))throw Error('Invalid result · '+current)
 return {name:next+ext}
})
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
 if(binIn.validity.badInput||binOut.validity.badInput)throw Error('Invalid binning factor')
 if(!t.cover)throw Error('Slice unavailable · '+t.name)
 const input=binIn.value?binIn.valueAsNumber:startDraft(t).input||binInfo(t),target=binOut.value?binOut.valueAsNumber:input
 if(!Number.isSafeInteger(input)||input<1)throw Error('Set Input × for '+t.name)
 if(!Number.isSafeInteger(target)||target<input||target%input||target/input>Math.min(...t.cover.shape))throw Error('Target must be a whole multiple of Input within XYZ bounds')
 return {input,target:target>input?target:null}
}
for(const [input,button] of [[binOut,'setBin'],[$('#setupBase'),'setNames'],...setupAxes.map(el=>[el,'setVoxel'])]){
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
 await registerSources(tomos)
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
  await registerSources(tomos)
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
 return tomos.flatMap((t,i)=>t.selected&&t.stack?[i]:[])
}
function syncGallerySelection(){
 let count=0
 for(const tile of gridXY.children){
  const picked=!!tile.entry.selected
  if(picked)count++
  tile.classList.toggle('picked',picked)
  tile.setAttribute('aria-pressed',String(picked))
  tile.disabled=!tile.entry.cover
 }
 $('#gallerySelected').textContent=count+' selected'
 $('#viewTab').disabled=!chosenViews().length
}
let galleryAnchor=null
function selectGallery(all){
 galleryAnchor=null
 for(const [i,t] of tomos.entries())t.selected=all&&!!t.cover&&!gridXY.children[i]?.hidden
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
  before=new Set(tomos.filter(t=>t.selected))
  const anchor=tomos.indexOf(galleryAnchor),add=e.ctrlKey||e.metaKey
  if(e.shiftKey&&anchor>=0){
   if(!add)for(const t of before)t.selected=false
   for(const row of visualRange(gridXY,tomos[i],galleryAnchor))if(!gridXY.children[tomos.indexOf(row)].hidden)row.selected=!!row.cover
  }else{
   tile.entry.selected=!tile.entry.selected
   galleryAnchor=tile.entry
  }
  syncGallerySelection()
 }
 tile.ondblclick=()=>{
  if(!tile.entry.stack)return
  // The first click toggled the card. Restore the selection and include the target.
  for(const t of tomos)t.selected=t===tile.entry||!!before?.has(t)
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
 $('#toggleDock').hidden=$('#viewFocus').hidden=!view;$('#goNavigate').hidden=!view;$('#galleryPlane').textContent=view?'XY':'XY · Middle slice'
 $('#galleryIndex').textContent=view?(i+1)+' / '+tomos.length:''
 $('#viewName').replaceChildren()
 $('#viewTools').hidden=!view
 cancelAnimationFrame(viewFrame);viewFrame=0;orbit=null
}
function appendGalleryTile(entry,i){
   const tile=document.createElement('button'),plate=document.createElement('div'),caption=document.createElement('div')
   plate.className='plate';plate.textContent='…';caption.className='galleryName'
   galleryTitle(caption,i)
   tile.entry=entry;tile.dataset.number=String(i+1).padStart(3,'0')
   tile.append(plate,caption);bindGalleryTile(tile,i);gridXY.append(tile)
}
function showGallery(){
 if(!tomos.length||opening||switching||savingSummary)return
 if(warming){
  if(warmAbort.signal.aborted){warmTask.then(showGallery);return}
  galleryMode(-1);syncGallerySelection()
  return
 }
 if(!gallery.open){gallery.showModal();gridScroll=0}
 const previous=browsing
 galleryMode(-1)
 if(gridXY.children.length!==tomos.length||tomos.some((t,i)=>gridXY.children[i]?.entry!==t)){
  gridXY.replaceChildren()
  tomos.forEach((entry,i)=>{
   appendGalleryTile(entry,i)
  })
 }
 const focus=previous>=0?previous:tomos.indexOf(currentTomo)
 for(const tile of gridXY.children){
  tile.classList.toggle('current',tile===gridXY.children[focus])
  versionPicker(tile,tile.entry)
  const rv=tile.entry.review
  galleryQC(tile);tile.querySelector('.qcBadge')?.remove()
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
let restoredView=null
function showXY(i){
 const list=chosenViews(),pos=list.indexOf(i)
 if(pos<0||opening||switching)return
 const st=tomos[i].stack
 if(browsing!==i)visitVolume(tomos[i])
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
 reviewInit(tomos[i])
 chooseView(first?([0,1,2,3,4].includes(restoredView?.mode)?restoredView.mode:(st.remote?0:4)):viewMode)
 if(first&&restoredView?.rotate&&!rvRotateOn)$('#rvRotate').click()
 restoredView=null
 cancelAnimationFrame(viewFrame);paintView();scheduleOriginal()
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
 if(opening||i<0||switching)return
 const entry=tomos[i]
 const message=$(browsing<0?'#galleryTotal':'#galleryMessage')
 if(!entry.stack)return
 if(browsing===i)rvFlush()
 if(entry.stack.remote&&!localDensity(entry)&&!fullVolume&&entry!==currentTomo){
  releaseStream()
  return streamNavigate(i)
 }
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
  e.preventDefault();if(!e.repeat)$(e.code==='KeyB'?'#rvBookmark':'#rvShot').click();return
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
 num.onblur=()=>queueView()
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
