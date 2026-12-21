function addLayer(){
 if(layers.length>=512)return
 const prev=activeLayer,layer={uid:Runtime.annotationId(),name:'Selection '+String(layers.reduce((n,l)=>Math.max(l.serial||0,n),0)+1).padStart(3,'0'),color:paintColors[layers.length%5],strokes:[]}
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
 $('#addLayer').disabled||=layers.length>=512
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
function drawPolygon(...args){return features.overlays.drawPolygon(...args)}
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
 if(segActive){$('#paintDepth').value=$('#segExtent').value==='Slab'?$('#segLayers').value:1;$('#paintIntersect').checked=false}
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
function strokePath(...args){return features.segmentation.strokePath(...args)}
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
 if(segActive&&s.kind==='Brush'&&$('#segExtent').value==='Ball'){ballStroke(s);return}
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
function selectionGrid(...args){return features.segmentation.selectionGrid(...args)}
function selectionSlice(...args){return features.segmentation.selectionSlice(...args)}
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
function measure3D(...args){return features.measurement.measure3D(...args)}
function projectMeasure(...args){return features.overlays.projectMeasure(...args)}
