function wienerPlane(src,w,h,window,strength){
 const r=window>>1,mean=new Float32Array(src.length),variance=new Float32Array(src.length)
 const sums=new Float64Array(w),squares=new Float64Array(w)
 function row(y,sign){
  for(let x=0;x<w;x++){
   const a=src[y*w+x]
   sums[x]+=sign*a;squares[x]+=sign*a*a
  }
 }
 let noise=0
 for(let y=0;y<Math.min(r,h);y++)row(y,1)
 for(let y=0;y<h;y++){
  if(y+r<h)row(y+r,1)
  if(y>r)row(y-r-1,-1)
  const rows=Math.min(y+r+1,h)-Math.max(0,y-r)
  let total=0,total2=0
  for(let x=0;x<Math.min(r,w);x++){total+=sums[x];total2+=squares[x]}
  for(let x=0;x<w;x++){
   if(x+r<w){total+=sums[x+r];total2+=squares[x+r]}
   if(x>r){total-=sums[x-r-1];total2-=squares[x-r-1]}
   const n=rows*(Math.min(w,x+r+1)-Math.max(0,x-r)),i=y*w+x,m=total/n
   mean[i]=m;variance[i]=Math.max(0,total2/n-m*m);noise+=variance[i]
  }
 }
 noise=noise/src.length*strength/100
 for(let i=0;i<src.length;i++)mean[i]=src[i]+(mean[i]-src[i])*(variance[i]?Math.min(1,noise/variance[i]):0)
 return mean
}
function filterPlane(src,w,h,{mode,a,b,angstrom},v){
 if(angstrom){
  const steps=filterSteps(v)
  a=steps.map(s=>s/a)
  if(mode==='band')b=steps.map(s=>s/b)
 }
 if(src.some(n=>!Number.isFinite(n)))src=src.map(n=>Number.isFinite(n)?n:0)
 if(mode==='wiener')return wienerPlane(src,w,h,a,b)
 const low=lowPlane(src,w,h,a,mode==='gaussian')
 if(mode==='low'||mode==='gaussian')return low
 const upper=mode==='band'?lowPlane(src,w,h,b):src
 for(let i=0;i<low.length;i++)low[i]=upper[i]-low[i]
 return low
}
function mappedPlane(v,width,height){
 const mapping=[black,white,gamma,brightness,inverted,JSON.stringify(activeFilter)].join()
 if(v.realKey===mapping)return v.real
 const img=v.real??document.createElement('canvas')
 img.width=width;img.height=height
 const ctx=img.getContext('2d'),im=ctx.createImageData(img.width,img.height),data=im.data
 if(activeFilter&&(!v.realKey||!v.processed)){
  if(v!==oblique&&activeFilter.bounds){
   const [i,j,k]=v.a,[a,b]=activeFilter.bounds
   const w=b[i]-a[i],h=b[j]-a[j],start=(height-b[j])*width+a[i]
   v.processed=v.raw.slice()
   if(P[k]>=a[k]&&P[k]<b[k]){
    const region=new Float32Array(w*h)
    for(let r=0;r<h;r++)region.set(v.raw.subarray(start+r*width,start+r*width+w),r*w)
    const result=filterPlane(region,w,h,activeFilter,v)
    for(let r=0;r<h;r++)v.processed.set(result.subarray(r*w,r*w+w),start+r*width)
   }
  }else v.processed=filterPlane(v.raw,width,height,activeFilter,v)
 }
 const pixels=activeFilter?v.processed:v.raw
 const residual=activeFilter?.mode==='high'||activeFilter?.mode==='band'
 const gain=v.contrast?.gain??1,bias=residual?(black+white)/2:(v.contrast?.bias??0)
 for(let n=0,p=0;n<v.raw.length;n++){
  const value=pixels[n]
  let offset=bias
  if(residual&&activeFilter.bounds&&v!==oblique){
   const [a,b]=activeFilter.bounds,[i,j,k]=v.a,x=n%width,y=height-1-Math.floor(n/width)
   if(x<a[i]||x>=b[i]||y<a[j]||y>=b[j]||P[k]<a[k]||P[k]>=b[k])offset=0
  }
  const gray=Number.isFinite(value)?grayFor(value*gain+offset):0
  data[p++]=gray;data[p++]=gray;data[p++]=gray;data[p++]=255
 }
 ctx.putImageData(im,0,0);v.real=img;v.realKey=mapping;v.textureRevision=(v.textureRevision||0)+1
 return img
}

