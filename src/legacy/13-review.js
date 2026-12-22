function changeReview(...args){features.review.changeReview(...args);syncRecord(tomos[browsing])}
function syncReviewLock(){
 const r=reviewNow(),locked=lockedReview()
 $('#reviewDock').classList.toggle('locked',!!locked)
 $('#rvDone').disabled=!!r.done||rvBusy||($('#rapidQC').classList.contains('on')&&$('#requireRatings').checked&&qcChoices.some(([k])=>!r[k]))
 $('#rvDone').textContent=r.done?'✓ Done':'Done'
 $('#rvLock').textContent=locked?'✓ Locked · Double-click to edit':r.done?'Editing · Change to reopen':''
 $('#rvLock').hidden=!r.done
 for(const el of document.querySelectorAll('#qcFields button,#rvNote,#gradeBar [data-grade],#rvLo,#rvHi,#rvAuto'))el.disabled=!!locked
 $('#rvSlab').classList.toggle('locked',!!locked)
 for(const b of document.querySelectorAll('#qcFields button'))b.setAttribute('aria-pressed',r[b.dataset.key]===b.value)
 $('#oldIce').hidden=r.ice!=='Mild'
}
for(const [key,label,options] of qcChoices){
 const row=document.createElement('div'),title=document.createElement('div')
 title.textContent=label;row.append(title)
 if(key==='thicknessRating'){const size=document.createElement('span');size.id='qcThickness';title.append(size)}
 for(const value of options){
  const b=document.createElement('button')
  b.value=value;b.dataset.key=key;b.textContent=value;b.title=label+' · '+value
  b.onclick=()=>{
   if(lockedReview())return
   const r=reviewNow()
   Runtime.toggleRating(r,key,value);changeReview();syncReviewLock()
  }
  row.append(b)
 }
 $('#qcFields').append(row)
}
$('#rvNote').oninput=e=>{
 if(lockedReview())return
 if((reviewNow().note||'')!==e.target.value){reviewNow().note=e.target.value;changeReview()}
}
function editCompleted(){
 if(!lockedReview())return
 editReview=reviewNow();syncReviewLock();drawReviewSlab()
}
$('#qcBody').ondblclick=$('#rvLock').ondblclick=editCompleted
$('#qcBox summary').ondblclick=()=>{$('#qcBox').open=true;editCompleted()}
$('#rvDone').onclick=e=>{
 if(e.detail>1||reviewNow().done||rvBusy)return
 reviewNow().done=true;syncRecord(tomos[browsing]);flushRecords().catch(err=>$('#rvStatus').textContent=err.message);editReview=null;touchProject();syncReviewLock()
 if(rapidMode.classList.contains('on')){if($('#autoNext').checked)rapidNext(1);return}
 const list=chosenViews(),i=list.indexOf(browsing)
 if(i>=0&&i+1<list.length)showXY(list[i+1])
}
function reviewGrade(...args){return features.review.reviewGrade(...args)}
for(const b of document.querySelectorAll('#gradeBar [data-grade]'))b.onclick=()=>{
 if(lockedReview())return
 const r=reviewNow();Runtime.toggleRating(r,'grade',b.textContent)
 changeReview();reviewGrade()
}
function galleryQC(...args){return features.review.galleryQC(...args)}

