function makePlaneRenderer(){
return Runtime.planes(document.createElement('canvas'),shaders,state=>{planeRenderer=state;render()},()=>D)
}
// Split at the other two planes so Canvas can paint far halves before near halves.
function paintPlaneFallback(...args){return features.planes.paintPlaneFallback(...args)}
function planeHit(...args){return features.planes.planeHit(...args)}
function pickPlane(...args){return features.planes.pickPlane(...args)}
function hoverPlane(v,e){
 const found=planeHit(v,e.offsetX,e.offsetY)
 const key=found?.axis
 if(v.hoverAxis!==key){
  v.hoverAxis=key
  v.c.style.cursor=found?'move':'grab'
  const {g,c}=v;g.clearRect(0,0,c.width,c.height)
  g.save();scene(v,c.width,c.height);drawMeasure(v);g.restore()
 }
}
function slidePlane(...args){return features.planes.slidePlane(...args)}

// The density band is independent of contrast, projection depth and image filters.
const bandHist=$('#densityHist')
let band=[0,1],bandDomain,bandGrip,maskData,maskRequest=0,rayRenderer,textureRevision=0
function initialBand(){
 const a=volume.sampleMin??0,b=volume.sampleMax??1
 return [a,Math.max(a,Math.min(b,volume.center-volume.width*.3))]
}
function setBand(a,b){
 if(!Number.isFinite(a)||!Number.isFinite(b)||a>b)return false
 band=[a,b]
 $('#densityLow').value=a;$('#densityHigh').value=b
 return true
}
function usingMask(){return !!maskData&&$('#applyMask').checked}
function resetMask(){
 maskRequest++;maskData=null;textureRevision++
 $('#applyMask').checked=false
 $('#applyMask').disabled=$('#clearMask').disabled=true
 $('#maskInfo').textContent='Optional · aligned MRC / MAP'
 $('#maskError').textContent=''
}
function resetDensity(){
 resetPaint()
 resetMask();setBand(...initialBand())
 $('#previewBand').checked=false
 for(const v of views)v.densitySlice=null
}
function densityActive(){return !!volume&&$('#renderStyle').value==='volume'}
function densityControls(){
 const active=densityActive()
 $('#renderStyle').disabled=!volume
 if(!volume)$('#renderStyle').value='planes'
 $('#densityTools').hidden=!active
 $('#planeToggles').hidden=active
 $('#sceneHint').textContent=(!volume?'Open an MRC for Volume. ':'')+(active?'Drag to orbit. Alt + drag inside an ROI to orbit. ':'Click to locate. Drag a plane or Ctrl + wheel to step. Alt + drag to orbit. ')+'Middle drag to pan, wheel to zoom.'
}
function rawSection(v){
 const [i,j,k]=v.a
 if(v.densitySlice?.at!==P[k]){
  const raw=v.planeKey?.startsWith(P[k]+','+(P[k]+1)+',')&&v.raw?v.raw:projectPlane(i,j,k,P[k],P[k]+1,'Mean')
  v.densitySlice={a:v.a,at:P[k],raw}
 }
 return v.densitySlice
}
function drawBand(...args){return features.overlays.drawBand(...args)}
function moveBand(e){
 if(!bandGrip)return
 const r=bandHist.getBoundingClientRect(),[a,b]=bandDomain
 const f=clamp(((e.clientX-r.left)*448/r.width-12)/424,0,1)
 const value=f===0?a:f===1?b:+(a+f*(b-a)).toPrecision(8)
 if(bandGrip==='choose')bandGrip=value<(band[0]+band[1])/2?'low':'high'
 if(bandGrip==='low')setBand(Math.min(value,band[1]),band[1])
 else setBand(band[0],Math.max(value,band[0]))
 render()
}
bandHist.onpointerdown=e=>{bandGrip='choose';bandHist.setPointerCapture(e.pointerId);moveBand(e)}
bandHist.onpointermove=moveBand
$('#densityTools').onkeydown=e=>{
 if(e.target.type!=='number')return
 e.stopPropagation()
 if(e.key==='Enter'&&e.target.type==='number')e.target.blur()
}
bandHist.onlostpointercapture=()=>{bandGrip=null;if(densityActive()&&!oblique.on)drawBand(imageView)}
for(const id of ['densityLow','densityHigh'])$('#'+id).onchange=()=>{
 const a=$('#densityLow').valueAsNumber,b=$('#densityHigh').valueAsNumber
 if(Number.isFinite(a)&&Number.isFinite(b))setBand(Math.min(a,b),Math.max(a,b))
 else setBand(...band)
 render()
}
$('#copyWindow').onclick=()=>{setBand(black,white);render()}
$('#resetBand').onclick=()=>{setBand(...initialBand());render()}
$('#renderStyle').onchange=e=>{e.target.blur();render()}
$('#previewBand').onchange=$('#rayOpacity').oninput=$('#rayPolarity').onchange=render
$('#scenePanel').ontoggle=()=>{if(!oblique.on)refreshImagePanel()}
$('#applyMask').onchange=()=>{textureRevision++;render()}
$('#clearMask').onclick=()=>{resetMask();render()}
$('#loadMask').onclick=()=>$('#maskFile').click()
$('#maskFile').onchange=async e=>{
 const file=e.target.files[0],source=volume,id=++maskRequest
 e.target.value=''
 if(!file)return
 $('#maskError').textContent=''
 try{
  const result=await readMRC(file,f=>{
   if(id===maskRequest)$('#maskError').textContent='Reading '+Math.floor(f*100)+'%'
   else throw Error('Canceled')
  },false,source)
  if(id!==maskRequest||volume!==source)return
  maskData=result;textureRevision++
  $('#applyMask').disabled=$('#clearMask').disabled=false
  $('#applyMask').checked=true
  $('#maskInfo').textContent=file.name+' · '+result.inside.toLocaleString('en-GB')+' vox'+(result.uncalibrated?' · spacing unknown, indexed by XYZ':'')
  $('#maskError').textContent=''
  render()
 }catch(err){if(id===maskRequest)$('#maskError').textContent=err.message}
}
function maskAt(x,y,z){
 const s=maskData.stride,n=x*s[0]+y*s[1]+z*s[2]
 return maskData.bits[n>>>3]&(1<<(n&7))
}
function paintBand(g,v,l,u){
 const [i,j,k]=v.a,w=u[i]-l[i],h=u[j]-l[j],section=rawSection(v)
 const key=[...band,...l,...u,textureRevision].join()
 if(section.key!==key){
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h
  const ctx=canvas.getContext('2d'),im=ctx.createImageData(w,h),pixels=new Uint8Array(im.data.buffer)
  const p=P.slice(),masked=usingMask()
  for(let y=0,n=0;y<h;y++){
   p[j]=u[j]-1-y
   for(let x=0;x<w;x++,n+=4){
    p[i]=l[i]+x
    const value=section.raw[(D[j]-1-p[j])*D[i]+p[i]]
    if(value>=band[0]&&value<=band[1]&&(!masked||maskAt(...p))){
     pixels[n]=36;pixels[n+1]=255;pixels[n+2]=217;pixels[n+3]=136
    }
   }
  }
  ctx.putImageData(im,0,0);section.canvas=canvas;section.key=key
 }
 g.imageSmoothingEnabled=false;g.drawImage(section.canvas,0,0)
}