// Slicer coordinates refer to voxel centers, with Y up. Rows of Rx Ry Rz
// are the output unit vectors expressed in the original XYZ grid.
const oblique={axis:0,pan:[0,0],cursor:[0,0],pin:false,rotate:false,high:true,a:[0,1,2],on:false,angles:[0,0,0],offset:0,c:$('#sliceCanvas')}
const sliceAxes=['X','Y','Z','Position']
function sliceBasis(angles){
 const [x,y,z]=angles.map(a=>a*Math.PI/180)
 const cx=Math.cos(x),sx=Math.sin(x),cy=Math.cos(y),sy=Math.sin(y),cz=Math.cos(z),sz=Math.sin(z)
 return [[cy*cz,-cy*sz,sy],
  [cx*sz+sx*sy*cz,cx*cz-sx*sy*sz,-sx*cy],
  [sx*sz-cx*sy*cz,sx*cz+cx*sy*sz,cx*cy]]
  .map(row=>row.map(n=>Math.abs(n)<1e-14?0:n))
}
function sliceFrame(v=oblique){
 const [lo,hi]=viewBox()
 const [right,up,normal]=sliceBasis(v.angles)
 let min=0,max=0
 for(let i=0;i<3;i++){
  const a=(lo[i]-v.pivot[i])*normal[i],b=(hi[i]-1-v.pivot[i])*normal[i]
  min+=Math.min(a,b);max+=Math.max(a,b)
 }
 v.offset=clamp(v.offset,min,max)
 const center=v.pivot.map((p,i)=>p+normal[i]*v.offset-right[i]*v.cursor[0]-up[i]*v.cursor[1])
 Object.assign(v,{right,up,normal,center,lo,hi,w:hi[0]-lo[0],h:hi[1]-lo[1],min,max})
}
function syncSlice(){
 const v=oblique
 sliceFrame()
 sliceAxes.forEach((name,i)=>{
  const range=$('#sl'+name),field=$('#sl'+name+'Value'),n=i===3?v.offset:v.angles[i]
  range.min=field.min=i===3?v.min:-180
  range.max=field.max=i===3?v.max:180
  range.disabled=range.min===range.max
  range.value=n
  if(document.activeElement!==field)field.value=+n.toFixed(5)
  field.title=String(n)
 })
}
// A small continuous 3D phantom is used only for the built-in demonstration.
function demoGrid(){
 const blocks=[new Uint8Array(256*256*128)],data=blocks[0]
 let r=381
 for(let i=0;i<data.length;i++){
  r=(Math.imul(1664525,r)+1013904223)>>>0
  data[i]=116+(r>>>26)
 }
 for(const [a,b,c,size] of cells){
  const x=a/4,y=b/4,z=c/4,r=size/4
  for(let k=Math.max(0,Math.floor(z-r));k<=Math.min(127,z+r);k++)
   for(let j=Math.max(0,Math.floor(y-r));j<=Math.min(255,y+r);j++)
    for(let i=Math.max(0,Math.floor(x-r));i<=Math.min(255,x+r);i++){
     const d=Math.sqrt((i-x)**2+(j-y)**2+(k-z)**2)
     if(d<=r)data[k*65536+j*256+i]*=r-d<1.2 ? .35 : .92
    }
 }
 return {blocks,stride:[1,256,65536],shape:[256,256,128]}
}
// Sample the original XYZ lattice. HQ fits a local quadratic from the
// central voxel and its six axial neighbours (no extra smoothing pass).
function sliceSampler(v,hq){
 const data=volume||(v.demo??=demoGrid())
 const {blocks,stride:[sx,sy,sz],lut}=data
 const scale=volume?1:.25
 const [lx,ly,lz]=v.lo.map(x=>Math.floor(x*scale))
 const [hx,hy,hz]=v.hi.map(x=>Math.floor((x-1)*scale))
 const read=lut?n=>lut[blocks[n>>>23][n&(chunk-1)]]:n=>blocks[n>>>23][n&(chunk-1)]
 function curve(a,b,c,d){return .5*d*((c-a)+d*(a+c-2*b))}
 const [x0,y0,z0]=v.lo.map(n=>n-.5),[x1,y1,z1]=v.hi.map(n=>n-.5)
 return (x,y,z)=>{
  if(x<x0||x>=x1||y<y0||y>=y1||z<z0||z>=z1)return NaN
  x*=scale;y*=scale;z*=scale
  const i=Math.min(hx,Math.floor(x+.5)),j=Math.min(hy,Math.floor(y+.5)),k=Math.min(hz,Math.floor(z+.5))
  const p=i*sx+j*sy+k*sz,b=read(p)
  if(!hq)return b
  let result=b
  if(i!==x)result+=curve(i===lx?b:read(p-sx),b,i===hx?b:read(p+sx),x-i)
  if(j!==y)result+=curve(j===ly?b:read(p-sy),b,j===hy?b:read(p+sy),y-j)
  if(k!==z)result+=curve(k===lz?b:read(p-sz),b,k===hz?b:read(p+sz),z-k)
  return result
 }
}
// Match the appearance of a thick mean projection to one central slice.
// Estimate contrast on the central 80%, leaving raw intensities intact.
function stackContrast(raw,W,H,reference){
 const marginX=Math.floor(W/10),marginY=Math.floor(H/10)
 const step=Math.max(1,Math.ceil(Math.sqrt(W*H/10000)))
 let n=0,a=0,b=0,aa=0,bb=0
 for(let y=marginY;y<H-marginY;y+=step)for(let x=marginX;x<W-marginX;x+=step){
  const m=raw[x+y*W],s=reference(x,y)
  if(!Number.isFinite(m)||!Number.isFinite(s))continue
  n++
  const da=m-a,db=s-b
  a+=da/n;b+=db/n;aa+=da*(m-a);bb+=db*(s-b)
 }
 if(n<2||aa<=0||bb<=0)return null
 const gain=Math.sqrt(bb/aa)
 return {gain,bias:b-a*gain}
}
// Single-step mean projection. Traverse each row once, sharing every
// overlapping plane. With large stacks, resample only the outgoing edge.
function* slideMean(v,previous,stack,raw,sample,W,H,rows,shift,half,fill,x0,y0,dx,dy){
 const {center:C,right:A,up:B,normal:N}=v
 const edge=shift*half,count=2*half+1
 const incoming=stack.planes?.[edge+half],outgoing=previous.planes?.[half-edge]
 const {sum,valid}=stack,oldSum=previous.sum,oldValid=previous.valid
 const ox=(edge+shift)*N[0],oy=(edge+shift)*N[1],oz=(edge+shift)*N[2]
 const ex=edge*N[0],ey=edge*N[1],ez=edge*N[2]
 for(let j=0,p=0;j<H;j++){
  if(j&&j%rows===0)yield j/H
  const y=y0-j*dy
  const a=C[0]+y*B[0],b=C[1]+y*B[1],c=C[2]+y*B[2]
  for(let i=0;i<W;i++,p++){
   const x=x0+i*dx,X=a+x*A[0],Y=b+x*A[1],Z=c+x*A[2]
   const old=outgoing?outgoing[p]:sample(X-ox,Y-oy,Z-oz)
   let value=sample(X+ex,Y+ey,Z+ez)
   if(incoming){value=Math.fround(value);incoming[p]=value}
   let n=oldValid[p],total=oldSum[p]
   if(Number.isFinite(old)){total-=old;n--}
   if(Number.isFinite(value)){total+=value;n++}
   sum[p]=total;valid[p]=n
   raw[p]=n?(total+(count-n)*fill)/count:NaN
  }
 }
}
function* sampleSlice(v,preview,native=false){
 const {center:C,right:A,up:B,normal:N,w,h}=v
 const requested=clamp(Math.round(+$('#slImg').value)||1,1,1000),mode=$('#slMode').value
 // Unrotated slices use the same native XY grid and display mapping as Navigate.
 const axial=v.angles.every(a=>a===0)&&C[0]===v.lo[0]+Math.floor(w/2)&&C[1]===v.lo[1]+Math.floor(h/2)
 const xy=views[0]
 if(axial&&!crop&&!zRange&&C[2]===P[2]&&requested===+$('#depth').value&&mode===$('#mode').value){
  imageFor(xy,0,1,2)
  if(v.raw!==xy.raw||v.planeKey!=='navigate'){
   Object.assign(v,{raw:xy.raw,planeKey:'navigate',realKey:null,histogram:null,W:w,H:h,
    contrast:null,interactive:false,count:requested,stack:null})
  }
  return
 }
 const fit=Math.min(1,v.zoom??Math.min(v.c.clientWidth/w,v.c.clientHeight/h))
 const interactive=preview&&w*h*requested>160000
 const count=interactive?Math.min(requested,requested%2?3:4):requested
 const half=(count-1)/2,hq=v.high&&!interactive
 const ratio=native||axial&&requested===1?1:interactive?Math.min(fit,Math.sqrt(620000/(w*h*count))):fit
 const W=Math.max(1,Math.round(w*ratio)),H=Math.max(1,Math.round(h*ratio))
 const key=[...C,...v.angles,W,H,mode,count,hq,interactive].join()
 if(v.planeKey===key)return
 // Parallel stacks overlap when the wheel advances one or more whole slices.
 // Reuse only a completed stack. Never mutate the old one in a cancellable job.
 const reusable=!preview&&!native&&mode==='Mean'&&count>1&&W*H<=2097152
 const signature=reusable?[...v.pivot,...v.cursor,...v.angles,W,H,count,hq].join():null
 const previous=reusable&&v.stack?.signature===signature?v.stack:null
 const shift=previous?v.offset-previous.offset:NaN
 const roll=Number.isInteger(shift)&&Math.abs(shift)<count&&(previous.planes||Math.abs(shift)*2<=count)
 const work=roll?Math.max(1,2*Math.abs(shift)):count
 const rows=Math.max(1,Math.floor((hq?50000:160000)/(W*work)))
 if(!preview&&rows<H)yield 0
 const raw=new Float32Array(W*H),sample=sliceSampler(v,hq)
 const x0=.5*w/W-.5-Math.floor(w/2),y0=h-.5-.5*h/H-Math.floor(h/2)
 const dx=w/W,dy=h/H
 const mean=mode==='Mean',max=mode==='Max',fill=volume?.center??128
 const stack=reusable?{signature,offset:v.offset,sum:new Float64Array(W*H),valid:new Uint16Array(W*H)}:null
 // Retain at most 48 MiB of contributions. Overlapping planes are immutable.
 const planes=stack&&W*H*count<=12582912?Array.from({length:count},(_,i)=>
  (roll&&previous.planes?.[i+shift])||new Float32Array(W*H)):null
 if(stack)stack.planes=planes
 const enter=shift>0?half-shift+1:-half,leave=shift>0?-half-shift:half+1
 const first=roll?enter:-half,end=roll?enter+Math.abs(shift):half+1
 if(roll&&Math.abs(shift)===1){
  yield* slideMean(v,previous,stack,raw,sample,W,H,rows,shift,half,fill,x0,y0,dx,dy)
 }else for(let j=0,p=0;j<H;j++){
  if(!preview&&j&&j%rows===0)yield j/H
  const y=y0-j*dy
  const a=C[0]+y*B[0],b=C[1]+y*B[1],c=C[2]+y*B[2]
  for(let i=0;i<W;i++){
   const x=x0+i*dx
   const X=a+x*A[0],Y=b+x*A[1],Z=c+x*A[2]
   if(!half){raw[p++]=sample(X,Y,Z);continue}
   let n=0,sum=mean?0:max?-Infinity:Infinity
   if(roll){
    sum=previous.sum[p];n=previous.valid[p]
    for(let k=leave;k<leave+Math.abs(shift);k++){
     const old=planes?previous.planes[k+half+shift][p]:sample(X+k*N[0],Y+k*N[1],Z+k*N[2])
     if(Number.isFinite(old)){sum-=old;n--}
    }
   }
   for(let k=first;k<end;k++){
    const d=interactive&&half?k*(requested-1)/(2*half):k
    let value=sample(X+d*N[0],Y+d*N[1],Z+d*N[2])
    if(planes){value=Math.fround(value);planes[k+half][p]=value}
    if(!Number.isFinite(value))continue
    n++;sum=mean?sum+value:max?Math.max(sum,value):Math.min(sum,value)
   }
   if(stack){stack.sum[p]=sum;stack.valid[p]=n}
   raw[p++]=n?(mean?(sum+(count-n)*fill)/count:sum):NaN
  }
 }
 let contrast=null
 if(mean&&requested>4){
  const central=sliceSampler(v,false)
  contrast=stackContrast(raw,W,H,(i,j)=>{
   const x=x0+i*dx,y=y0-j*dy
   return central(C[0]+x*A[0]+y*B[0],C[1]+x*A[1]+y*B[1],C[2]+x*A[2]+y*B[2])
  })
 }
 if(!preview&&!native)v.stack=stack
 Object.assign(v,{raw,planeKey:key,realKey:null,histogram:null,W,H,contrast,interactive,count})
}