function freshPose(...args){return features.review.freshPose(...args)}
function reviewOf(...args){return features.review.reviewOf(...args)}
const reviewNow=()=>reviewOf(tomos[browsing])
let rvFrame=null,rvDrag=null,rvBusy=false
const rvRound=n=>+n.toFixed(3)
function reviewInit(t){
 rapidIndex=-1;rapidHighlight()
 const r=reviewOf(t)
 editReview=null
 $('#rvTags').value=(t.tags||[]).join(', ')
 $('#rvNote').value=r.note||''
 initReviewImage()
 $('#rvContrast').value=r.contrast??1
 $('#rvStatus').textContent=''
 reviewGrade()
 if(!t.qProfile&&!t.stack.remote)t.qProfile=t.stack.rawProfile||reviewProfile(t.stack)
 if(t.stack.remote)prepareSide(t)
 if(!r.slab)autoSlab(t)
 if(!t.qProfile){$('#rvLo').value=$('#rvHi').value=''}
 drawReviewSlab();rvList();alignHint()
}
function rvRender(s){
 const t=tomos[browsing],pose=reviewNow().pose,[w,h,d]=s.shape
 const r=reviewNow()
 $('#rvPin').setAttribute('aria-pressed',!!r.pin)
 const [u,v,n]=sliceBasis(pose.angles)
 let min=0,max=0
 for(let i=0;i<3;i++){
  const a=-pose.pivot[i]*n[i],b=(s.shape[i]-1-pose.pivot[i])*n[i]
  min+=Math.min(a,b);max+=Math.max(a,b)
 }
 pose.offset=clamp(pose.offset,min,max)
 depthBar.min=0;depthBar.max=max-min;depthBar.dataset.origin=min;depthBar.step=.01;depthBar.value=pose.offset-min
 const center=pose.pivot.map((a,i)=>a+pose.offset*n[i]+pose.pan[0]*u[i]+pose.pan[1]*v[i])
 const stage=$('#reviewStage'),width=Math.max(1,Math.min(stage.clientWidth,stage.clientHeight*w/h))
 const scale=Math.min(pose.zoom,quality()==="Original"?1:Math.max(1,width*devicePixelRatio)/w,1800/Math.max(w,h))
 const W=Math.max(1,Math.round(w*scale)),H=Math.max(1,Math.round(h*scale))
 const fx=w/W/pose.zoom,fy=h/H/pose.zoom,cx=W/2-.5+(w%2?0:.5/fx),cy=H/2-.5-(h%2?0:.5/fy)
 const point=(x,y)=>center.map((a,i)=>a+(x-cx)*fx*u[i]+(cy-y)*fy*v[i])
 rvFrame={point,center,u,v,n,fx,fy,cx,cy,W,H}
 for(const c of [viewXY,$('#rvMarks')]){
  c.width=W;c.height=H;c.style.width=width+'px';c.style.height=width*h/w+'px'
 }
 const g=viewXY.getContext('2d'),image=g.createImageData(W,H),data=image.data
 const raw=new Float32Array(W*H),high=reviewTone().high
 const sourceQuality=quality(),full=sourceQuality==="Preview"?s.full:localDensity(t),[sx,sy,sz]=full?full.stride:[1,s.w,s.w*s.h]
 const sample=full?i=>(voxel(full,i)-s.lo)*s.gain:i=>s.data[i]
 const dx=u[0]*fx,dy=u[1]*fx,dz=u[2]*fx
 const count=pose.img||1
 const native=!full&&s.remote&&refineSection(s,rvFrame,count)
 qualityLabel(s,native)
 if(native)raw.set(native)
 else if((s.remote||quality()==="Original")&&!full)raw.fill(NaN)
 else for(let y=0,k=0;y<H;y++){
  let [X,Y,Z]=point(0,y)
  for(let x=0;x<W;x++,X+=dx,Y+=dy,Z+=dz,k+=4){
   data[k+3]=255
   let total=0,sum=0
   for(let l=0;l<count;l++){
    const t=l-(count-1)/2,px=X+n[0]*t,py=Y+n[1]*t,pz=Z+n[2]*t
    if(full&&(sourceQuality==="Original"||full!==s.full)){const val=triDensity(full,px,py,pz);if(Number.isFinite(val)){sum+=(val-s.lo)*s.gain;total++}continue}
    if(px<-.5||py<-.5||pz<-.5||px>=w-.5||py>=h-.5||pz>=d-.5)continue
    const a=clamp((px+.5)*s.w/w-.5,0,s.w-1),b=clamp((py+.5)*s.h/h-.5,0,s.h-1),c=clamp(pz,0,d-1)
    const i=Math.round(a),j=Math.round(b),z=Math.round(c),base=i*sx+j*sy+z*sz
    const mid=sample(base)
    if(!Number.isFinite(mid))continue
    let gray=mid
    if(high){
     if(i!==a)gray+=reviewCurve(i?sample(base-sx):mid,mid,i+1<s.w?sample(base+sx):mid,a-i)
     if(j!==b)gray+=reviewCurve(j?sample(base-sy):mid,mid,j+1<s.h?sample(base+sy):mid,b-j)
     if(z!==c)gray+=reviewCurve(z?sample(base-sz):mid,mid,z+1<d?sample(base+sz):mid,c-z)
    }
    sum+=gray;total++
   }
   raw[k>>2]=total?sum/total:NaN
  }
 }
 reviewPixels(raw,image)
 const overlay=$('#rvMarks').getContext('2d')
 fitMarkers(true,overlay,p=>[cx+.5+qdot(qminus(p,center),u)/fx,cy+.5-qdot(qminus(p,center),v)/fy])
 s.position=center.map((a,i)=>clamp(Math.round(a),0,s.shape[i]-1))
 $('#galleryPlane').textContent='Slicer · Z '+rvRound(center[2])+' · '+rvRound(pose.zoom)+'×'+(native?' · Stream':full?' · Local':quality()==='Original'?' · Waiting':' · Preview')
 $('#rvRead').textContent='XYZ '+center.map(rvRound).join(' / ')+' · Img '+(pose.img||1)

 for(const [i,row] of [...$('#rvAxes').children].entries()){
  for(const el of row.querySelectorAll('input')){
   el.min=i===3?min:-180;el.max=i===3?max:180
   if(el.type==='range'||document.activeElement!==el)el.value=rvRound(i===3?pose.offset:pose.angles[i])
  }
 }
 focusReviewAxis(rvAxis)
}
let rvRotateOn=false
$('#rvRotate').onclick=()=>{
 rvRotateOn=!rvRotateOn
 $('#rvRotate').classList.toggle('on',rvRotateOn)
 $('#rvRotate').setAttribute('aria-pressed',rvRotateOn)
 alignHint()
}
$('#rvReset').onclick=()=>{
 const s=tomos[browsing].stack;s.position=s.shape.map(n=>n>>1)
 reviewNow().pin=false;reviewNow().cursorXYZ=null;reviewNow().pose=freshPose(s);chooseView(4)
}
function rvWheel(e){
 const p=reviewNow().pose,d=Math.sign(e.deltaY)
 if(e.ctrlKey||e.metaKey)p.zoom=clamp(p.zoom*2**(-d/4),.25,32)
 else p.offset+=d*(e.shiftKey?.1:1)
 queueView()
}
function rvDown(e){
 if(viewMode!==4||!rvFrame)return
 const r=viewXY.getBoundingClientRect()
 if((pointFit||e.ctrlKey||e.metaKey)&&e.button===0){
  const p=rvFrame.point((e.clientX-r.left)*viewXY.width/r.width-.5,(e.clientY-r.top)*viewXY.height/r.height-.5)
  if(pointFit)fitPick(true,p,reviewNow().pose.angles)
  else if(p.every((a,i)=>a>=-.5&&a<tomos[browsing].stack.shape[i]-.5)){
   const pose=reviewNow().pose
   if(reviewNow().pin)placeReviewPoint(p)
   else pose.pan=[rvFrame.u,rvFrame.v].map((axis,i)=>pose.pan[i]+qdot(axis,qminus(p,rvFrame.center)))
   queueView();$('#rvBookmark').click()
  }
  return
 }
 viewXY.setPointerCapture(e.pointerId)
 rvDrag={x:e.clientX,y:e.clientY,mode:!rvRotateOn||e.button===1||e.shiftKey?'pan':e.button===2?'roll':'turn'}
}
function rvMove(e){
 if(!rvDrag||!viewXY.hasPointerCapture(e.pointerId))return
 const p=reviewNow().pose,dx=e.clientX-rvDrag.x,dy=e.clientY-rvDrag.y
 rvDrag.x=e.clientX;rvDrag.y=e.clientY
 if(rvDrag.mode==='pan'){
  if(reviewNow().pin)return
  const f=rvFrame.fx*viewXY.width/viewXY.clientWidth
  p.pan[0]-=dx*f;p.pan[1]+=dy*f
 }else{
  const delta=rvDrag.mode==='roll'?[0,0,-dx]:[dy,dx,0]
  p.angles=p.angles.map((n,i)=>(n+delta[i]*.35+540)%360-180)
 }
 queueView()
}
viewXY.oncontextmenu=e=>e.preventDefault()
function reviewProfile(s){
 const [w,h,d]=s.shape
 if(d<3)return null
 const v=s.full,[sx,sy,sz]=v?v.stride:[1,s.w,s.w*s.h]
 return densityProfile([0,0,0],s.shape,(x,y,z)=>v?voxel(v,x*sx+y*sy+z*sz):s.data[Math.floor((x+.5)*s.w/w)+s.w*Math.floor((y+.5)*s.h/h)+z*sz])
}
function autoSlab(t){return features.review.autoSlab(t,slabMargin)}
function slabText(...args){return features.review.slabText(...args)}
function drawReviewSlab(){
 const t=tomos[browsing],p=t.qProfile,r=reviewOf(t),c=$('#rvChart'),g=c.getContext('2d')
 slabMini();drawVolumeGuides();g.clearRect(0,0,c.width,c.height)
 $('#qcThickness').textContent=$('#rvThickness').textContent=slabText(t)
 $('#rvLo').disabled=$('#rvHi').disabled=!p||!!lockedReview()
 if(!p)return
 const [a,b]=r.slab.cuts,k=c.width/p.hi
 $('#rvLo').value=a;$('#rvHi').value=b-1
 $('#rvLo').max=b-1;$('#rvHi').min=a;$('#rvHi').max=p.hi-1
 g.fillStyle='#56bfb632';g.fillRect(a*k,0,(b-a)*k,c.height)
 for(const arr of [p.mean,p.spread]){
  const l=Math.min(...arr),h=Math.max(...arr)
  g.beginPath();arr.forEach((v,i)=>g.lineTo((i+.5)*k,96-(v-l)*86/(h-l||1)))
  g.strokeStyle=arr===p.mean?'#76dace':'#9aafcf';g.lineWidth=2;g.stroke()
 }
 g.fillStyle='#ffb764'
 for(const x of [a,b])g.fillRect(x*k-2,0,4,c.height)
}
function setReviewCut(...args){features.review.setReviewCut(...args);syncSlabFromReview(tomos[browsing])}
function syncSlabFromReview(t){
 const slab=t?.review?.slab
 if(!slab)return
 const active=t===currentTomo, state=t.state
 const pr=active?profile:state?.profile
 if(!pr||pr.lo!==0||pr.hi!==t.stack?.shape[2]||(active?crop:state.crop))return
 pr.cuts=slab.cuts.slice();pr.manual=slab.method==='Manual'
 const range=active?zRange:state.zRange
 if(range&&range.scope===pr.scope){
  const edges=[pr.lo,...pr.cuts,pr.hi],i=range.index
  if(edges[i]>=edges[i+1]){
   if(active){slabIndex=-1;zRange=null}else{state.slabIndex=-1;state.zRange=null}
  }else{
   Object.assign(range,{cuts:pr.cuts.slice(),start:edges[i],end:edges[i+1],manual:pr.manual})
   const point=active?P:state.P
   point[2]=clamp(point[2],range.start,range.end-1)
  }
 }
 if(active){drawSlabs();render()}
}
$('#rvAuto').onclick=()=>{if(lockedReview())return;const prev=JSON.stringify(reviewNow().slab);autoSlab(tomos[browsing]);if(prev!==JSON.stringify(reviewNow().slab)){changeReview();syncSlabFromReview(tomos[browsing])}drawReviewSlab()}
$('#rvLo').onchange=e=>setReviewCut(0,e.target.valueAsNumber)
$('#rvHi').onchange=e=>setReviewCut(1,e.target.valueAsNumber+1)
let rvCut=null
function rvCutEvent(e){
 const slab=reviewNow().slab,c=e.currentTarget
 if(!slab)return
 const value=(c.id==='rvXZ'?1-e.offsetY/c.clientHeight:e.offsetX/c.clientWidth)*tomos[browsing].stack.shape[2]
 if(e.type==='pointerdown'){
  c.setPointerCapture(e.pointerId)
  rvCut=value<(slab.cuts[0]+slab.cuts[1])/2?0:1
 }
 if(c.hasPointerCapture(e.pointerId))setReviewCut(rvCut,value)
}
$('#rvXZ').onpointerdown=$('#rvXZ').onpointermove=rvCutEvent
$('#rvChart').onpointerdown=$('#rvChart').onpointermove=rvCutEvent

