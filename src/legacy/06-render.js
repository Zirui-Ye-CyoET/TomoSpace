function focusEndpoint(p){
 if(!p)return
 P=p.map((x,i)=>clamp(Math.floor(x),0,D[i]-1));render()
}
$('#endA').onclick=()=>focusEndpoint(ruler?.start)
$('#endB').onclick=()=>focusEndpoint(ruler?.end)

function packDensity(lo,hi,size){
 const data=new Float32Array(size[0]*size[1]*size[2]),masked=usingMask()
 const coord=size.map((n,i)=>Int32Array.from({length:n},(_,j)=>lo[i]+Math.floor((j+.5)*(hi[i]-lo[i])/n)))
 const [sx,sy,sz]=volume.stride
 let n=0
 for(const z of coord[2])for(const y of coord[1]){
  const base=z*sz+y*sy
  for(let i=0;i<size[0];i++){
   const x=coord[0][i]
   data[n++]=masked&&!maskAt(x,y,z)?NaN:voxel(volume,base+x*sx)
  }
 }
 return data
}
function makeRayRenderer(){
 const canvas=document.createElement('canvas')
 const gl=canvas.getContext('webgl2',{preserveDrawingBuffer:true,antialias:false,premultipliedAlpha:true})
 if(!gl)return null
 canvas.onwebglcontextlost=e=>{e.preventDefault();rayRenderer=null;render()}
 canvas.onwebglcontextrestored=()=>{rayRenderer=undefined;render()}
 const program=gl.createProgram()
 function compile(type,src){
  const sh=gl.createShader(type)
  gl.shaderSource(sh,src);gl.compileShader(sh)
  if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh))
  gl.attachShader(program,sh);gl.deleteShader(sh)
 }
 compile(gl.VERTEX_SHADER,shaders['volume.vert'])
 compile(gl.FRAGMENT_SHADER,shaders['volume.frag'])
 gl.linkProgram(program)
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
 gl.useProgram(program)
 const loc=k=>gl.getUniformLocation(program,k)
 const target=gl.TEXTURE_3D
 gl.bindTexture(target,gl.createTexture())
 for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(target,k,gl.NEAREST)
 for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T,gl.TEXTURE_WRAP_R])gl.texParameteri(target,k,gl.CLAMP_TO_EDGE)
 gl.disable(gl.DITHER)
 gl.uniform1i(loc('labels'),1)
 gl.activeTexture(gl.TEXTURE1)
 gl.bindTexture(target,gl.createTexture())
 for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(target,k,gl.NEAREST)
 for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T,gl.TEXTURE_WRAP_R])gl.texParameteri(target,k,gl.CLAMP_TO_EDGE)
 gl.texImage3D(target,0,gl.R8UI,1,1,1,0,gl.RED_INTEGER,gl.UNSIGNED_BYTE,new Uint8Array(1))
 gl.activeTexture(gl.TEXTURE0)
 let uploadKey,frameKey,size,lastLabels
 return (v,w,h,lo,hi,units,m,right,down,toward,preview=null)=>{
  const bandLocal=preview?[preview.low,preview.high]:band
  const shape=hi.map((n,i)=>n-lo[i]),key=[preview?'review'+preview.id:textureRevision,...lo,...hi].join()
  if(uploadKey!==key){
   const limit=Math.min(512,gl.getParameter(gl.MAX_3D_TEXTURE_SIZE))
   const factor=Math.max(1,Math.cbrt(shape[0]*shape[1]*shape[2]/16777216))
   size=shape.map(n=>Math.min(limit,Math.max(1,Math.floor(n/factor))))
   if(preview)size=[preview.w,preview.h,preview.d]
   const field=preview?Float32Array.from(preview.samples):packDensity(lo,hi,size)
   gl.texImage3D(target,0,gl.R32UI,...size,0,gl.RED_INTEGER,gl.UNSIGNED_INT,new Uint32Array(field.buffer))
   if(gl.getError()!==gl.NO_ERROR)throw Error('Density texture unavailable')
   uploadKey=key
  }
  const opacity=preview?preview.opacity/100:+$('#rayOpacity').value/100,polarity=preview?-1:+$('#rayPolarity').value
  const style=!preview&&hasMarks()?['Off','Highlight','Isolate','Exclude'].indexOf($('#paintMode').value):0
  const labelKey=[paintRevision,...lo,...hi,...size].join()
  if(style&&labelKey!==lastLabels){
   gl.activeTexture(gl.TEXTURE1)
   gl.pixelStorei(gl.UNPACK_ALIGNMENT,1)
   gl.texImage3D(target,0,gl.R8UI,...size,0,gl.RED_INTEGER,gl.UNSIGNED_BYTE,selectionGrid(lo,hi,size))
   gl.activeTexture(gl.TEXTURE0)
   if(gl.getError()!==gl.NO_ERROR)throw Error('Selection texture unavailable')
   lastLabels=labelKey
  }
  const fade=+$('#paintFade').value/100,gate=$('#paintGate').checked
  const negative=preview?preview.invert:$('#invert3D').checked
  const frame=[key,negative,style,paintRevision,fade,gate,w,h,m,...units,...v.pan,...right,...down,...toward,...bandLocal,opacity,polarity].join()
  const scale=Math.min(1,Math.sqrt(540000/(w*h)))
  const W=Math.max(1,Math.round(w*scale)),H=Math.max(1,Math.round(h*scale))
  // Reuse the same fragment program, pixel center and texture for depth picking.
  // Encode a 27-bit grid index in RGBA8, reserving transparent black for a miss.
  v.sampleAt=(x,y)=>{
   const X=Math.floor(x*W/w),Y=H-1-Math.floor(y*H/h)
   if(X<0||Y<0||X>=W||Y>=H||gl.isContextLost())return null
   const bytes=new Uint8Array(4)
   gl.enable(gl.SCISSOR_TEST);gl.scissor(X,Y,1,1)
   gl.uniform1i(loc('picking'),1)
   gl.clear(gl.COLOR_BUFFER_BIT);gl.drawArrays(gl.TRIANGLES,0,3)
   gl.readPixels(X,Y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,bytes)
   gl.uniform1i(loc('picking'),0)
   gl.clear(gl.COLOR_BUFFER_BIT);gl.drawArrays(gl.TRIANGLES,0,3);gl.disable(gl.SCISSOR_TEST)
   if(!bytes[3])return null
   const n=bytes[0]+256*bytes[1]+65536*bytes[2]+16777216*(bytes[3]-128)
   return [n%size[0],Math.floor(n/size[0])%size[1],Math.floor(n/(size[0]*size[1]))]
    .map((a,i)=>lo[i]+Math.floor((a+.5)*shape[i]/size[i]))
  }
  if(frame!==frameKey){
   if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H}
   gl.viewport(0,0,W,H);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT)
   gl.uniform2f(loc('center'),W*(.5+v.pan[0]/w),H*(.5-v.pan[1]/h))
   for(const [name,dir,mul] of [['dx',right,w/W/m],['dy',down,h/H/m],['ray',toward,-1]]){
    gl.uniform3fv(loc(name),dir.map((d,i)=>mul*d/(units[i]*shape[i])))
   }
   gl.uniform2f(loc('limits'),...bandLocal)
   gl.uniform1f(loc('opacity'),opacity*opacity)
   gl.uniform1i(loc('negative'),negative?1:0)
   gl.uniform1f(loc('polarity'),polarity)
   gl.uniform1i(loc('style'),style)
   gl.uniform1i(loc('gate'),gate?1:0)
   gl.uniform1f(loc('fade'),fade)
   if(style)gl.uniform3fv(loc('palette[0]'),displaySelection().color.slice(1).match(/../g).map(v=>parseInt(v,16)/255))
   gl.drawArrays(gl.TRIANGLES,0,3)
   if(gl.getError()!==gl.NO_ERROR)throw Error('Volume rendering failed')
   frameKey=frame
  }
  v.g.drawImage(canvas,0,0,w,h)
  return size
 }
}

