function addLayer(){
 if(layers.length>=32)return
 const prev=activeLayer,layer={name:'Selection '+String(layers.reduce((n,l)=>Math.max(l.serial||0,n),0)+1).padStart(3,'0'),color:paintColors[layers.length%5],strokes:[]}
 layer.serial=Number(layer.name.split(' ')[1])
 layer.group=selectionPath
 layers.push(layer);activeLayer=layer
 $('#paintTint').checked=true
 $('#layerGroup').open=true
 paintChange(()=>{layers.splice(layers.indexOf(layer),1);activeLayer=prev;if(!layers.length)painting=false})
}
function paintMode(on){
 if(on&&(pending||draw||modOn||oblique.on||!volume))return
 painting=on
 if(on){
  measuring=false;ruler=null;listSelectionActive=false
  layout3[layoutMode()]=false
  $('#renderStyle').value='volume'
  if($('#paintMode').value==='Off')$('#paintMode').value='Highlight'
  if(!activeLayer)addLayer()

  
 }
 render()
}
function paintSize(id,max){
 return clamp(Math.round(+$('#'+id).value)||1,1,max)
}
function syncPaint(){
 if(measuring||modOn||draw||pending||oblique.on)painting=false
 segTools()
 $('#spatialPanel').hidden=!volume||modOn||oblique.on
 $('#paintOn').classList.toggle('on',painting)
 $('#paintOn').textContent=painting?'Done · Esc':'Paint'
 $('#paintOn').disabled=$('#addLayer').disabled=draw||pending
 $('#addLayer').disabled||=layers.length>=32
 $('#rightAdd').disabled=$('#addLayer').disabled
 if(document.activeElement!==$('#layerFolder'))$('#layerFolder').value=activeLayer?.group||''
 $('#paintExport').disabled=exporting||writing||!displaySelection()?.strokes.length
 $('#undoPaint').disabled=!paintUndo.length
 $('#paintFade').disabled=$('#paintMode').value!=='Highlight'
 $('#paintRadius').disabled=['Lasso','Polygon'].includes($('#paintShape').value)
 $('#paintDepth').disabled=$('#paintIntersect').checked
 if(!painting)polygonDraft=null
 const k=imageView.a[2],d=paintSize('paintDepth',D[k])
 $('#paintUnits').textContent=planeName(imageView)+' · '+axes[k]+($('#paintIntersect').checked?' · through crop':' depth '+d+' vox · '+distance(d,k)+' nm')
 $('#paintTip').textContent=$('#paintShape').value==='Polygon'?'Click vertices. Enter or double-click closes. Esc cancels.':'Drag to paint. Shift + wheel adjusts radius. Esc finishes.'
}
function revertPaint(){
 const action=paintUndo.pop()
 if(action){action.undo();paintChange()}
}
$('#paintOn').onclick=()=>paintMode(!painting)
$('#addLayer').onclick=()=>{addLayer();paintMode(true)}
$('#rightAdd').onclick=()=>$('#addLayer').click()
$('#layerFolder').onchange=e=>{
 if(!activeLayer)return
 const layer=activeLayer,old=layer.group
 layer.group=selectionPath=validFolder(e.target.value.trim())?e.target.value.trim():'Common'
 paintChange(()=>layer.group=old)
}
$('#layerFolder').onkeydown=e=>{
 e.stopPropagation()
 if(e.key==='Escape')e.target.value=activeLayer?.group||''
 if(e.key==='Enter'||e.key==='Escape')e.target.blur()
}
$('#undoPaint').onclick=revertPaint
$('#eraseOn').onclick=e=>{e.currentTarget.classList.toggle('on');if(!painting)paintMode(true)}
for(const id of ['paintTint','paintHist','paintGate','paintMode','paintShape','paintRadius','paintDepth'])$('#'+id).onchange=render
$('#paintFade').oninput=render
$('#dimOutside').oninput=render
$('#paintIntersect').onchange=()=>{polygonDraft=null;render()}
$('#paintShape').onchange=()=>{polygonDraft=null;render()}
function drawPolygon(v){
 const draft=polygonDraft
 if(!draft||draft.view!==v||draft.center!==P[v.a[2]])return
 const {g,transform:{x,y}}=v
 g.save();g.lineWidth=2;g.strokeStyle=draft.erase?'#fd6584':draft.layer.color;g.fillStyle=g.strokeStyle
 g.beginPath()
 for(const [a,b] of draft.points)g.lineTo(x(a),y(b))
 g.stroke()
 for(const [a,b] of draft.points)g.fillRect(x(a)-3,y(b)-3,6,6)
 g.restore()
}
function acceptPolygon(){
 const draft=polygonDraft
 if(!draft||draft.points.length<3)return
 polygonDraft=null;drag=draft
 finishPaint({type:'pointerup'},draft.view)
}
function startPaint(e,v){
 if(ball){startRing(e,v);return}
 if(segActive&&(segBusy||segPreview||segPeek))return
 hideBrush()
 if(segActive){$('#paintDepth').value=1;$('#paintIntersect').checked=false}
 const p=measurePoint(e,v,false)
 if(!p||!activeLayer)return
 
 e.preventDefault()
 const [i,j,k]=v.a,[l,u]=viewBox(),d=paintSize('paintDepth',D[k])
 const low=P[k]-Math.floor(d/2)
 drag={id:e.pointerId,paint:true,points:[p],a:v.a,kind:$('#paintShape').value,
  erase:e.altKey||$('#eraseOn').classList.contains('on'),radius:paintSize('paintRadius',512),
  low:Math.max(l[k],low),high:Math.min(u[k],low+d),center:P[k],depth:d,layer:activeLayer,
  intersect:$('#paintIntersect').checked,clip:copy([l,u])}
 if(drag.intersect){drag.low=l[k];drag.high=u[k]}
 if(drag.kind==='Polygon'){
  if(!polygonDraft||polygonDraft.view!==v||polygonDraft.center!==P[k]||polygonDraft.layer!==activeLayer||
    JSON.stringify(polygonDraft.clip)!==JSON.stringify([l,u])){
   polygonDraft=drag;polygonDraft.view=v
  }else polygonDraft.points.push(p)
  drag=null;v.c.focus();render()
  return
 }
 v.c.setPointerCapture(e.pointerId);previewStroke(e,v)
}
function strokePath(g,s){
 g.beginPath()
 if(s.kind==='Sphere'||s.points.length===1){
  g.arc(...s.points[0],s.radius,0,2*Math.PI);g.fill()
 }else{
  for(const p of s.points)g.lineTo(...p)
  if(s.kind==='Lasso'||s.kind==='Polygon'){g.closePath();g.fill('evenodd')}
  else{g.lineCap=g.lineJoin='round';g.lineWidth=2*s.radius;g.stroke()}
 }
}
function previewStroke(e,v){
 const p=measurePoint(e,v,true),s=drag
 if(Math.hypot(...p.map((n,i)=>n-s.points.at(-1)[i]))>.15){
  if(s.kind==='Sphere')s.radius=Math.max(1,Math.hypot(...p.map((n,i)=>n-s.points[0][i])))
  else s.points.push(p)
 }
 const {g,c,transform:{x,y,s:zoom}}=v
 g.clearRect(0,0,c.width,c.height);g.save();slice(v,c.width,c.height);modelOverlay(v);barOnScreen(v)
 g.translate(x(0),y(0));g.scale(zoom,-zoom)
 g.fillStyle=g.strokeStyle=s.erase?'#fd6584':s.layer.color;g.globalAlpha=.62
 strokePath(g,s);g.restore()
}
function finishPaint(e,v){
 const s=drag
 if(e.type==='pointerup'&&s.kind!=='Polygon')previewStroke(e,v)
 drag=null
 if(e.type!=='pointerup'||(s.kind==='Lasso'&&s.points.length<3)){render();return}
 const [l,u]=s.clip,[i,j,k]=s.a,lo=l.slice(),hi=u.slice()
 lo[k]=s.low;hi[k]=s.high
 for(const [n,axis] of [i,j].entries()){
  let a=Infinity,b=-Infinity
  for(const p of s.points){a=Math.min(p[n],a);b=Math.max(p[n],b)}
  const r=['Lasso','Polygon'].includes(s.kind)?0:s.radius
  lo[axis]=Math.max(l[axis],Math.floor(a-r));hi[axis]=Math.min(u[axis],Math.ceil(b+r))
 }
 const canvas=document.createElement('canvas'),w=canvas.width=hi[i]-lo[i],h=canvas.height=hi[j]-lo[j]
 if(!w||!h){render();return}
 const g=canvas.getContext('2d');g.translate(-lo[i],-lo[j]);strokePath(g,s)
 const data=g.getImageData(0,0,w,h).data,bits=new Uint8Array(Math.ceil(w*h/8))
 for(let n=0;n<w*h;n++)if(data[n*4+3]>=128)bits[n>>3]|=1<<(n&7)
 const layer=s.layer
 layer.strokes.push({kind:s.kind,a:s.a,lo,hi,bits,w,erase:s.erase,center:s.center,depth:s.depth,intersect:s.intersect,clip:s.clip,
  sphere:s.kind==='Sphere'&&!s.intersect?s.points[0]:null,radius:s.radius})
 paintChange(()=>layer.strokes.pop())
}
function selectionGrid(lo,hi,size,layer=displaySelection()){
 const [w,h,d]=size,N=w*h*d,stride=[1,w,w*h],out=new Uint8Array(N)
 const coord=size.map((n,i)=>Int32Array.from({length:n},(_,j)=>lo[i]+Math.floor((j+.5)*(hi[i]-lo[i])/n)))
 const edge=(axis,x)=>clamp(Math.ceil((x-lo[axis])*size[axis]/(hi[axis]-lo[axis])-.5),0,size[axis])
 const tmp=out
 if(layer?.strokes.length||segPreview&&segPreview.m===layer){
  const strokes=segPreview?.m===layer?[...layer.strokes,...segPreview.out]:layer.strokes
  for(const s of strokes){
   const [i,j,k]=s.a,a=s.lo.map((x,t)=>edge(t,x)),b=s.hi.map((x,t)=>edge(t,x))
   // Intersection only trims inside the current crop and leaves other regions intact.
   if(s.intersect&&!s.erase){
    const start=s.clip[0].map((x,t)=>edge(t,x)),end=s.clip[1].map((x,t)=>edge(t,x))
    for(let y=start[j];y<end[j];y++)for(let x=start[i];x<end[i];x++){
     const n=(coord[j][y]-s.lo[j])*s.w+coord[i][x]-s.lo[i]
     if(x>=a[i]&&x<b[i]&&y>=a[j]&&y<b[j]&&(s.bits[n>>3]&(1<<(n&7))))continue
     const offset=x*stride[i]+y*stride[j]
     for(let z=start[k];z<end[k];z++)tmp[offset+z*stride[k]]=0
    }
    continue
   }
   if(a.some((x,t)=>x>=b[t]))continue
   for(let y=a[j];y<b[j];y++)for(let x=a[i];x<b[i];x++){
    const X=coord[i][x],Y=coord[j][y],n=(Y-s.lo[j])*s.w+X-s.lo[i]
    if(!(s.bits[n>>3]&(1<<(n&7))))continue
    const offset=x*stride[i]+y*stride[j]
    const r2=s.sphere?((X+.5-s.sphere[0])**2+(Y+.5-s.sphere[1])**2)/s.radius**2:0
    for(let z=a[k];z<b[k];z++){
     if(s.sphere&&r2+((coord[k][z]-s.center)/(s.depth/2))**2>1)continue
     tmp[offset+z*stride[k]]=s.erase?0:1
    }
   }
  }

 }
 return out
}
function selectionSlice(v){
 const [i,j,k]=v.a,[l,u]=viewBox(),lo=l.slice(),hi=u.slice()
 lo[k]=P[k];hi[k]=P[k]+1
 const key=[paintRevision,segActive,$('#segOutline').checked,$('#segOpacity').value,$('#dimOutside').value,...lo,...hi].join()
 if(v.paintCache?.key===key)return v.paintCache
 const size=hi.map((n,t)=>n-lo[t]),labels=selectionGrid(lo,hi,size)
 const canvas=document.createElement('canvas'),w=canvas.width=size[i],h=canvas.height=size[j]
 const g=canvas.getContext('2d'),im=g.createImageData(w,h),colors=[parseInt(displaySelection().color.slice(1),16)]
 const darkness=Math.round(255*(1-$('#dimOutside').value/100))
 const outline=segActive&&$('#segOutline').checked,opacity=segActive?Math.round(255*$('#segOpacity').value/100):60
 for(let n=0;n<labels.length;n++){
  const p=4*((h-1-Math.floor(n/w))*w+n%w)
  if(!labels[n]){im.data[p+3]=darkness;continue}
  if(outline&&n%w&&n%w!==w-1&&labels[n-1]&&labels[n+1]&&labels[n-w]&&labels[n+w])continue
  const c=colors[labels[n]-1]
  im.data[p]=c>>16;im.data[p+1]=(c>>8)&255;im.data[p+2]=c&255;im.data[p+3]=opacity
 }
 g.putImageData(im,0,0)
 return v.paintCache={key,canvas,labels}
}
function selectionHistogram(v,section){
 const cache=selectionSlice(v)
 if(cache.stats)return cache.stats
 const [i,j]=v.a,[l,u]=viewBox(),w=u[i]-l[i],h=u[j]-l[j]
 const raw=new Float32Array(section.raw.length).fill(NaN)
 for(let n=0;n<cache.labels.length;n++)if(cache.labels[n]){
  const index=(D[j]-1-l[j]-Math.floor(n/w))*D[i]+l[i]+n%w
  raw[index]=section.raw[index]
 }
 return cache.stats=sliceStats({a:v.a,raw})
}