function rvState(...args){return features.review.rvState(...args)}
function rvTitle(...args){return features.review.rvTitle(...args)}
function rvAngles(...args){return features.review.rvAngles(...args)}
function rvRecall(m){
 if(m.image){reviewNow().image=structuredClone(m.image);initReviewImage()}
 const s=tomos[browsing].stack
 if(m.volumeSettings)reviewNow().volume=structuredClone(m.volumeSettings)
 if(m.mode!==4)reviewNow().magnification=m.zoom
 reviewNow().pose=structuredClone(m.pose);s.position=m.cursor.slice();s.angles=m.projection.slice()
 chooseView(m.mode)
}
function rvList(){
 const root=$('#rvMarksList'),r=reviewNow()
 root.replaceChildren()
 for(const item of [...r.marks,...r.shots]){
  const row=document.createElement('div'),jump=document.createElement('button'),name=document.createElement('input'),remove=document.createElement('button')
  row.className='line';name.value=item.name;name.maxLength=80;name.setAttribute('aria-label','Label')
  name.oninput=()=>item.name=name.value
  name.onkeydown=e=>{if(e.key==='Enter')name.blur()}
  jump.textContent=(item.png?'▣ ':'◆ ')+rvRound(item.meta.xyz[2]);jump.title=rvTitle(item.meta);jump.onclick=()=>rvRecall(item.meta)
  remove.textContent='×';remove.title='Remove from list'
  remove.onclick=()=>{
   const list=item.png?r.shots:r.marks,i=list.indexOf(item)
   list.splice(i,1);rvList()
   const undo=document.createElement('button');undo.textContent='Undo removal'
   undo.onclick=()=>{list.splice(i,0,item);rvList();undo.remove()}
   root.prepend(undo)
  }
  row.append(jump,name,remove)
  if(item.png){
   const pin=deskButton(item.cover?'★':'☆',()=>{const prior=item.cover;for(const x of r.shots)x.cover=false;item.cover=!prior;touchProject();rvList()})
   pin.title='Set as Gallery cover';row.append(pin)
  }
  root.append(row)
 }
}
function rvFlush(){
 if(viewFrame){cancelAnimationFrame(viewFrame);paintView()}
}
$('#rvBookmark').onclick=()=>{
 rvFlush()
 const r=reviewNow()
 r.marks.push({name:'Mark '+(r.marks.length+1),meta:rvState(tomos[browsing])})
 rvList();touchProject()
}
async function pngWithMeta(canvas,meta){
 const png=await pngBlob(canvas)
 const payload=new Blob(['iTXtTomoSpace\0\0\0\0\0',JSON.stringify(meta)])
 const number=x=>{const a=new DataView(new ArrayBuffer(4));a.setUint32(0,x);return a.buffer}
 return new Blob([png.slice(0,-12),number(payload.size-4),payload,number(await crc32(payload)),png.slice(-12)],{type:'image/png'})
}
function rvCapture(m){
 const c=document.createElement('canvas'),g=c.getContext('2d'),w=c.width=Math.max(960,viewXY.width),h=Math.round(viewXY.height*w/viewXY.width)
 const fs=Math.ceil(w/60),line=fs+7
 c.height=h+3*line+14
 g.fillStyle='#111922';g.fillRect(0,0,w,c.height)
 m.quality={mode:quality(),source:qualitySource,width:viewXY.width,height:viewXY.height}
 m.image=structuredClone(reviewTone())
 g.save();g.filter=viewXY.style.filter||'none';g.drawImage(viewXY,0,0,w,h);g.restore()
 if($('#rvScale').checked&&m.unitsPerPixel){
  const total=m.unitsPerPixel*viewXY.width,target=total*.24,step=10**Math.floor(Math.log10(target))
  const length=$('#rvLength').value===''?+([5,2,1].find(x=>x*step<=target)*step).toPrecision(5):$('#rvLength').valueAsNumber
  if(!(length>0&&length<=total*.88))throw Error('Bar too long or invalid · clear for Auto')
  const size=w*length/total,x=w-size-w*.04,y=h-w*.04
  m.scale={length,unit:m.unit,pixels:size}
  g.fillStyle='white';g.strokeStyle='black';g.lineWidth=4;g.font='bold '+(fs+4)+'px Arial';g.textAlign='right'
  g.strokeRect(x,y,size,6);g.fillRect(x,y,size,6)
  const label=length+' '+m.unit
  g.strokeText(label,x+size,y-9);g.fillText(label,x+size,y-9)
 }
 g.textAlign='left';g.font='600 '+fs+'px Consolas';g.fillStyle='#83e0d2'
 g.fillText('Tomo '+m.index+'    '+m.tomo,15,h+line,w-30)
 g.fillStyle='#edf3fb';g.fillText(rvTitle(m),15,h+2*line,w-30);g.fillText(rvAngles(m),15,h+3*line,w-30)
 m.outputImageSize=[w,h];return c
}
$('#rvShot').onclick=async()=>{
 if(rvBusy)return
 rvFlush()
 const t=tomos[browsing],r=reviewOf(t),status=$('#rvStatus')
 if((viewFrame&&t.stack.remote)|| (viewMode===3&&t.stack.remote&&!serverRay?.value)||!localDensity(t)&&viewMode!==3&&(t.stack.remote?!detailJob?.value:quality()==='Original')){
  status.textContent='Wait for source detail before saving a snapshot.'
  return
 }
 rvBusy=$('#rvShot').disabled=$('#rvDone').disabled=true
 try{
  const meta=rvState(t),c=rvCapture(meta)
  status.textContent='Encoding PNG…'
  const blob=await pngWithMeta(c,meta)
  const result=document.createElement('span')
  await saveSnapshot(blob,result,'PNG')
  r.shots.push({meta,name:result.textContent.split('/').at(-1).replace('Downloaded · ',''),include:true,png:new Uint8Array(await blob.arrayBuffer())})
  if(t===tomos[browsing]){rvList();status.textContent=result.textContent}
  touchProject()
 }catch(e){status.textContent=e.message}
 finally{rvBusy=$('#rvShot').disabled=false;if(browsing>=0)syncReviewLock()}
}
function qcText(...args){return features.review.qcText(...args)}
$('#rvExport').onclick=async()=>{
 $('#qcReceipt').textContent='Saving…'
 $('#rvExport').disabled=true
 try{
  const rows=tomos.map((t,i)=>{
   const r=t.review||{},z=startSpacing(t)?.[2],s=r.slab
   return {tags:t.tags,library:t.library,index:i+1,tomo:t.name,source:t.originalName,spacing:startSpacing(t),slab:s,thicknessNm:s&&s.method!=='Check'&&z>0?(s.cuts[1]-s.cuts[0])*z/10:null,
    done:!!r.done,grade:r.grade,thicknessRating:r.thicknessRating,alignment:r.quality,iceDamage:r.ice,decision:r.decision,note:r.note,bookmarks:r.marks,snapshots:r.shots?.map(({name,meta})=>({name,meta}))}
  })
  const blob=new Blob([JSON.stringify({format:'TomoSpace-QC-1',coordinates:'0-based XYZ voxel centers, cuts end exclusive',rows},null,2)],{type:'application/json'})
  let result
  if(serverActive()||chosen)result=saveReceipt('Summary',await saveLocal('Review.json',blob,'Summary'))
  else{downloadBlob('Review.json',blob);result='Browser download · Review.json'}
  $('#qcReceipt').textContent=$('#rvStatus').textContent=result
 }catch(e){$('#qcReceipt').textContent=$('#rvStatus').textContent=e.message}
 finally{$('#rvExport').disabled=false}
}
$('#rvSave').onclick=async()=>{
 if(projectBusy)return
 if(!projectField.value&&!appState.project.name)projectField.value='Review '+new Date().toISOString().slice(0,19).replace(/[T:]/g,'-')
 $('#projectReceipt').textContent=$('#rvStatus').textContent='Saving…'
 const ok=await projectTask(()=>writeProject(),true)
 if(!ok)$('#projectReceipt').textContent=$('#projectStatus').textContent
 $('#rvStatus').textContent=$('#projectStatus').textContent
}