function resetScene(){
 const v=views[2]
 v.pan=[0,0];v.zoom=null;angle=.61;elevation=.51
 render()
}
$('#sceneHome').onclick=resetScene
for(const button of document.querySelectorAll('#planeToggles button'))button.onclick=()=>{
 button.setAttribute('aria-pressed',button.getAttribute('aria-pressed')!=='true')
 render()
}
$('#sceneShow').onclick=()=>{if(primary!==2)promote(2);else promote(0)}
function scene(v,w,h){
 const g=v.g,[lo,hi]=viewBox(),center=P.map(n=>n+.5)
 const spacing=metric(),units=spacing.every(n=>n>0&&Number.isFinite(n))?spacing.map(n=>n/spacing[0]):[1,1,1]
 const span=Math.hypot(...hi.map((n,i)=>(n-lo[i])*units[i]))
 const m=v.zoom??(Math.max(1,Math.min(w,h)-20)/span)
 v.fit=Math.max(1,Math.min(w,h)-20)/span
 const c=Math.cos(angle),s=Math.sin(angle),ce=Math.cos(elevation),se=Math.sin(elevation)
 const right=[c,-s,0],down=[-s*se,-c*se,-ce],toward=[-s*ce,-c*ce,se]
 const basis=v.basis=units.map((u,i)=>[m*u*right[i],m*u*down[i]])
 const proj=p=>{
  let x=w/2+v.pan[0],y=h/2+v.pan[1],z=0
  for(let i=0;i<3;i++){
   const t=p[i]-(lo[i]+hi[i])/2
   x+=t*basis[i][0];y+=t*basis[i][1];z+=t*units[i]*toward[i]/span
  }
  return [x,y,z]
 }
 v.project=proj
 const faces=v.faces=[]
 v.sampleAt=null
 let grid=null
 if(densityActive()){
  try{
   if(rayRenderer===undefined)rayRenderer=makeRayRenderer()
   grid=rayRenderer?.(v,w,h,lo,hi,units,m,right,down,toward)
  }catch(error){console.warn(error);rayRenderer=null}
 }
 if(!grid)for(const [n,view] of views.filter(t=>t.a).entries()){
  if($('#plane'+planeNames[n]).getAttribute('aria-pressed')!=='true')continue
  const [i,j,k]=view.a,img=imageFor(view,i,j,k)
  const corners=[[lo,lo],[hi,lo],[hi,hi],[lo,hi]].map(([a,b])=>{
   const p=center.slice();p[i]=a[i];p[j]=b[j];return p
  })
  faces.push({i,j,k,lo,hi,center,corners,img,project:proj,revision:view.textureRevision,color:planeColors[n]})
 }
 const line=(p,q)=>{g.beginPath();g.moveTo(...proj(p));g.lineTo(...proj(q));g.stroke()}
 v.edges=[]
function wire(B,color){g.strokeStyle=color;for(let i=0;i<8;i++)for(let d=0;d<3;d++)if(!(i>>d&1)){let p=D.map((_,j)=>B[i>>j&1][j]),q=p.slice();q[d]=B[1][d];line(p,q)
if(!crop&&B===R)v.edges.push({p:proj(p),q:proj(q),faces:[0,1,2].filter(j=>j!==d).map(j=>[j,i>>j&1])})
}}
if(grid){
 v.backend='WebGL2'
 $('#sceneEngine').textContent=(grid.some((n,i)=>n!==hi[i]-lo[i])?'Sampled · ':'Volume · ')+grid.join('×')+(crop?' · ROI':'')+(usingMask()?' · Mask':'')
}else{
wire(viewBox(),'#536779')
if(planeRenderer===undefined){
 try{planeRenderer=makePlaneRenderer()}catch(err){console.warn(err);planeRenderer=null}
}
let accelerated=false
g.save();if($('#invert3D').checked)g.filter='invert(100%)'
try{accelerated=!!planeRenderer?.(g,w,h,faces)}catch(err){console.warn(err);planeRenderer=null}
if(!accelerated)paintPlaneFallback(g,faces,basis,toward)
g.restore()
v.backend=accelerated?'WebGL2':'Canvas'
$('#sceneEngine').textContent=(densityActive()?'Volume unavailable · Orthoslices · ':'')+v.backend+' · '+(crop?'Virtual crop':'Full volume')
for(const f of faces){
 g.strokeStyle=f.color;g.lineWidth=v.hoverAxis===f.k?2.8:1.2
 g.beginPath();for(const p of f.corners)g.lineTo(...proj(p))
 g.closePath();g.stroke()
}
if(faces.length>1){
 g.save();g.strokeStyle='#e8f5ff96';g.setLineDash([3,4]);g.lineWidth=1
 for(let a=0;a<faces.length;a++)for(let b=0;b<a;b++){
  const axis=3-faces[a].k-faces[b].k,start=center.slice(),end=center.slice()
  start[axis]=lo[axis];end[axis]=hi[axis]
  line(start,end)
 }
 g.restore()
}
const [cx,cy]=proj(center)
g.lineWidth=1.4;g.strokeStyle='#101820';g.fillStyle='#ffffff'
g.beginPath();g.arc(cx,cy,3,0,2*Math.PI);g.fill();g.stroke()
}
if(w>140&&h>108){
 for(const i of [0,1,2]){
  const x=34+right[i]*20,y=h-34+down[i]*20
  g.strokeStyle=g.fillStyle=['#ff9393','#87e9bb','#94baff'][i]
  g.beginPath();g.moveTo(34,h-34);g.lineTo(x,y);g.stroke()
  g.font='bold 11px Consolas';g.fillText(axes[i],x+right[i]*8-3,y+down[i]*8+4)
 }
}
v.handles=[]
v.s.textContent=crop?'ROI · '+(current+1):'XYZ · '+P.join(' ')
if(faces.length&&v.hoverAxis!==undefined)v.s.textContent=['YZ','XZ','XY'][v.hoverAxis]+' · '+axes[v.hoverAxis]+' '+P[v.hoverAxis]
if(!visible()||crop||!overlapsSlab(R))return
wire(R,picked?'#ffb465':'#b8c6d2')
for(let d=0;d<3;d++)for(let t=0;t<2;t++){let p=D.map((_,j)=>(R[0][j]+R[1][j])/2);p[d]=R[t][d];let [x,y]=proj(p);p[d]+=1;let [a,b]=proj(p);v.handles.push({x,y,d,t,a:a-x,b:b-y});g.fillStyle='#ffb465';g.beginPath();g.arc(x,y,5,0,7);g.fill();g.fillText(axes[d]+(t?'+':'−'),x+7,y-3)}
const roiCenter=proj(D.map((_,i)=>(R[0][i]+R[1][i])/2))
g.fillStyle='#16202b';g.strokeStyle='#ffc478';g.lineWidth=1.5;g.beginPath();g.arc(roiCenter[0],roiCenter[1],4,0,7);g.fill();g.stroke()
v.s.textContent='Move · Shift for Z'}
const layout3={model:true,roi:true,navigate:false}
const layoutMode=()=>modOn?'model':enabled?'roi':'navigate'
const layoutButton=document.createElement('button')
layoutButton.id='triSwitch'
layoutButton.ondblclick=e=>e.stopPropagation()
layoutButton.onclick=()=>{
 const mode=layoutMode()
 layout3[mode]=!layout3[mode]
 if(layout3[mode]&&primary===2)promote(0)
 else render()
}
// Auto-magnify only the two orthogonal checks. Explicit zoom and Fit take priority.
function detailView(v,w,h){
 const inspect=modOn&&obj?.shown&&!obj.type&&obj.items[instance]&&
  $('section.tri:not(.max)')&&views[primary]!==v
 if(!inspect){
  if(v.detail){v.zoom=null;v.pan=[0,0];v.detail=false}
  return
 }
 if(v.manualDetail||(v.zoom!=null&&!v.detail))return
 const [i,j]=v.a,[lo,hi]=viewBox()
 const fit=Math.min(w/(hi[i]-lo[i]),h/(hi[j]-lo[j]))
 const s=Math.min(8,Math.max(fit,Math.min(w,h)/(obj.size*9)))
 v.zoom=s;v.detail=true
 v.pan=[((lo[i]+hi[i])/2-P[i]-.5)*s,(P[j]+.5-(lo[j]+hi[j])/2)*s]
}
// Fractions refer to the usable grid size after subtracting the 4px gutters.
const focusSplits={three:[2/3,.5],four:[.6,1/3,2/3]}
const grips=['column','horizontal','horizontal'].map((axis,index)=>{
 const el=document.createElement('div'),grid=$('section')
 el.className='splitGrip '+axis
 grid.append(el)
 el.onpointerdown=e=>{
  if(e.button!==0)return
  e.preventDefault();el.setPointerCapture(e.pointerId);el.classList.add('dragging')
 }
 el.onlostpointercapture=()=>el.classList.remove('dragging')
 el.onpointermove=e=>{
  if(!el.hasPointerCapture(e.pointerId))return
  const r=grid.getBoundingClientRect(),f=focusSplits[grid.classList.contains('tri')?'three':'four']
  if(!index){
   const w=r.width-4
   f[0]=clamp((e.clientX-r.left-2)/w,180/w,1-180/w)
  }else{
   const h=r.height-4*(f.length-1),min=Math.min(.25,90/h)
   f[index]=clamp((e.clientY-r.top-2-4*(index-1))/h,(index===1?0:f[index-1])+min,(f[index+1]??1)-min)
  }
  render()
 }
 return el
})
function focusGrid(grid,tri){
 if(grid.classList.contains('max')){
  grid.style.gridTemplateColumns=grid.style.gridTemplateRows=''
  return
 }
 const f=tri?focusSplits.three:focusSplits.four
 const column=(grid.clientWidth-4)*f[0]+2,h=grid.clientHeight-4*(f.length-1)
 grid.style.gridTemplateColumns=f[0]+'fr '+(1-f[0])+'fr'
 grid.style.gridTemplateRows=f.map((_,i)=>'minmax(0,'+((f[i+1]??1)-(i?f[i]:0))+'fr)').join(' ')
 grips[0].style.left=column+'px'
 for(let i=1;i<f.length;i++){
  grips[i].style.left=(column+2)+'px'
  grips[i].style.top=(h*f[i]+2+4*(i-1))+'px'
 }
}
let wasSceneMain=false
function syncPlanes(){
 const grid=$('section'),mode=layoutMode()
 if(grid.dataset.mode!==mode){
  grid.dataset.mode=mode
  if(layout3[mode]&&grid.classList.contains('max')){
   grid.classList.remove('max')
   $('article.big button').textContent='⛶'
   $('article.big').classList.remove('big')
  }
  if(layout3[mode]&&primary===2){arrangePlanes(0);selectView(0)}
 }
 const sceneMain=mainView()===views[2]
 if(sceneMain!==wasSceneMain){
  wasSceneMain=sceneMain
  if(sceneMain)showTool('scenePanel')
  else $('#scenePanel').open=false
 }
 const tri=layout3[mode]&&primary!==2
 grid.classList.toggle('tri',tri)
 focusGrid(grid,tri)
 $('#sceneShow').textContent=primary===2?'Main XY':'Main 3D'
 if(tri&&selected===2)selectView(primary)
 const bar=views[primary].c.parentElement.firstChild
 if(layoutButton.parentNode!==bar)bar.append(layoutButton)
 layoutButton.hidden=grid.classList.contains('max')
 layoutButton.textContent=tri?'+ 3D':'3 planes'
 layoutButton.title=tri?'Include the 3D view':'Show only XY, XZ and YZ'
}
// Render the newest linked position once per animation frame.
let crossFrame=0
function updateCrosshair(v,x,y){
 const q=v.pos(x,y),[lo,hi]=viewBox()
 for(let n=0;n<2;n++){
  const d=v.a[n]
  P[d]=clamp(q[n],lo[d],hi[d]-1)
 }
}
// Z intervals are half-open and always in parent coordinates. Cropping and
// slab filtering never rewrite annotation bounds or the MRC voxel buffer.
let zRange=null,profile=null,slabIndex=-1,returnScope=null,draftBounds=null
const baseBox=()=>crop?R:(draw||pending)&&draftBounds?draftBounds:full
const overlapsSlab=box=>!zRange||(box[0][2]<zRange.end&&box[1][2]>zRange.start)
function viewBox(){
 const box=baseBox()
 if(!zRange)return box
 const start=Math.max(box[0][2],zRange.start),end=Math.min(box[1][2],zRange.end)
 if(start===box[0][2]&&end===box[1][2])return box
 const [a,b]=box
 return [[a[0],a[1],start],[b[0],b[1],end]]
}
function toParent(point,v=volume){return Science.toParent(point,v)}
