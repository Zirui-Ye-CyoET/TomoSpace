function focusEndpoint(p){
 if(!p)return
 P=p.map((x,i)=>clamp(Math.floor(x),0,D[i]-1));render()
}
$('#endA').onclick=()=>focusEndpoint(ruler?.start)
$('#endB').onclick=()=>focusEndpoint(ruler?.end)

function packDensity(...args){return features.planes.packDensity(...args)}
function makeRayRenderer(review=false){
return Runtime.volume(document.createElement('canvas'),shaders,state=>{
 if(review){reviewRay=state;if(gallery.open&&browsing>=0)queueView()}
 else{rayRenderer=state;render()}
},()=>({band,textureRevision,paintRevision,packDensity,selectionGrid,
 opacity:+$('#rayOpacity').value/100,polarity:+$('#rayPolarity').value,
 style:!review&&hasMarks()?['Off','Highlight','Isolate','Exclude'].indexOf($('#paintMode').value):0,
 fade:+$('#paintFade').value/100,gate:$('#paintGate').checked,negative:$('#invert3D').checked,
 color:displaySelection()?.color}))
}
function releaseRenderers(){
 for(const fn of [planeRenderer,rayRenderer,reviewRay])fn?.dispose()
 planeRenderer=rayRenderer=reviewRay=undefined
}
window.addEventListener('pagehide',e=>{if(!e.persisted){releaseRenderers();warmAbort?.abort()}})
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
 const {right,down,toward,m,basis,proj}=Runtime.camera(v,w,h,lo,hi,units,angle,elevation)
 v.project=proj
 const faces=v.faces=[]
 v.sampleAt=null
 let grid=null
 if(densityActive()){
  try{
   if(rayRenderer===undefined)rayRenderer=makeRayRenderer()
   grid=rayRenderer?.(v,w,h,lo,hi,units,m,right,down,toward)
  }catch(error){console.warn(error);rayRenderer?.dispose();rayRenderer=null}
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
if(!guidesHidden())wire(viewBox(),'#536779')
if(planeRenderer===undefined){
 try{planeRenderer=makePlaneRenderer()}catch(err){console.warn(err);planeRenderer?.dispose();planeRenderer=null}
}
let accelerated=false
g.save();if($('#invert3D').checked)g.filter='invert(100%)'
try{accelerated=!!planeRenderer?.(g,w,h,faces)}catch(err){console.warn(err);planeRenderer?.dispose();planeRenderer=null}
if(!accelerated)paintPlaneFallback(g,faces,basis,toward)
g.restore()
v.backend=accelerated?'WebGL2':'Canvas'
$('#sceneEngine').textContent=(densityActive()?'Volume unavailable · Orthoslices · ':'')+v.backend+' · '+(crop?'Virtual crop':'Full volume')
if(!guidesHidden()){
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
}
if(!guidesHidden()&&w>140&&h>108){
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
