// Remote browser path. Geometry stays in original, zero-based XYZ throughout.
let streamBytes=0
const streamJobs=new Map(),streamCache=new Map()
let streamSize=0
function streamStatus(message=''){
 const text='HPC · '+(streamBytes/1048576).toFixed(1)+' MiB · '+(message|| (streamJobs.size?'Refining…':'3D preview'))
 for(const id of ['streamNav','streamView']){
  const el=document.getElementById(id)
  if(el)el.textContent=text
 }
}
for(const [target,id] of [['status','streamNav'],['rvRead','streamView']]){
 const el=document.createElement('small')
 el.id=id;el.style.cssText='display:block;color:#72d5d4;font:11px monospace'
 el.title='Density payload only. Z profile samples every source Z. 3D uses a sampled grid. 2D refines from source.'
 document.getElementById(target).after(el)
}
streamStatus()
async function streamRead(ref,spec,signal){
 const res=await fetch('/remote/stream',{method:'POST',headers:{'X-TomoSpace':local.key},signal,
  body:JSON.stringify({index:ref.index,stamp:ref.stamp,...spec})})
 if(!res.ok)throw Error((await res.text()).slice(0,110)||'Server error '+res.status)
 const buf=await res.arrayBuffer()
 streamBytes+=buf.byteLength;streamStatus()
 return {buf,...JSON.parse(res.headers.get('X-Grid')||'{}')}
}
async function streamFile(t,signal){
 const f=await middleFile(t,signal)
 const header=await f.slice(0,1024).arrayBuffer()
 return {name:t.name,size:f.size,lastModified:+t.stamp.split(',')[1],slice:()=>({arrayBuffer:async()=>header}),
  remote:{index:t.index,stamp:t.stamp},signal}
}
async function streamCover(f,shape,spacing,header){
 const {buf,grid}=await streamRead(f.remote,{op:'cover',limit:512},f.signal)
 const label=new TextDecoder().decode(new Uint8Array(header.buffer,224,80))
 return {shape,spacing,grid,z:shape[2]>>1,raw:new Uint8Array(buf),lo:0,gain:1,
  binTag:+label.match(/^TomoSpace mean bin (\d+)/)?.[1]||null}
}
async function streamOverview(f,shape){
 const limit=Math.min(144,Math.floor(Math.cbrt(180*1024**2/Math.max(1,tomos.length))))
 const {buf,grid,low,span,minimum,maximum}=await streamRead(f.remote,{op:'overview',limit},f.signal)
 const [nx,ny]=shape,[w,h,d]=grid,samples=new Uint8Array(buf,0,w*h*d)
 const stats=new Float64Array(buf.slice(w*h*d)),depth=shape[2]
 const zStats={mean:Array.from(stats.subarray(0,depth)),spread:Array.from(stats.subarray(depth))}
 const at=shape.map((n,i)=>Int32Array.from({length:n},(_,x)=>Math.floor((x+.5)*grid[i]/n)*[1,w,w*h][i]))
 const read=n=>low+span/255*samples[at[0][n%nx]+at[1][Math.floor(n/nx)%ny]+at[2][Math.floor(n/(nx*ny))]]
 delete f.signal
 return {stream:f.remote,read,zStats,stride:[1,nx,nx*ny],center:low+span/2,width:span,sampleMin:minimum,sampleMax:maximum,
  projection:{w,h,d,samples}}
}
async function streamStack(f){
 const v=await readMRC(f),shape=v.shape
 return {shape,offsetXYZ:v.offsetXYZ,position:shape.map(n=>n>>1),angles:[-20,24,0],
  w:shape[0],h:shape[1],lo:v.center-v.width/2,gain:255/v.width,full:v,projection:v.projection,bytes:v.projection.samples.byteLength}
}
function streamRequest(v,slot,spec,redraw){
 const key=JSON.stringify([v.stream,spec])
 if(slot.startsWith('section')&&streamJobs.get('axis'+spec.axes[2])?.key===key)return null
 const old=streamJobs.get(slot)
 if(old&&old.key!==key){
  clearTimeout(old.timer);old.controller.abort();streamJobs.delete(slot)
 }
 if(streamCache.has(key)){
  const raw=streamCache.get(key)
  streamCache.delete(key);streamCache.set(key,raw);streamStatus()
  return raw
 }
 if(old?.key===key)return null
 const job={key,controller:new AbortController()}
 streamJobs.set(slot,job);streamStatus()
 job.timer=setTimeout(async()=>{
  try{
   const {buf}=await streamRead(v.stream,spec,job.controller.signal)
   if(streamJobs.get(slot)!==job)return
   const raw=new Float32Array(buf)
   if(!streamCache.has(key)){streamCache.set(key,raw);streamSize+=buf.byteLength}
   while(streamSize>96*1024**2){
    const first=streamCache.keys().next().value
    streamSize-=streamCache.get(first).byteLength;streamCache.delete(first)
   }
   streamJobs.delete(slot);streamStatus();redraw()
  }catch(e){
   if(streamJobs.get(slot)===job){streamJobs.delete(slot);streamStatus('Preview · '+e.message)}
  }
 },65)
 return null
}
function streamPlane(v,i,j,k,start,end,mode,slot='axis'+k){
 return streamRequest(v,slot,{op:'plane',axes:[i,j,k],range:[start,end],mode},()=>{
  if(slot==='view'){queueView();return}
  if(volume!==v)return
  for(const p of views)if(p.a?.[2]===k){if(slot.startsWith('axis'))p.planeKey=null;p.densitySlice=null}
  render()
 })
}
function streamReview(s,spec){
 const raw=streamRequest(s.full,'view',spec,queueView)
 s.refined=!!raw
 return raw
}
function streamTilt(v,W,H,count,mode,hq){
 const {right:A,up:B,normal:N,w,h,center:C}=v,dx=w/W,dy=h/H
 const x=.5*dx-.5-Math.floor(w/2),y=h-.5-.5*dy-Math.floor(h/2)
 const origin=C.map((a,i)=>a+x*A[i]+y*B[i])
 const spec={op:'tilt',w:W,h:H,count,mode,lo:v.lo,hi:v.hi,interp:hq?'hq':'nearest',
  fill:volume.center,matrix:[origin,A.map(a=>a*dx),B.map(b=>-b*dy),N]}
 const src=volume
 return streamRequest(src,'tilt',spec,()=>{if(volume===src&&oblique.on){oblique.planeKey=null;finishSlice()}})
}
async function streamROI(v,m,progress){
 const shape=m.cropShapeXYZ,order=v.order.map(i=>i-1),dims=order.map(i=>shape[i])
 const Type=v.unsigned?Uint8Array:({0:Int8Array,1:Int16Array,2:Float32Array,6:Uint16Array,12:Uint16Array})[v.mode]
 const total=shape.reduce((a,b)=>a*b)
 if(total*Type.BYTES_PER_ELEMENT>256*1024**2||total===v.shape.reduce((a,b)=>a*b))throw Error('Stream ROI must be a subvolume up to 256 MiB')
 const step=Math.max(1,Math.floor(8388608/(dims[0]*dims[1]*Type.BYTES_PER_ELEMENT)))
 const blocks=[]
 let n=0
 for(let z=0;z<dims[2];z+=step){
  const lo=m.start.slice(),hi=m.endExclusive.slice()
  lo[order[2]]+=z;hi[order[2]]=Math.min(hi[order[2]],lo[order[2]]+step)
  const {buf}=await streamRead(v.stream,{op:'block',lo,hi,storage:true})
  const a=new Type(buf)
  for(let j=0;j<a.length;){
   if(n%chunk===0)blocks.push(new Type(Math.min(total-n,chunk)))
   const len=Math.min(a.length-j,chunk-n%chunk)
   blocks.at(-1).set(a.subarray(j,j+len),n%chunk);n+=len;j+=len
  }
  progress(Math.floor(n*100/total))
 }
 if(n!==total)throw Error('Incomplete ROI')
 const stride=[1,dims[0],dims[0]*dims[1]]
 return cropMRC({...v,stream:null,blocks,stride:shape.map((_,i)=>stride[order.indexOf(i)])},{...m,start:[0,0,0]},progress)
}