async function exportPaint(segment=false){
 if(!volume||exporting||writing||segPreview||segBusy)return
 const status=segment?$('#segMsg'):$('#paintStatus'),src=volume,[w,h,d]=D,plane=w*h
 const version=paintRevision
 exporting=true;updatePanel()
 try{
  const info=cropInfo(src,full,'selection')
  const hdr=new DataView(new ArrayBuffer(1024)),bytes=new Uint8Array(hdr.buffer)
  const int=(k,x)=>hdr.setInt32(4*k,x,true),flt=(k,x)=>hdr.setFloat32(4*k,x,true)
  for(let i=0;i<3;i++){
   int(i,D[i]);int(7+i,D[i]);flt(10+i,D[i]*info.voxelSizeAngstrom[i]);flt(13+i,90)
   int(16+i,i+1);flt(49+i,info.originAngstrom[i])
  }
  int(22,1);int(27,20140);bytes.set([77,65,80,32,68,68],208)
  const step=Math.max(1,Math.floor(4194304/plane)),parts=[]
  let count=0
  for(let z=0;z<d;z+=step){
   status.textContent='Building mask · '+Math.floor(100*z/d)+'%'
   await new Promise(resolve=>setTimeout(resolve,0))
   if(version!==paintRevision||volume!==src)throw Error('Selection changed. Export again.')
   const end=Math.min(d,z+step)
   const chunk=selectionGrid([0,0,z],[w,h,end],[w,h,end-z])
   for(let n=0;n<chunk.length;n++)if(chunk[n]){chunk[n]=1;count++}
   parts.push(new Blob([chunk]))
  }
  const mean=count/(plane*d)
  flt(19,mean===1?1:0);flt(20,count?1:0);flt(21,mean);flt(54,Math.sqrt(mean*(1-mean)))
  const label=activeLayer.name.replace(/[<>:"/\\|?*]/g,'_').slice(0,48)
  const name=modelStem()+(segment?'_'+label+'_mask':'_selection')+'.mrc',blob=new Blob([hdr.buffer,...parts])
  if(chosen||serverActive())status.textContent='Saved · Selection/'+await saveLocal(name,blob,'Selection')
  else{downloadBlob(name,blob);status.textContent=name}
  if(segment)status.textContent+=' · '+count+' vox · '+Number((count*metric().reduce((a,b)=>a*b,1)/1000).toPrecision(6))+' nm³'
 }catch(e){status.textContent=e.message}
 finally{exporting=false;updatePanel();syncPaint()}
}
$('#paintExport').onclick=()=>exportPaint()

// All 3D endpoints are expressed in parent grid-edge coordinates (+.5 at voxel centers).
function depthPoint(v,e){
 const hit=v.sampleAt?v.sampleAt(e.offsetX,e.offsetY):pickPlane(v,e.offsetX,e.offsetY)
 const [lo,hi]=viewBox()
 if(!hit||hit.some((a,i)=>a<lo[i]||a>=hi[i]))return null
 return hit.map(a=>a+.5)
}
function measure3D(v,e){
 e.preventDefault()
 const p=depthPoint(v,e)
 if(!p){v.s.textContent='No visible sample';return}
 P=p.map(Math.floor)
 if(ruler?.space&&ruler.waiting){
  ruler.end=p;ruler.location=P.slice();ruler.waiting=false;commitMeasure()
 }else{
  ruler={v,folder,checked:false,space:true,start:p,end:p.slice(),location:P.slice(),box:false,
   waiting:true,region:crop?copy(R):null,bounds:copy(viewBox()),thickness:+$('#depth').value,mode:$('#mode').value}
  render()
 }
}
function projectMeasure(v){
 const {g,c}=v,m=ruler,[l,u]=viewBox()
 const point=([a,b])=>{
  const [i,j,k]=m.v.a,p=[]
  p[i]=a;p[j]=b;p[k]=m.depth+.5
  return p
 }
 const endpoints=m.space?[m.start,m.end]:[point(m.start),point(m.end)]
 if(endpoints.some(p=>p.some((x,i)=>x<l[i]||x>u[i])))return
 const project=p=>v.a?[v.transform.x(p[v.a[0]]),v.transform.y(p[v.a[1]])]:v.project(p)
 const [a,b]=endpoints.map(project),k=v.a?.[2]
 const on=p=>!v.a||Math.floor(p[k])===P[k]
 const caption=(m.space?'3D · ':'')+measureText(m)
 v.readout=caption
 g.save();g.strokeStyle='#fa83ed';g.lineWidth=2;g.shadowColor='#2e1631';g.shadowBlur=3
 if(m.box){
  const [x,y]=m.start,[X,Y]=m.end
  g.beginPath()
  for(const q of (m.sliceFrame?sliceCorners(m):[[x,y],[x,Y],[X,Y],[X,y]].map(point)))g.lineTo(...project(q))
  g.closePath();g.stroke()
 }
 if(m.box||m.waiting||!endpoints.every(on))g.setLineDash([5,4])
 g.beginPath();g.moveTo(...a);g.lineTo(...b);g.stroke();g.setLineDash([])
 function dot(p,fill,r){
  const [x,y]=project(p)
  g.beginPath();g.arc(x,y,r,0,2*Math.PI);g.fillStyle=fill?'#ffaff5':'#27182b';g.fill();g.stroke()
 }
 for(const p of endpoints)dot(p,on(p),4)
 if(v.a&&m.start[k]!==m.end[k]){
  const t=(P[k]+.5-m.start[k])/(m.end[k]-m.start[k])
  if(t>0&&t<1)dot(m.start.map((n,i)=>n+t*(m.end[i]-n)),true,3)
 }
 g.font='bold 12px Consolas,monospace';g.shadowBlur=0
 const width=Math.min(c.width-6,g.measureText(caption).width+12)
 const x=clamp((a[0]+b[0]-width)/2,3,c.width-width-3),y=clamp((a[1]+b[1])/2-27,3,c.height-23)
 g.fillStyle='#28152cf5';g.fillRect(x,y,width,20);g.fillStyle='#ffb0f4';g.fillText(caption,x+6,y+14,width-12)
 g.restore()
}