// Orthographic overview in source coordinates. Intersect all twelve box edges
// with the current plane so the outline follows both tilt and position.
function sliceOverview(v){
 const canvas=$('#sliceOverview'),g=canvas.getContext('2d')
 const {center,lo,hi,normal,right,up}=v
 const mid=lo.map((a,i)=>(a+hi[i]-1)/2)
 const scale=200/Math.hypot(...hi.map((a,i)=>a-lo[i]))
 const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
 const diff=(a,b)=>a.map((x,i)=>x-b[i])
 function project(p){
  const [x,y,z]=diff(p,mid)
  return [148+scale*(.82*x-.572*y),121+scale*(.32*x+.46*y-.828*z)]
 }
 const corners=Array.from({length:8},(_,mask)=>lo.map((a,i)=>mask&(1<<i)?hi[i]-.5:a-.5))
 const polygon=[]
 g.clearRect(0,0,296,244)
 g.lineWidth=2;g.strokeStyle='#8093a8';g.beginPath()
 for(let n=0;n<8;n++)for(let bit of [1,2,4]){
  if(n&bit)continue
  const a=corners[n],b=corners[n|bit]
  g.moveTo(...project(a));g.lineTo(...project(b))
  const d=dot(diff(a,center),normal),e=dot(diff(b,center),normal)
  if(d!==e&&d*e<=0)polygon.push(a.map((x,i)=>x+(b[i]-x)*d/(d-e)))
 }
 g.stroke()
 if(polygon.length){
  const mean=lo.map((_,i)=>polygon.reduce((t,p)=>t+p[i],0)/polygon.length)
  const angle=p=>Math.atan2(dot(diff(p,mean),up),dot(diff(p,mean),right))
  polygon.sort((a,b)=>angle(a)-angle(b))
  g.beginPath();for(const p of polygon)g.lineTo(...project(p))
  g.closePath();g.fillStyle='#60ebcb48';g.fill()
  g.strokeStyle='#70f4d8';g.lineWidth=3;g.stroke()
 }
 const origin=project(cursorXYZ(v))
 g.fillStyle='#ffbb73';g.beginPath();g.arc(...origin,4,0,2*Math.PI);g.fill()
 // A short normal indicates the direction of increasing Position.
 g.beginPath();g.moveTo(...origin)
 g.lineTo(...project(cursorXYZ(v).map((a,i)=>a+normal[i]*35/scale)))
 g.strokeStyle='#ffbb73';g.stroke()
 g.font='bold 19px Consolas';g.textAlign='center';g.textBaseline='middle'
 for(let i=0;i<3;i++){
  const p=mid.slice();p[i]=hi[i]-.5+14/scale
  g.fillStyle='#d2deec';g.fillText(axes[i],...project(p))
 }
}


