function makePlaneRenderer(){
 const canvas=document.createElement('canvas')
 const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,depth:true})
 if(!gl)return null
 canvas.onwebglcontextlost=e=>{e.preventDefault();planeRenderer=null;render()}
 canvas.onwebglcontextrestored=()=>{planeRenderer=undefined;render()}
 const program=gl.createProgram()
 function compile(kind,source){
  const shader=gl.createShader(kind)
  gl.shaderSource(shader,source);gl.compileShader(shader)
  if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader))
  gl.attachShader(program,shader);gl.deleteShader(shader)
 }
 compile(gl.VERTEX_SHADER,shaders['plane.vert'])
 compile(gl.FRAGMENT_SHADER,shaders['plane.frag'])
 gl.linkProgram(program)
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
 gl.useProgram(program)
 const textures=new Map(),limit=gl.getParameter(gl.MAX_TEXTURE_SIZE)
 gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer())
 gl.vertexAttribPointer(0,3,gl.FLOAT,false,20,0);gl.enableVertexAttribArray(0)
 gl.vertexAttribPointer(1,2,gl.FLOAT,false,20,12);gl.enableVertexAttribArray(1)
 gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL)
 return (g,w,h,faces)=>{
  if(gl.isContextLost()||faces.some(f=>Math.max(f.img.width,f.img.height)>limit))return false
  if(canvas.width!==w)canvas.width=w
  if(canvas.height!==h)canvas.height=h
  gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
  for(const f of faces){
   let slot=textures.get(f.k)
   if(!slot){
    slot={texture:gl.createTexture()};textures.set(f.k,slot)
    gl.bindTexture(gl.TEXTURE_2D,slot.texture)
    for(const t of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,t,gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
   }
   gl.bindTexture(gl.TEXTURE_2D,slot.texture)
   if(slot.revision!==f.revision){
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,f.img)
    if(gl.getError()!==gl.NO_ERROR)return false
    slot.revision=f.revision
   }
   const vertices=[]
   for(const p of f.corners){
    const [x,y,z]=f.project(p)
    vertices.push(x*2/w-1,1-y*2/h,-z,p[f.i]/D[f.i],1-p[f.j]/D[f.j])
   }
   gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.STREAM_DRAW)
   gl.drawArrays(gl.TRIANGLE_FAN,0,4)
  }
  g.drawImage(canvas,0,0)
  return true
 }
}
// Split at the other two planes so Canvas can paint far halves before near halves.
function paintPlaneFallback(g,faces,basis,toward){
 const parts=[]
 for(const {i,j,center,lo,hi,img,project} of faces){
  for(const left of [0,1])for(const lower of [0,1]){
   const x=left?lo[i]:center[i],y=lower?center[j]:hi[j]
   const w=(left?center[i]:hi[i])-x,h=y-(lower?lo[j]:center[j])
   const p=center.slice();p[i]=x;p[j]=y
   const [tx,ty]=project(p),[a,b]=basis[i],[c,d]=basis[j]
   const order=Number((left?-1:1)*toward[i]>0)+Number((lower?-1:1)*toward[j]>0)
   parts.push({order,paint(){
    g.save();g.setTransform(a,b,-c,-d,tx,ty)
    g.drawImage(img,x,D[j]-y,w,h,0,0,w,h);g.restore()
   }})
  }
 }
 parts.sort((a,b)=>a.order-b.order).forEach(part=>part.paint())
}
function planeHit(v,x,y){
 let nearest=-Infinity,hit=null
 for(const f of v.faces||[]){
  const {i,j,center,lo,hi,project}=f,[cx,cy]=project(center)
  const [[a,b],[c,d]]=[v.basis[i],v.basis[j]],det=a*d-b*c
  if(Math.abs(det)<1e-9)continue
  const p=center.slice()
  p[i]+=((x-cx)*d-(y-cy)*c)/det
  p[j]+=((y-cy)*a-(x-cx)*b)/det
  const z=project(p)[2]
  if(z>=nearest&&inBounds(p,[lo,hi])){nearest=z;hit={axis:f.k,point:p.map((n,i)=>clamp(Math.floor(n),lo[i],hi[i]-1))}}
 }
 return hit
}
function pickPlane(v,x,y){return planeHit(v,x,y)?.point||null}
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
function slidePlane(v,e){
 const d=drag,k=d.axis,[a,b]=v.basis[k],length=Math.hypot(a,b)
 const x=e.offsetX-d.x,y=e.offsetY-d.y
 if(!d.moved&&Math.hypot(x,y)<3)return
 d.moved=true
 const [lo,hi]=viewBox()
 const delta=length<.1*v.fit?-y/Math.max(.2,v.fit):(a*x+b*y)/(length*length)
 const n=clamp(Math.round(d.index+delta),lo[k],hi[k]-1)
 if(P[k]!==n){P[k]=n;render()}
}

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
function drawBand(v){
 const section=rawSection(v),limited=$('#paintHist').checked&&!!displaySelection()
 const {bins,min,max,count}=limited?selectionHistogram(v,section):sliceStats(section)
 if(!bandGrip){
  const a=Math.min(min,band[0]),b=Math.max(max,band[1])
  bandDomain=a===b?[a-.5,b+.5]:[a,b]
 }
 const [a,b]=bandDomain,x=n=>12+424*(n-a)/(b-a)
 $('#densitySource').textContent=planeName(v)+' · '+axes[v.a[2]]+' '+section.at+(limited?' · '+count+' selected':'')
 $('#densityMin').textContent=+a.toPrecision(5)
 $('#densityMax').textContent=+b.toPrecision(5)
 $('#alphaRead').textContent=$('#rayOpacity').value+'%'
 const g=bandHist.getContext('2d'),peak=Math.sqrt(Math.max(1,...bins))
 g.clearRect(0,0,448,126)
 for(let n=0;n<256;n++){
  const value=min+n*(max-min)/255,h=98*Math.sqrt(bins[n])/peak
  g.fillStyle=value>=band[0]&&value<=band[1]?'#7de7dc':'#52657a'
  g.fillRect(x(value),108-h,2,h)
 }
 g.fillStyle='#60dec827';g.fillRect(x(band[0]),0,x(band[1])-x(band[0]),112)
 for(const value of band){
  const p=x(value)
  g.fillStyle='#8dffec';g.fillRect(p-1,0,2,115)
  g.beginPath();g.moveTo(p,105);g.lineTo(p-10,124);g.lineTo(p+10,124);g.fill()
 }
}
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
  $('#maskInfo').textContent=file.name+' · '+result.inside.toLocaleString()+' vox'+(result.uncalibrated?' · spacing unknown, indexed by XYZ':'')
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
 $('#ballStart').disabled=draw||pending||segBusy||!!segPreview||exporting||(!activeLayer||!!activeLayer.strokes.length)&&layers.length>=32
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
function drawRings(v){
 if(!ball||segPeek||!v.a||!v.transform)return
 const {g,transform:{x,y,s}}=v
 const a=ball.a||drag?.circle?.a
 if(!a)return
 g.save();g.strokeStyle='#ffbe62';g.lineWidth=1.5;g.setLineDash([5,3])
 for(const r of drag?.circle?[...ball.rings.filter(t=>t.z!==drag.circle.z),drag.circle]:ball.rings){
  if(v.a===a){
   if(r.z!==P[a[2]])continue
   ringPath(g,r,x,y,s);g.stroke()
   if(!drag&&r===ball.active){
    const [hx,hy]=handleOf(r)
    g.fillStyle='#ffbe62';g.fillRect(x(hx)-5,y(hy)-5,10,10)
   }
  }else{
   const d=v.a[2],c=d===a[0]?r.x:r.y,span=r.r**2-(P[d]+.5-c)**2
   if(span<=0)continue
   const q=[];q[a[2]]=r.z+.5;q[a[0]]=r.x;q[a[1]]=r.y
   const along=v.a[0]===a[2]?v.a[1]:v.a[0]
   const hits=[]
   if(r.points){
    const axis=d===a[0]?0:1,z=P[d]+.5
    let prev=r.points.at(-1)
    for(const cur of r.points){
     if((prev[axis]<z)!==(cur[axis]<z)){
      const f=(z-prev[axis])/(cur[axis]-prev[axis])
      hits.push(prev[1-axis]+f*(cur[1-axis]-prev[1-axis]))
     }
     prev=cur
    }
    hits.sort((a,b)=>a-b)
   }else hits.push(q[along]-Math.sqrt(span),q[along]+Math.sqrt(span))
   g.beginPath()
   hits.forEach((n,i)=>{q[along]=n;g[i%2?'lineTo':'moveTo'](x(q[v.a[0]]),y(q[v.a[1]]))})
   g.stroke()
  }
 }
 g.restore()
}