let sumPageIndex=0,sumRevision=0,savingSummary=false
const summaryTools=$('#summaryTools')
const today=new Date()
$('#sumDate').value=new Date(+today-today.getTimezoneOffset()*60000).toISOString().slice(0,10)
function summaryRows(){
 const rows=$('#sumSource').value==='custom'?tomos.flatMap((t,i)=>(t.review?.shots||[]).map(shot=>({t,i,shot}))):tomos.map((t,i)=>({t,i,shot:t.review?.shots?.find(s=>s.summaryPick)})).filter(row=>row.t.cover||row.shot)
 const direction=[0,1,-1][$('#sumOrder').selectedIndex]
 if(direction)rows.sort((a,b)=>direction*a.t.name.localeCompare(b.t.name,undefined,{numeric:true}))
 return rows
}
function sumList(){
 const root=$('#summaryItems'),q=$('#sumFind').value.trim().toLowerCase()
 root.replaceChildren()
 const custom=$('#sumSource').value==='custom'
 $('#sumUnits').closest('details').hidden=custom
 $('#sumTip').textContent=custom?'PNG captures include their own scale bars.':'Choose a snapshot under any tomogram to replace its center slice.'
 for(const {i,t,shot} of summaryRows()){
  if(![t.name,shot?.name,t.review?.note].join(' ').toLowerCase().includes(q))continue
  const item=custom?shot:t
  const label=document.createElement('label'),check=document.createElement('input')
  check.type='checkbox';check.checked=item.include!==false
  check.onchange=()=>{item.include=check.checked;sumPageIndex=0;previewSummary()}
  label.append(check)
  if(shot){
   const img=document.createElement('img'),url=URL.createObjectURL(new Blob([shot.png],{type:'image/png'}))
   img.onload=img.onerror=()=>URL.revokeObjectURL(url);img.src=url;label.append(img)
  }
  label.append((i+1)+' · '+t.name+(shot?' · '+shot.name:''));label.title=shot?rvTitle(shot.meta):t.label||t.name;root.append(label)
  check.entry=item
  if(!custom&&t.review?.shots?.length){
   const select=document.createElement('select')
   select.className='summaryPick';select.setAttribute('aria-label','Image for '+t.name)
   select.add(new Option('Center slice',''))
   t.review.shots.forEach((s,n)=>select.add(new Option((n+1)+' · '+s.name,String(n))))
   select.value=shot?String(t.review.shots.indexOf(shot)):''
   select.onchange=()=>{
    t.review.shots.forEach((s,n)=>s.summaryPick=select.value===String(n))
    const index=sumConfig().rows.findIndex(row=>row.t===t)
    if(index>=0)sumPageIndex=Math.floor(index/Number($('#sumLayout').value))
    touchProject();const y=root.scrollTop;sumList();root.scrollTop=y;previewSummary()
   }
   root.append(select)
  }
 }
}
function sumConfig(){
 const rows=summaryRows().filter(r=>($('#sumSource').value==='custom'?r.shot:r.t).include!==false)
 return {rows,qc:$('#sumQC').checked,custom:$('#sumSource').value==='custom',title:$('#sumTitle').value.trim()||'Tomogram summary',date:$('#sumDate').value,
 notes:$('#sumNotes').value.trim(),meta:$('#sumMeta').checked,units:$('#sumUnits').value,
 length:$('#sumLength').valueAsNumber,left:$('#sumPos').selectedIndex===1,
 outline:!$('#sumStyle').selectedIndex,label:$('#sumLabel').checked,per:+$('#sumLayout').value}
}
function summaryInfo({t,i,shot},cfg){
 const qc=cfg.qc?qcText(t):''
 if(shot)return {shot,title:(i+1)+' · '+t.name+' · '+shot.name,caption:[rvTitle(shot.meta),rvAngles(shot.meta),qc].filter(Boolean).join(' · ')}
 const {shape,z}=t.cover
 const spacing=startSpacing(t)
 const x=spacing[0],known=Number.isFinite(x)&&x>0
 let unit=cfg.units,n=cfg.length
 if(unit==='auto'){
  unit=known?'nm':'px'
  const target=shape[0]*(known?x/10:1)*.22
  const base=10**Math.floor(Math.log10(target))
  n=[5,2,1].find(k=>k*base<=target)*base
  n=unit==='px'?Math.max(1,Math.round(n)):Number(n.toPrecision(5))
 }
 if(unit==='nm'&&!known)throw Error(t.name+' · Missing voxel size')
 const fraction=unit==='off'?0:n*(unit==='nm'?10/x:1)/shape[0]
 if(unit!=='off'&&(!Number.isFinite(fraction)||fraction<=0||fraction>.9))throw Error(t.name+' · Invalid bar length')
 const title=String(i+1).padStart(3,'0')+'   '+t.name
 const voxelText=spacing.map(a=>Number.isFinite(a)&&a>0?+a.toPrecision(5):'?').join(' × ')
 const meta=['XY · Z '+z]
 if(cfg.meta)meta.push(shape.join(' × ')+' vox',voxelText+' Å/vox')
 if(fraction)meta.push('Bar '+n+' '+unit)
 if(t.label&&tomos.some(o=>o!==t&&o.name===t.name))meta.push(t.label.split(/[\\/]/).slice(-2,-1).join(''))
 if(qc)meta.push(qc)
 return {title,caption:meta.join('   ·   '),fraction,label:n+' '+unit}
}
async function summaryCanvas(t,info,cfg){
 const bitmap=await createImageBitmap(info.shot?new Blob([info.shot.png],{type:'image/png'}):t.cover.blob)
 const canvas=document.createElement('canvas'),scale=Math.max(1,Math.min(900/bitmap.width,1800/Math.max(bitmap.width,bitmap.height)))
 const w=canvas.width=Math.round(bitmap.width*scale),h=canvas.height=Math.round(bitmap.height*scale)
 const g=canvas.getContext('2d')
 g.drawImage(bitmap,0,0,w,h);bitmap.close()
 if(info.fraction){
  const width=w*info.fraction,pad=Math.min(w*.045,h*.065),height=Math.max(1,Math.min(w*.009,h*.04))
  const left=cfg.left?pad:w-pad-width,top=h-pad-height
  g.fillStyle='#fff';g.strokeStyle='#000';g.lineWidth=Math.max(1,height*.52);g.lineJoin='round'
  if(cfg.outline)g.strokeRect(left,top,width,height)
  g.fillRect(left,top,width,height)
  if(cfg.label){
   g.font='600 '+Math.min(w*.037,h*.19)+'px Arial';g.textAlign='center'
   const half=g.measureText(info.label).width/2
   const x=clamp(left+width/2,pad+half,w-pad-half),y=top-height
   if(cfg.outline)g.strokeText(info.label,x,y)
   g.fillText(info.label,x,y)
  }
 }
 return canvas
}
function summarySub(cfg,page){
 return [cfg.date,cfg.notes,cfg.rows.length+(cfg.custom?' snapshots':' tomograms'),'Page '+(page+1)+' / '+Math.ceil(cfg.rows.length/cfg.per)].filter(Boolean).join('   ·   ')
}
async function previewSummary(){
 const rev=++sumRevision,cfg=sumConfig(),count=cfg.rows.length,pages=Math.ceil(count/cfg.per)
 sumPageIndex=clamp(sumPageIndex,0,Math.max(0,pages-1))
 const start=sumPageIndex*cfg.per,grid=$('#sumCards')
 $('#sumHeading').textContent=cfg.title;$('#sumSubtitle').textContent=count?summarySub(cfg,sumPageIndex):''
 $('#sumPageNumber').textContent=(count?sumPageIndex+1:0)+' / '+pages
 $('#sumCount').textContent=count+' selected'
 $('#sumPrev').disabled=sumPageIndex===0;$('#sumNext').disabled=sumPageIndex>=pages-1
 $('#sumExport').disabled=true
 const omitted=tomos.filter(t=>!t.cover).length
 $('#sumStatus').textContent=cfg.custom&&!count?'Select PNGs captured in View':omitted?omitted+' unavailable':''
 grid.style.gridTemplateColumns=cfg.per===4?'1fr 1fr':'1fr'
 grid.style.setProperty('--cap',cfg.per===1?'640px':'306px')
 grid.replaceChildren()
 try{
  const infos=cfg.rows.map(row=>summaryInfo(row,cfg))
  for(let i=start;i<Math.min(count,start+cfg.per);i++){
   const info=infos[i],canvas=await summaryCanvas(cfg.rows[i].t,info,cfg)
   if(rev!==sumRevision)return
   const box=document.createElement('figure'),name=document.createElement('strong'),caption=document.createElement('figcaption')
   name.textContent=info.title;caption.textContent=info.caption
   box.append(canvas,name,caption);grid.append(box)
  }
  if(rev===sumRevision)$('#sumExport').disabled=!count||savingSummary
 }catch(err){if(rev===sumRevision)$('#sumStatus').textContent=err.message}
}
$('#summaryTab').onclick=async()=>{
 if(savingSummary||opening)return
 if(!$('#startPage').hidden&&!await confirmStart())return
 galleryMode(-1);gridXY.hidden=true
 $('#galleryTab').classList.remove('on');$('#summaryTab').classList.add('on')
 $('#gallerySelect').hidden=true;$('#summaryWorkspace').hidden=$('#summaryFooter').hidden=false
 sumPageIndex=0;sumList();previewSummary()
}
$('#sumPrev').onclick=()=>{sumPageIndex--;previewSummary()}
$('#sumNext').onclick=()=>{sumPageIndex++;previewSummary()}
$('#sumAll').onclick=$('#sumNone').onclick=e=>{
 for(const box of document.querySelectorAll('#summaryItems input'))box.entry.include=box.checked=e.target.id==='sumAll'
 sumPageIndex=0;previewSummary()
}
summaryTools.oninput=e=>{
 if(e.target.id==='sumFind'){sumList();return}
 if(e.target.closest('#summaryItems'))return
 if(['sumSource','sumOrder'].includes(e.target.id))sumList()
 $('#sumLength').disabled=['auto','off'].includes($('#sumUnits').value)
 sumPageIndex=0;previewSummary()
}