// Density textures hold raw values. Sample the active box afresh on crop changes.
// Selections are ordered, reversible strokes in parent voxel coordinates.
// Rasterize only the target grid (a slice, a sampled texture or an export chunk).
let layers=[],activeLayer=null,painting=false,paintRevision=0,paintUndo=[],polygonDraft=null
const paintColors=['#31edd0','#ffbb59','#b399ff','#ff708e','#7fc9ff']
function paintChange(undo){
 if(undo)touchProject()
 if(segAnchor&&activeLayer!==segAnchor.m||ball&&activeLayer!==ball.m)clearGap()
 if(undo)paintUndo.push({stamp:++sequence,undo})
 paintRevision++
 paintList()
 render()
}
// Manual segmentation reuses immutable, bounded stroke rasters in XYZ.
let segActive=false,segAnchor=null,segPreview=null,segPeek=false,segBusy=false
const segMsg=text=>{$('#segMsg').textContent=text}
// Circle guides are temporary. Only the approved connected component becomes a label.
let ball=null
function dropBall(){
 if(!ball)return
 ball.ticket++;ball=null;segBusy=false
 $('#circleTools').hidden=true
}
function ballTools(){
 $('#ballStart').hidden=!!ball
 $('#ballStart').disabled=draw||pending||segBusy||!!segPreview||exporting||(!activeLayer||!!activeLayer.strokes.length)&&layers.length>=512
 $('#circleTools').hidden=!ball
 $('#manualActions').hidden=!!ball
 if(!ball)return
 const b=ball,k=b.a?.[2]
 $('#ballStart').hidden=true
 $('#segCancel').hidden=false
 $('#segUndo').disabled=true
 $('#segLabel').disabled=true
 $('#segMrc').disabled=$('#segSave').disabled=$('#segLoad').disabled=$('#segNew').disabled=true
 $('#segPlane').textContent=b.a?axes[b.a[0]]+axes[b.a[1]]+' · '+axes[k]+' '+P[k]+' · '+b.rings.length+' contours':'Drag from center to edge'
 $('#ballRun').disabled=!b.rings.length||segBusy
 $('#ballCut').disabled=!['low','high'].includes($('#ballMode').value)
 const row=$('#ballRings')
 $('#removeGuide').disabled=!b.active
 $('#addGuide').classList.toggle('on',!b.active&&!b.browse)
 $('#inspectGuide').classList.toggle('on',!!b.browse)
 const signature=b.rings.map(r=>r.z+(r===b.active?'*':'')).join(',')
 if(row.dataset.sig===signature)return
 row.dataset.sig=signature;row.replaceChildren()
 for(const r of b.rings){
  const btn=document.createElement('button')
  btn.textContent=axes[k]+' '+r.z;btn.classList.toggle('on',r===b.active)
  btn.onclick=()=>{b.active=r;b.browse=false;P[k]=r.z;segMsg('Wheel or slider moves only this contour. Use Browse to inspect slices.');render()}
  row.append(btn)
 }
}
$('#ballStart').onclick=()=>{
 if(!activeLayer||activeLayer.strokes.length)addLayer()
 beginSeg()
 if(!segActive)return
 ball={m:activeLayer,box:copy(viewBox()),rings:[],ticket:0,priorMode:$('#paintMode').value}
 $('#ballSmooth').checked=$('#ballFill').checked=false;$('#ballMargin').value='10';$('#marginBox').hidden=true
 $('#ballMode').value='auto';$('#ballCut').value='';$('#ballInfo').textContent=''
 $('#segOutline').checked=false;$('#segOpacity').value=48
 $('#paintMode').value='Isolate'
 segMsg('Draw on any slices. Click a slice button to edit its depth.')
 render();$('#segmentPanel').scrollIntoView({block:'nearest'})
}
function guideMode(browse){
 ball.active=null;ball.browse=browse
 segMsg(browse?'Scroll freely. Select a point to edit.':'Draw on a new slice in the same view.')
 render()
}
$('#addGuide').onclick=()=>guideMode(false)
$('#inspectGuide').onclick=()=>guideMode(true)
$('#removeGuide').onclick=()=>{
 ball.rings=ball.rings.filter(r=>r!==ball.active);ball.active=null
 if(!ball.rings.length)ball.a=null
 invalidateBall()
}
function marginPercent(){return $('#ballMargin').value==='custom'?Math.max(0,+$('#marginValue').value||0):+$('#ballMargin').value}
function ringPath(g,r,x,y,s){
 g.beginPath()
 if(r.points){for(const p of r.points)g.lineTo(x(p[0]),y(p[1]));g.closePath()}
 else g.arc(x(r.x),y(r.y),s*r.r,0,2*Math.PI)
}
function handleOf(r){return r.points?r.points.reduce((a,b)=>b[0]>a[0]?b:a):[r.x+r.r,r.y]}
function drawRings(...args){return features.overlays.drawRings(...args)}