$('#sliceMap').onclick=()=>{
 const map=$('#sliceOverview')
 map.hidden=!map.hidden
 $('#sliceMap').classList.toggle('on',!map.hidden)
 $('#sliceMap').setAttribute('aria-pressed',!map.hidden)
 if(!map.hidden)sliceOverview(oblique)
}
function paintSlicer(panning=false){
 const v=oblique
 const {c,w,h,W,H}=v
 const img=mappedPlane(v,W,H)
 const width=c.clientWidth,height=c.clientHeight
 if(c.width!==width)c.width=width
 if(c.height!==height)c.height=height
 const fit=v.fit=Math.min(width/w,height/h),s=v.zoom??fit,x=(width-w*s)/2+v.pan[0],y=(height-h*s)/2+v.pan[1]
 const g=c.getContext('2d')
 g.clearRect(0,0,width,height)
 g.imageSmoothingEnabled=v.high||s<2||v.interactive
 g.drawImage(img,x,y,w*s,h*s)
 syncZoom()
 const cx=x+(Math.floor(w/2)+.5)*s,cy=y+(h-Math.floor(h/2)-.5)*s
 v.screen={cx,cy,s,x,y}
 modelOverlay(v);sliceAnnotations(v,g);scaleBar(v,g,0,height,s)
 if(!$('#sliceOverview').hidden)sliceOverview(v)
 g.fillStyle='#64dec8'
 const mx=cx+v.cursor[0]*s,my=cy-v.cursor[1]*s
 for(const d of [-15,5]){g.fillRect(mx+d,my,10,1);g.fillRect(mx,my+d,1,10)}
 $('#sliceTitle').textContent=v.angles.map((a,i)=>axes[i]+' '+a.toFixed(2)+'°').join('   ')+'   ·   '+v.offset.toFixed(2)+' vox'
 $('#world').textContent='Cursor XYZ   '+cursorXYZ(v).map(n=>n.toFixed(2)).join('   ')
 $('#local').textContent=W+' × '+H+(v.interactive?' · Preview':'')+' · Img '+v.count
 $('#state').textContent=measuring?'SLICER · MEASURE':draw?'SLICER · DRAW ROI':pending?'SLICER · ENTER / ESC':crop?'SLICER · ROI':'SLICER'
 fitMarkers(false,g,p=>sliceScreen(v,p.map(x=>x+.5)))
 if(!panning)refreshImagePanel()
}
let sliceFrameId=0,sliceTimer=0,sliceJob=null,sliceTask=0
function cancelRefinement(){
 ahead=null
 clearTimeout(sliceTask);pendingChunk=null
 scrolling=queuedPosition=false
 sliceJob=null
}
function refineSlice(){
 if(!sliceJob)return
 const start=performance.now()
 let step
 do{step=sliceJob.next()}while(!step.done&&performance.now()-start<7)
 if(step.done){
  sliceJob=null
  paintSlicer()
  prepareNext(1)
 }else{
  $('#local').textContent='Refining · '+Math.round(step.value*100)+'%'
  scheduleChunk(refineSlice)
 }
}
function previewSlice(){
 sampleSlice(oblique,true).next()
 paintSlicer()
}
// Coalesce position input without restarting a partly computed stack on each tick.
// Capture the sampling geometry and publish completed frames only.
let scrolling=false,queuedPosition=false
// Yield to input between chunks without the nested timer minimum delay.
let pendingChunk=null
const sliceChannel=new MessageChannel()
sliceChannel.port1.onmessage=()=>{
 const resume=pendingChunk
 pendingChunk=null
 if(resume)resume()
}
function scheduleChunk(resume){
 if(!pendingChunk)sliceChannel.port2.postMessage(0)
 pendingChunk=resume
}
// Prepare one adjacent mean projection in the last scroll direction.
// Keep the generator so a wheel event can resume even a partial computation.
let ahead=null
function prepareNext(direction){
 const v=oblique
 if(!direction||!v.stack||v.interactive||v.W*v.H>1100000)return
 const frame={...v,offset:v.offset+direction}
 sliceFrame(frame)
 if(frame.offset!==v.offset+direction)return
 const job=sampleSlice(frame,false)
 ahead={job,frame}
 function warm(){
  const start=performance.now()
  do{
   if(job.next().done)return
  }while(performance.now()-start<4)
  scheduleChunk(warm)
 }
 scheduleChunk(warm)
}
function queuePosition(candidate=null){
 queuedPosition=true
 if(scrolling)return
 scrolling=true
 scheduleChunk(()=>{
  queuedPosition=false
  const hit=candidate&&candidate.frame.offset===oblique.offset
  const frame=hit?candidate.frame:{...oblique}
  const direction=Math.sign(frame.offset-oblique.stack?.offset)
  const job=hit?candidate.job:sampleSlice(frame,false)
  sliceJob=job
  function advance(){
   const start=performance.now()
   do{
    if(job.next().done){
     sliceJob=null;scrolling=false
     for(const key of ['raw','planeKey','realKey','histogram','W','H','contrast','interactive','count','stack'])
      oblique[key]=frame[key]
     // Paint using the coordinates of the completed image, even if the
     // slider has already advanced to the next requested position.
     if(queuedPosition){
      const {offset,center}=oblique
      oblique.offset=frame.offset;oblique.center=frame.center
      try{paintSlicer(true)}finally{Object.assign(oblique,{offset,center})}
      queuePosition()
     }else{
      paintSlicer()
      prepareNext(direction)
     }
     return
    }
   }while(performance.now()-start<10)
   scheduleChunk(advance)
  }
  advance()
 })
}
function requestSlice(position=false){
 if(position&&oblique.raw){
  const candidate=ahead&&+$('#slImg').value===oblique.count&&$('#slMode').value==='Mean'?ahead:null
  if(!scrolling){
   cancelAnimationFrame(sliceFrameId);sliceFrameId=0
   clearTimeout(sliceTimer);sliceTimer=0
   cancelRefinement()
  }
  queuePosition(candidate);return
 }
 cancelRefinement()
 if(!sliceFrameId)sliceFrameId=requestAnimationFrame(()=>{sliceFrameId=0;previewSlice()})
 clearTimeout(sliceTimer)
 sliceTimer=setTimeout(finishSlice,95)
}
function finishPosition(){
 if(!scrolling)finishSlice()
}
function finishSlice(keepImage=false){
 cancelAnimationFrame(sliceFrameId);sliceFrameId=0;clearTimeout(sliceTimer);sliceTimer=0
 cancelRefinement()
 if(!oblique.on)return
 syncSlice()
 const job=sampleSlice(oblique,false)
 if(job.next().done){paintSlicer();return}
 if(keepImage!==true||!oblique.raw)previewSlice()
 else paintSlicer()
 sliceJob=job
 sliceTask=setTimeout(refineSlice,0)
}
function setSliceValue(i,n){
 const v=oblique
 if(i===3)v.offset=clamp(n,v.min,v.max)
 else v.angles[i]=clamp(n,-180,180)
 syncSlice();requestSlice(i===3)
}
sliceAxes.forEach((name,i)=>{
 const row=document.createElement('div'),id='sl'+name
 row.innerHTML='<label for="'+id+'">'+name+(i===3?' · vox':' · °')+'</label><input id="'+id+'Value" aria-label="'+name+' value" type="number" step="any"><input id="'+id+'" type="range" step="any">'
 $('#sliceRows').append(row)
 const range=$('#'+id),field=$('#'+id+'Value')
 row.addEventListener('pointerdown',e=>{
  if(e.button!==0)return
  setAxis(i)
  if(e.target!==field&&e.target!==range){
   e.preventDefault();range.focus({preventScroll:true})
  }
 },true)
 row.onclick=e=>{if(e.target!==field)setAxis(i)}
 moveSlider(range,i)
 range.onfocus=()=>setAxis(i)
 range.oninput=()=>{setAxis(i);setSliceValue(i,range.valueAsNumber)}
 range.onchange=i===3?finishPosition:finishSlice
 field.onfocus=()=>{setAxis(i);field.select()}
 field.onblur=()=>{
  if(Number.isFinite(field.valueAsNumber))setSliceValue(i,field.valueAsNumber)
  finishSlice(i===3)
 }
 field.onkeydown=e=>{
  if(e.key==='Enter'||e.key==='Escape'){e.stopPropagation();e.preventDefault();if(e.key==='Escape')field.value=field.title;field.blur()}
 }
 range.onkeydown=e=>{
  if(e.code.startsWith('Numpad'))return
  if(!['ArrowLeft','ArrowRight','ArrowDown','ArrowUp'].includes(e.key))return
  e.preventDefault()
  setSliceValue(i,range.valueAsNumber+(['ArrowLeft','ArrowDown'].includes(e.key)?-1:1)*(e.shiftKey ? .01:.1))
 }
})
function resetSlicer(entering=false){
 const v=oblique,[lo,hi]=viewBox()
 // Keep P as the rotation pivot. The sampled origin is the volume/ROI midpoint,
 // including the upper middle voxel for even dimensions (see sampleSlice).
 v.cursor=[0,1].map(i=>P[i]-Math.floor((lo[i]+hi[i])/2))
 const xy=views[0]
 v.zoom=entering===true?xy.zoom:null
 v.pan=entering===true?xy.pan.slice():[0,0]
 v.angles=[0,0,0];v.offset=0;v.pivot=P.slice();finishSlice()
}
function slicerMode(on){
 if(on)painting=false
 $('#scopeBack').disabled=on
 const v=oblique
 if(v.on===on)return
 if(drag||on&&(pending||draw||exporting))return
 if(!on){
  if(draw||pending)exitPicking()
  if(ruler?.waiting)ruler=null
 }
 pointFit=null;alignHint();v.on=on
 document.body.classList.toggle('slicing',on)
 $('#slicer').classList.toggle('on',on);$('#slicer').setAttribute('aria-pressed',on)
 $('#slicePanel').hidden=$('#sliceViewport').hidden=!on
 if(on){
  measuring=false;ruler=null;updatePanel()
  v.previous=imageView;imageView=v
  setAxis(0)
  showTool('slicePanel');$('#nav').classList.remove('on')
  $('aside').scrollTop=0
  $('#slImg').value=$('#depth').value
  $('#slMode').value=$('#mode').value
  resetSlicer(true)
 }else{
  showTool(modOn?'modInspector':measuring?'measurePanel':mainView()===views[2]?'scenePanel':'');viewDrag=null;imageView=v.previous
  v.stack=v.raw=v.real=v.histogram=v.planeKey=null;v.interactive=false;finishSlice();render()
 }
}
$('#slicer').onclick=()=>slicerMode(!oblique.on)
$('#sliceReset').onclick=()=>resetSlicer()
$('#sliceClose').onclick=()=>slicerMode(false)
oblique.c.onwheel=e=>{
 if(drag){e.preventDefault();return}
 if(!e.deltaY||e.ctrlKey)return
 e.preventDefault()
 setSliceValue(3,oblique.offset+Math.sign(e.deltaY)*(e.shiftKey ? .1:1))
}
// View coordinates increase rightward and upward. The cursor is a point in
// the sampled plane, while pan is a display offset in CSS pixels.
function cursorXYZ(v){
 return v.center.map((a,i)=>a+v.cursor[0]*v.right[i]+v.cursor[1]*v.up[i])
}
function setAxis(i,focus=false){
 oblique.axis=i
 Array.from($('#sliceRows').children).forEach((row,j)=>row.classList.toggle('activeAxis',j===i))
 if(focus)$('#sl'+sliceAxes[i]).focus({preventScroll:true})
}
function adjustAxis(i,delta){
 setAxis(i)
 setSliceValue(i,delta===null?0:(i===3?oblique.offset:oblique.angles[i])+delta)
}
function axisKeys(e){
 if(e.ctrlKey||e.metaKey||e.altKey)return false

 if(e.target.matches('input:not([type=range]),textarea,select'))return false
 if((e.code==='Digit0'||e.key==='0')&&!e.shiftKey){
  e.preventDefault();adjustAxis(oblique.axis,null);return true
 }
 if(e.key==='['||e.key===']'){
  e.preventDefault();changeImg(e.key===']'?1:-1);return true
 }
 const key=e.code.replace(/^Numpad/,'')
 const nudges={'0':null,1:-15,3:15,2:-.5,8:.5,4:-.1,6:.1}
 if(!e.code.startsWith('Numpad')||(!Object.hasOwn(nudges,key)&&!(e.shiftKey&&key==='9')))return false
 e.preventDefault()
 const turn={4:[0,-1,0],6:[0,1,0],2:[-1,0,0],8:[1,0,0],9:[0,0,1],3:[0,0,-1]}
 if(e.shiftKey&&turn[key])rotateView(...turn[key])
 else adjustAxis(oblique.axis,nudges[key])
 return true
}
// Compose incremental rotations in viewer coordinates, then recover the
// equivalent Rx Ry Rz angles. Keep the nearest Euler branch across ±90°.
function rotateView(dx,dy,dz,pose=null){
 const v=pose||oblique,old=v.angles
 const m=sliceBasis(old),r=sliceBasis([dx,dy,dz])
 const [a,b,c]=r.map(row=>[0,1,2].map(i=>row[0]*m[0][i]+row[1]*m[1][i]+row[2]*m[2][i]))
 const deg=180/Math.PI,wrap=n=>((n+540)%360)-180
 const cy=Math.hypot(a[0],a[1])
 let next
 if(cy<1e-9){
  const sign=Math.sign(a[2])
  next=[old[0],90*sign,wrap(Math.atan2(b[0],b[1])*deg-sign*old[0])]
 }else{
  next=[Math.atan2(-b[2],c[2])*deg,Math.atan2(a[2],cy)*deg,Math.atan2(-a[1],a[0])*deg]
  const alt=[wrap(next[0]+180),wrap(180-next[1]),wrap(next[2]+180)]
  const distance=q=>q.reduce((sum,n,i)=>sum+wrap(n-old[i])**2,0)
  if(distance(alt)<distance(next))next=alt
 }
 if(pose){pose.angles=next;queueView();return}
 const point=cursorXYZ(v)
 v.angles=next
 v.pivot=point.map((p,i)=>p-c[i]*v.offset)
 syncSlice();requestSlice()
}
function toggleSliceTool(button,on){
 button.classList.toggle('on',on)
 button.setAttribute('aria-pressed',String(on))
}
function locateCursor(point,uv,pinned){
 const v=oblique
 v.cursor=pinned?[0,0]:uv
 v.pivot=point.map((p,i)=>p-v.normal[i]*v.offset)
 if(pinned)v.pan=[0,0]
 finishSlice()
}
$('#slPin').onclick=()=>{
 const v=oblique
 v.pin=!v.pin;toggleSliceTool($('#slPin'),v.pin)
 if(v.pin)locateCursor(cursorXYZ(v),[0,0],true)
}
$('#slRotate').onclick=()=>{
 const v=oblique
 v.rotate=!v.rotate;toggleSliceTool($('#slRotate'),v.rotate)

 v.c.style.cursor=v.rotate?'grab':'crosshair'
}
$('#pseudoHR').onclick=$('#slHigh').onclick=()=>{
 const v=oblique
 v.high=!v.high;toggleSliceTool($('#slHigh'),v.high)
 toggleSliceTool($('#pseudoHR'),v.high)
 render()
}
$('#slImg').onchange=e=>{
 e.target.value=clamp(Math.round(+e.target.value)||1,1,1000)
 $('#slMode').value='Mean'
 finishSlice()
}
function changeImg(delta){
 const input=$('#slImg')
 input.value=clamp((Math.round(+input.value)||1)+delta,1,1000)
 $('#slMode').value='Mean'
 requestSlice()
}
$('#slImg').addEventListener('wheel',e=>{
 if(!e.deltaY||e.ctrlKey)return
 e.preventDefault();changeImg(-Math.sign(e.deltaY))
},{passive:false})
$('#slMode').onchange=finishSlice
$('#slImg').onkeydown=e=>{if(e.key==='Enter')e.target.blur()}
function moveSlider(el,i){
 let hold=null
 const change=n=>{
  if(i!==null)setSliceValue(i,n)
  else{el.value=n;el.dispatchEvent(new Event('input',{bubbles:true}))}
 }
 el.onpointerdown=e=>{
  if(e.button!==0||hold)return
  e.preventDefault();el.focus({preventScroll:true})
  el.setPointerCapture(e.pointerId)
  if(i!==null)setAxis(i)
  const rect=el.getBoundingClientRect(),length=Math.max(1,rect.width-16)
  const span=+el.max-+el.min,step=span/length
  const pos=e.clientX-rect.left-8
  if(!e.shiftKey&&Math.abs(pos-(el.valueAsNumber-el.min)/step)>9)change(+el.min+pos*step)
  hold={x:e.clientX,step}
 }
 el.onpointermove=e=>{
  if(!hold||!el.hasPointerCapture(e.pointerId))return
  const step=e.shiftKey?(i===null?hold.step*.05:.01):hold.step
  change(el.valueAsNumber+(e.clientX-hold.x)*step)
  hold.x=e.clientX
 }
 el.onlostpointercapture=()=>{if(hold&&i!==null)(i===3?finishPosition:finishSlice)();hold=null}
 el.addEventListener('wheel',e=>{
  if(e.ctrlKey||!e.deltaY)return
  e.preventDefault()
  const dir=-Math.sign(e.deltaY)
  if(i!==null){
   el.focus({preventScroll:true})
   adjustAxis(i,dir*(e.shiftKey ? .01:1))
  }else{
   const step=el.id==='gamma' ? .05:el.id==='bright'?1:(el.max-el.min)/200
   change(el.valueAsNumber+dir*step*(e.shiftKey ? .1:1))
  }
 },{passive:false})
}
for(const key of ['black','white','gamma','bright'])moveSlider($('#'+key),null)
let viewDrag=null