// Read only the interpolation envelope, the background sampling annulus and smoothing halo.
async function streamContours(v,b,sections,live){
 const [i,j,k]=b.a,[min,max]=b.box
 const lo=max.slice(),hi=min.slice()
 for(const r of sections){
  const rad=Math.max(r.r+2,1.55*r.s.r+3,1.55*r.t.r+3)
  for(const [axis,c] of [[i,r.x],[j,r.y],[k,r.z]]){
   const delta=axis===k?0:rad
   lo[axis]=Math.max(min[axis],Math.min(lo[axis],Math.floor(c-delta)))
   hi[axis]=Math.min(max[axis],Math.max(hi[axis],Math.ceil(c+delta)+1))
  }
 }
 const [w,h,d]=hi.map((x,i)=>x-lo[i]),[nx,ny,nz]=v.shape
 const Type=v.unsigned?Uint8Array:({0:Int8Array,1:Int16Array,2:Float32Array,6:Uint16Array,12:Uint16Array})[v.mode]
 if(w*h*d*Type.BYTES_PER_ELEMENT>256*1024**2||w*h*d===nx*ny*nz)throw Error('Use a smaller contour region (up to 256 MiB)')
 const data=new Type(w*h*d),step=Math.max(1,Math.floor(8388608/(w*h*Type.BYTES_PER_ELEMENT)))
 for(let z=0;z<d;z+=step){
  const start=[lo[0],lo[1],lo[2]+z],end=[hi[0],hi[1],Math.min(hi[2],start[2]+step)]
  const {buf}=await streamRead(v.stream,{op:'block',lo:start,hi:end})
  if(!live())return null
  if(buf.byteLength!==w*h*(end[2]-start[2])*Type.BYTES_PER_ELEMENT)throw Error('Incomplete region')
  data.set(new Type(buf),z*w*h)
 }
 return {stream:v.stream,read(n){
  const x=n%nx-lo[0],y=Math.floor(n/nx)%ny-lo[1],z=Math.floor(n/(nx*ny))-lo[2]
  if(x<0||y<0||z<0||x>=w||y>=h||z>=d)throw Error('Outside loaded contour region')
  const raw=data[x+w*(y+h*z)]
  return v.lut?v.lut[raw]:raw
 }}
}