// Annotation positions are XYZ grid edges. Slicer samples use integer voxel centers.
function sliceExtents(m){
 return sliceBasis(m.sliceFrame.angles).slice(0,2).map(axis=>axis.reduce((n,a,i)=>n+a*(m.end[i]-m.start[i]),0))
}
function sliceCorners(m){
 const [a]=sliceExtents(m),[axis]=sliceBasis(m.sliceFrame.angles)
 return [m.start,m.start.map((x,i)=>x+a*axis[i]),m.end,m.end.map((x,i)=>x-a*axis[i])]
}
function validSliceMeasurement(m){
 const triple=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite)
 const f=m.sliceFrame
 if(!triple(f?.angles)||!triple(f?.center)||!triple(m.start)||!triple(m.end))return false
 return [m.start,m.end].every(p=>Math.abs(sliceDepth(f,p))<1e-5)
}
function sliceDepth(f,p){
 const normal=f.normal||sliceBasis(f.angles)[2]
 return normal.reduce((s,a,i)=>s+a*(p[i]-.5-f.center[i]),0)
}
function slicePoint(e,v){
 const {cx,cy,s}=v.screen,x=(e.offsetX-cx)/s,y=(cy-e.offsetY)/s
 return v.center.map((n,i)=>n+.5+x*v.right[i]+y*v.up[i])
}
function sliceInside(v,p){return p.every((n,i)=>n>=v.lo[i]&&n<=v.hi[i])}
function sliceScreen(v,p){return modProject(v,p.map(n=>n-.5)).slice(0,2)}
function sliceAnnotations(v,g){
 g.save()
 g.lineWidth=1.7;g.font='bold 12px Consolas'
 function outline(points,color){
  g.strokeStyle=color;g.beginPath()
  for(const p of points)g.lineTo(...p)
  g.closePath();g.stroke()
 }
 // Intersect the twelve parent-box edges with the oblique plane.
 if(!crop&&visible()){
  const pts=[]
  for(let k=0;k<8;k++)for(let i=0;i<3;i++)if(!(k>>i&1)){
   const a=R[0].map((_,j)=>R[k>>j&1][j]),b=a.slice()
   b[i]=R[1][i]
   const x=sliceDepth(v,a),y=sliceDepth(v,b)
   if(Math.abs(x)<1e-7)pts.push(sliceScreen(v,a))
   if(Math.abs(y)<1e-7)pts.push(sliceScreen(v,b))
   if(x*y<0)pts.push(sliceScreen(v,a.map((n,j)=>n+(b[j]-n)*x/(x-y))))
  }
  if(pts.length>=3){
   const [x,y]=[0,1].map(i=>pts.reduce((sum,p)=>sum+p[i],0)/pts.length)
   const angle=p=>Math.atan2(p[1]-y,p[0]-x)
   outline(pts.sort((a,b)=>angle(a)-angle(b)),'#ffab57')
  }
 }
 if(drag?.sliceROI)outline(sliceCorners(drag.sliceROI).map(p=>sliceScreen(v,p)),'#ffab57')
 const m=ruler
 if(measuring&&m?.space&&[m.start,m.end].every(p=>Math.abs(sliceDepth(v,p))<.501&&sliceInside(v,p))){
  const [a,b]=[m.start,m.end].map(p=>sliceScreen(v,p))
  if(m.box)outline(sliceCorners(m).map(p=>sliceScreen(v,p)),'#ff89ed')
  if(m.box||m.waiting)g.setLineDash([4,3])
  g.strokeStyle='#ff89ed';g.beginPath();g.moveTo(...a);g.lineTo(...b);g.stroke();g.setLineDash([])
  g.fillStyle='#ffaff5'
  for(const p of [a,b]){g.beginPath();g.arc(...p,4,0,2*Math.PI);g.fill()}
  const label=measureText(m),w=g.measureText(label).width+12,x=clamp((a[0]+b[0]-w)/2,1,g.canvas.width-w),y=clamp((a[1]+b[1])/2-25,0,g.canvas.height-21)
  g.fillStyle='#28152cf5';g.fillRect(x,y,w,20);g.fillStyle='#ffb0f4';g.fillText(label,x+6,y+14)
 }
 g.restore()
}
function sliceStart(e,v){
 if(modOn||e.altKey||!(measuring&&[0,1].includes(e.button)||draw&&e.button===0))return false
 e.preventDefault();v.c.focus({preventScroll:true})
 const p=slicePoint(e,v)
 if(!sliceInside(v,p))return true
 const frame={angles:v.angles.slice(),center:v.center.slice()}
 const line={start:p,end:p.slice(),sliceFrame:frame}
 if(measuring){
  if(e.button===1&&ruler?.sliceFrame&&ruler.waiting&&Math.abs(sliceDepth(ruler.sliceFrame,p))<1e-6){
   ruler.end=p;ruler.waiting=false;commitMeasure();return true
  }
  const edit=e.button===0&&ruler?.sliceFrame&&!ruler.waiting&&JSON.stringify(frame)===JSON.stringify(ruler.sliceFrame)
  let grip=edit&&['start','end'].find(k=>{
   const [x,y]=sliceScreen(v,ruler[k])
   return Math.hypot(e.offsetX-x,e.offsetY-y)<8
  })
  if(edit&&!grip){
   const [a,b]=[ruler.start,ruler.end].map(q=>sliceScreen(v,q))
   const [x,y]=[e.offsetX,e.offsetY],dx=b[0]-a[0],dy=b[1]-a[1]
   const t=clamp(((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy),0,1)
   if(ruler.box?(x-a[0])*(x-b[0])<0&&(y-a[1])*(y-b[1])<0:Math.hypot(x-a[0]-dx*t,y-a[1]-dy*t)<6)grip='move'
  }
  if(!grip)ruler={...line,v:views[2],folder,checked:false,space:true,box:e.button===0,waiting:e.button===1,
    location:p.map((n,i)=>clamp(Math.floor(n),v.lo[i],v.hi[i]-1)),region:crop?copy(R):null,bounds:copy(viewBox()),mode:$('#slMode').value,thickness:clamp(Math.round(+$('#slImg').value)||1,1,1000)}
  if(e.button===1){paintSlicer(true);return true}
  drag={id:e.pointerId,sliceMeasure:true,anchor:p,grip:grip||'end',before:grip?geometry(ruler):null}
 }else drag={id:e.pointerId,sliceROI:line}
 v.c.setPointerCapture(e.pointerId)
 return true
}
function sliceMotion(e,v,finish=false){
 if(!drag||drag.id!==e.pointerId||!(drag.sliceROI||drag.sliceMeasure))return false
 const d=drag,p=slicePoint(e,v)
 if(sliceInside(v,p)){
  if(d.grip==='move'){
   const shifted=[d.before.start,d.before.end].map(q=>q.map((x,i)=>x+p[i]-d.anchor[i]))
   if(shifted.every(q=>sliceInside(v,q)))[ruler.start,ruler.end]=shifted
  }else if(d.sliceMeasure)ruler[d.grip]=p
  else d.sliceROI.end=p
 }
 if(!finish){paintSlicer(true);return true}
 drag=null
 if(e.type!=='pointerup'){
  if(d.sliceMeasure){if(d.before)Object.assign(ruler,d.before);else ruler=null}
  render();return true
 }
 if(d.sliceMeasure){commitMeasure(d.before);return true}
 if(sliceExtents(d.sliceROI).every(n=>Math.abs(n)>.25)){
  // Store the smallest grid-aligned box containing the oriented Img stack.
  const corners=sliceCorners(d.sliceROI),half=(clamp(Math.round(+$('#slImg').value)||1,1,1000)-1)/2
  R=[0,1].map(t=>v.normal.map((n,i)=>{
   const vals=corners.map(q=>q[i]),margin=half*Math.abs(n)
   return t?clamp(Math.ceil(Math.max(...vals)+margin-1e-8),v.lo[i]+1,v.hi[i]):
    clamp(Math.floor(Math.min(...vals)-margin+1e-8),v.lo[i],v.hi[i]-1)
  }))
  draw=false;pending=true;picked=true;centerROI()
 }
 render();return true
}
oblique.c.onauxclick=e=>{if(e.button===1&&measuring)e.preventDefault()}
oblique.c.onpointerdown=e=>{
 if(pointFit&&!pointFit.view&&e.button===0){
  fitPick(false,slicePoint(e,oblique).map(x=>x-.5),oblique.angles);return
 }
 if(drag||sliceStart(e,oblique))return
 if(viewDrag||![0,1,2].includes(e.button))return
 const v=oblique
 e.preventDefault();v.c.focus({preventScroll:true});v.c.setPointerCapture(e.pointerId)
 viewDrag={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false,mode:e.button===1||!v.rotate?'pan':e.button===2||e.altKey?'roll':'turn'}
 v.c.style.cursor='grabbing'
}
oblique.c.oncontextmenu=e=>e.preventDefault()
oblique.c.onpointermove=e=>{
 if(sliceMotion(e,oblique))return
 if(!drag&&measuring&&ruler?.sliceFrame&&ruler.waiting){
  const p=slicePoint(e,oblique)
  if(sliceInside(oblique,p)&&Math.abs(sliceDepth(ruler.sliceFrame,p))<1e-6){ruler.end=p;paintSlicer(true)}
  return
 }
 const d=viewDrag,v=oblique
 if(!d||d.id!==e.pointerId)return
 const dx=e.clientX-d.x,dy=e.clientY-d.y
 if(!d.moved&&Math.hypot(dx,dy)<2)return
 d.moved=true;d.x=e.clientX;d.y=e.clientY
 const factor=e.shiftKey ? .08:1
 if(d.mode==='pan'){
  if(v.pin)return
  const {s}=v.screen
  const limitX=(v.c.width+v.w*s)/2-20,limitY=(v.c.height+v.h*s)/2-20
  v.pan=[clamp(v.pan[0]+dx*factor,-limitX,limitX),clamp(v.pan[1]+dy*factor,-limitY,limitY)]
  paintSlicer(true)
 }else{
  const step=180/Math.max(200,Math.min(v.c.width,v.c.height))*factor
  if(d.mode==='roll')rotateView(0,0,-dx*step)
  else rotateView(dy*step,dx*step,0)
 }
}
oblique.c.onpointercancel=e=>sliceMotion(e,oblique,true)
oblique.c.onpointerup=e=>{
 if(sliceMotion(e,oblique,true))return
 const d=viewDrag,v=oblique
 if(!d||d.id!==e.pointerId)return
 if(!d.moved&&e.button===0){
  if(modOn&&!v.rotate){
   modClick(e,v)
   if(e.defaultPrevented)return
  }
  const {cx,cy,s}=v.screen,uv=[(e.offsetX-cx)/s,(cy-e.offsetY)/s]
  const point=v.center.map((n,i)=>n+uv[0]*v.right[i]+uv[1]*v.up[i])
  if(point.every((n,i)=>n>=v.lo[i]&&n<=v.hi[i]-1))locateCursor(point,uv,v.pin)
 }else if(d.mode!=='pan')finishSlice()
}
oblique.c.onlostpointercapture=e=>{
 sliceMotion(e,oblique,true)
 viewDrag=null
 oblique.c.style.cursor=oblique.rotate?'grab':'crosshair'
}


// Histogram uses projected source values before clipping and overlays.
function sliceStats(v){
 const [i,j]=v.a,[l,u]=v===oblique?[[0,0],[v.W,v.H]]:viewBox(),key=[l[i],l[j],u[i],u[j]].join()
 const width=v===oblique?v.W:D[i],height=v===oblique?v.H:D[j]
 if(v.histogram?.key===key)return v.histogram
 let {bins,min,max,count}=Science.histogram(v.raw,width,height,l,u,i,j)
 if(!count){min=black;max=white}
 return v.histogram={key,bins,min,max,count}
}
$('#autoLevels').onclick=()=>{
 const {min,max,bins,count}=sliceStats(imageView)
 if(!count)return
 function percentile(q){
  let sum=0
  for(let n=0;n<256;n++)if((sum+=bins[n])>count*q)return min+(max-min)*n/255
 }
 const a=percentile(.005),b=percentile(.995)
 if(a<b)setLevels(a,b)
 else if(min<max)setLevels(min,max)
 else {const delta=Math.max(.5,Math.abs(min)*1e-6);setLevels(min-delta,max+delta)}
 $('#bright').value=brightness=0;syncSliders();render()
}
const hist=$('#hist')
let domain,grip
