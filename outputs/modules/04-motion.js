// Display-only motion renderer. Camera rows map screen offsets and ray depth
// to the same normalized source box as volume_ray.cpp. Never used for export.
const Motion3D=(()=>{
 const vertex=`#version 300 es
 void main(){gl_Position=vec4(float((gl_VertexID<<1)&2)*2.-1.,float(gl_VertexID&2)*2.-1.,0.,1.);}`
 const fragment=`#version 300 es
 precision highp float;
 uniform highp sampler3D grid,seg;
 uniform bool useMask,fp16;
 uniform vec3 offsetXYZ,tileSize;
 float density(vec3 q){
  float v=texture(grid,q).r;
  return fp16?(v < -65001.?-1.:clamp(v,0.,1.)):(v*255.-1.)/254.;
 }
 uniform vec2 size;
 uniform mat3 cam;
 uniform vec3 origin,lo,hi,dims;
 uniform vec4 win;
 uniform int op;
 uniform float budget,style[11],weight;
 out vec4 color;
 void main(){
  vec2 uv=gl_FragCoord.xy/size-.5;
  vec3 a=origin+vec3(uv.x,-uv.y,0.)*cam;
  vec3 d=vec3(0.,0.,-1.)*cam;
  vec3 inv=1./mix(d,vec3(1e-9),lessThan(abs(d),vec3(1e-9)));
  vec3 l=(lo-a)*inv,h=(hi-a)*inv,s=min(l,h),e=max(l,h);
  float start=max(-.5,max(s.x,max(s.y,s.z))),stop=min(.5,min(e.x,min(e.y,e.z)));
  start=max(start,style[0]-.5);stop=min(stop,style[1]-.5);
  vec3 rate=abs(d)*dims;
  float n=ceil((stop-start)*max(1.,max(rate.x,max(rate.y,rate.z))));
  float count=clamp(n,1.,budget),stepSize=(stop-start)/count;
  float k=1.-pow(1.-win.z,max(n/count,1.));
  float light=0.,alpha=0.,peak=op==2?1.:0.;
  if(stop>start){
   for(int i=0;i<4096;i++){
    if(float(i)>=count)break;
    float t=start+(float(i)+.5)*stepSize;
    vec3 q=((a+d*t)*dims-offsetXYZ)/tileSize;
    if(useMask&&texture(seg,q).r<.5)continue;
    float b=density(q);
    if(b<-.00001)continue;
    if(op==1||op==2){peak=op==1?max(peak,b):min(peak,b);continue;}
    if(b<win.x||b>win.y)continue;
    float u=(b-win.x)/max(1./255.,win.y-win.x);
    int j=min(3,int(u*4.));
    float tf=mix(style[6+j],style[7+j],4.*u-float(j));
    if(tf<=0.)continue;
    float fade=1.-style[2]*(t+.5);
    if(op==3){
     vec3 gradient=vec3(0.);
     float occ=0.;
     for(int a0=0;a0<3;a0++){
      vec3 delta=vec3(0.);delta[a0]=1./float(textureSize(grid,0)[a0]);
      float l1=density(q+delta);
      float l2=density(q-delta);
      gradient[a0]=l1-l2;
      occ+=.5*(float(l1>=win.x&&l1<=win.y)+float(l2>=win.x&&l2<=win.y));
     }
     float diffuse=abs(dot(vec3(.36,-.48,.8),gradient))/max(1e-10,length(gradient));
     light=tf*fade*min(1.,style[4]+style[3]*diffuse)*(1.-style[5]*occ/3.);
     break;
    }
    float inc=k*(1.-alpha)*tf*(weight>.5?.08+.92*u:(weight<-.5?1.-.92*u:1.));
    light+=inc*fade;
    alpha+=inc;
    if(alpha>.995)break;
   }
   if(op==1||op==2)light=peak;
  }
  color=vec4(vec3(mix(light,1.-light,win.w)),1.);
 }`
 let gl,program,failed=false
 const entries=new Map()
 function clear(){
  for(const entry of entries.values()){
   release(entry)
  }
  entries.clear()
 }
 addEventListener('pagehide',clear)
 function init(){
  const canvas=document.createElement('canvas')
  gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,failIfMajorPerformanceCaveat:!window.TS_TEST_GL})
  if(!gl)return false
  const info=gl.getExtension('WEBGL_debug_renderer_info')
  if(!window.TS_TEST_GL&&info&&/swiftshader|llvmpipe|software rasterizer/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)))return false
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();clear();failed=true})
  canvas.addEventListener('webglcontextrestored',()=>{gl=null;sectionProgram=null;failed=false})
  program=gl.createProgram()
  for(const [kind,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
   const shader=gl.createShader(kind)
   gl.shaderSource(shader,src);gl.compileShader(shader)
   if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader))
   gl.attachShader(program,shader);gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  return true
 }
 const key=s=>JSON.stringify([local?.key,s.index,s.stamp,s.maskIndex??null,s.maskStamp||null])
 const cfg=()=>globalThis.Studio98?.config||{}
 const native=s=>{
  const e=entries.get(key(s))
  return !failed&&!cfg().serverOnly&&e?.full&&(!e.roi||e.roi===JSON.stringify(s.bounds))?e:null
 }
 function redraw(){
  if(typeof gallery!=='undefined'&&gallery.open&&browsing>=0)queueView()
  else if(typeof render==='function'&&volume)render()
 }
 function release(e){
  e.controller.abort()
  if(e.texture)gl.deleteTexture(e.texture)
  if(e.mask)gl.deleteTexture(e.mask)
  e.gpu?.destroy()
 }
 function allocate(size,half,mask){
  const target=gl.TEXTURE_3D,tex=gl.createTexture()
  gl.activeTexture(gl.TEXTURE0)
  gl.bindTexture(target,tex)
  gl.pixelStorei(gl.UNPACK_ALIGNMENT,1)
  for(const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T,gl.TEXTURE_WRAP_R])gl.texParameteri(target,p,gl.CLAMP_TO_EDGE)
  for(const p of [gl.TEXTURE_MAG_FILTER,gl.TEXTURE_MIN_FILTER])gl.texParameteri(target,p,mask?gl.NEAREST:gl.LINEAR)
  gl.texStorage3D(target,1,half?gl.R16F:gl.R8,...size)
  if(gl.getError()){gl.deleteTexture(tex);throw Error('GPU texture allocation failed')}
  return tex
 }
 async function promote(e,s){
  if(!cfg().client||cfg().serverOnly||!s.stamp||e.loading||!e.texture||e.error||queuePaused||e.full&&!e.roi)return
  const half=cfg().client===2,masked=s.maskIndex!=null
  const shape=e.meta.shape,limit=gl.getParameter(gl.MAX_3D_TEXTURE_SIZE)
  const cost=(half?2:1)+Number(masked),budget=cfg().memory*1048576
  let base=[0,0,0],size=shape,roi=null
  const fits=d=>Math.max(...d)<=limit&&Math.min(...d)>0&&d.reduce((a,b)=>a*b,cost)<=budget
  if(!fits(size)){
   if(!s.bounds){e.reason='Over budget · crop or raise cache limit';return}
   base=shape.map((d,i)=>Math.max(0,Math.floor(d*s.bounds[i])))
   size=shape.map((d,i)=>Math.min(d,Math.ceil(d*s.bounds[i+3]))-base[i])
   roi=JSON.stringify(s.bounds)
   if(!fits(size)){e.reason='Crop exceeds cache or GPU limit';return}
  }
  if(e.full&&roi===e.roi)return
  e.spec=s
  const bytes=size.reduce((a,b)=>a*b,cost)
  for(const [id,other] of entries){
   if(other===e||bytes+(other.pending||other.bytes||0)<=budget)continue
   if(other.pin){e.reason='Unpin the other texture';return}
   release(other);entries.delete(id)
  }
  e.loading=true;e.pending=bytes;e.reason='';e.progress=0
  const signal=e.controller.signal
  let texture,mask,gpu
  try{
   texture=allocate(size,half,false)
   if(masked)mask=allocate(size,false,true)
   if(cfg().gpu&&!masked&&bytes*2<=budget&&entries.size===1){
    e.pending=bytes*2
    gpu=await ClientGPU.create(size,half)
    if(!gpu)e.reason='WebGPU unavailable · WebGL2 active'
   }
   const [W,H,D]=size
   const dz=Math.max(1,Math.floor(4194304/(Math.min(W,2048)*Math.min(H,2048))))
   for(const isMask of masked?[false,true]:[false]){
    const encoding=isMask?'mask':half?'f16':'r8'
    const index=isMask?s.maskIndex:s.index,stamp=isMask?s.maskStamp:s.stamp
    for(let z=0;z<D;z+=dz)for(let y=0;y<H;y+=2048)for(let x=0;x<W;x+=2048){
     signal.throwIfAborted()
     if(queuePaused)return
     const off=[x,y,z],dim=[Math.min(2048,W-x),Math.min(2048,H-y),Math.min(dz,D-z)]
     const start=base.map((a,i)=>a+off[i]),tile=[...start,...start.map((a,i)=>a+dim[i])]
     const res=await new VolumeAPI(local.key,e.dir).slice({axis:'texture3d',tile,encoding,index,stamp,quality:'display',pos:null,radius:0},signal)
     const hdr=JSON.parse(res.headers.get('X-Plane')),data=await res.arrayBuffer()
     signal.throwIfAborted()
     if(String(hdr.shape)!==String(shape)||String(hdr.tile)!==String(tile)||hdr.encoding!==encoding||data.byteLength!==dim.reduce((a,b)=>a*b,encoding==='f16'?2:1))throw Error('Unexpected texture grid')
     gl.activeTexture(gl.TEXTURE0)
     gl.bindTexture(gl.TEXTURE_3D,isMask?mask:texture)
     gl.texSubImage3D(gl.TEXTURE_3D,0,...off,...dim,gl.RED,encoding==='f16'?gl.HALF_FLOAT:gl.UNSIGNED_BYTE,encoding==='f16'?new Uint16Array(data):new Uint8Array(data))
     if(gl.getError())throw Error('GPU upload failed')
     gpu?.write(off,dim,data)
     e.progress+=data.byteLength/bytes
    }
   }
   signal.throwIfAborted()
   gl.deleteTexture(e.texture)
   if(e.mask)gl.deleteTexture(e.mask)
   e.gpu?.destroy()
   Object.assign(e,{texture,mask,half,base,size,roi,full:true,bytes:gpu?bytes*2:bytes,gpu,meta:{...e.meta,grid:size}})
   texture=mask=gpu=null
   requestAnimationFrame(redraw)
   // Prefetch at most one successor, without evicting the visible grid.
   if(!roi&&!masked&&cfg().ahead&&entries.size===1&&gallery.open&&browsing>=0&&tomos[browsing]?.index===s.index){
    const t=tomos[browsing+1]
    if(t?.stack?.remote&&t.stack.shape.reduce((a,b)=>a*b,half?2:1)+e.bytes<=budget)
     setTimeout(()=>{if(!queuePaused&&entries.get(key(s))===e&&entries.size===1&&tomos[browsing+1]===t)warm({index:t.index,stamp:t.stamp},e.dir)},600)
   }
  }catch(err){
   if(!signal.aborted){e.error=true;e.reason=err.message;console.warn('Using server refinement:',err.message)}
  }finally{
   if(texture)gl.deleteTexture(texture)
   if(mask)gl.deleteTexture(mask)
   gpu?.destroy()
   e.loading=false;e.pending=0
  }
 }
 function warm(s,dir=''){
  if(!cfg().client||cfg().serverOnly||failed||queuePaused||!s.stamp||typeof s.index!=='number')return
  const e=entries.get(key(s))
  if(!e)return prepare(s,dir)
  if(!e.loading&&!e.error)promote(e,s)
 }
 function prepare(spec,dir='',budget=24){
  if(globalThis.Studio98?.config.serverOnly)return

  const id=key(spec)
  const prior=entries.get(id)
  if(prior?.full||failed||prior?.loading||prior?.error||prior?.budget>=budget)return
  try{
   if(!gl&&!init()){failed=true;gl=null;return}
   if(!prior&&entries.size>=2){
    const victim=[...entries].find(([,e])=>!e.pin)
    if(!victim)return
    const [name,item]=victim
    release(item)
    entries.delete(name)
   }
   const entry=prior||{controller:new AbortController()}
   entry.loading=true;entry.spec=spec;entry.dir=dir
   entries.set(id,entry)
   const {index,stamp,maskIndex,maskStamp}=spec
   new VolumeAPI(local.key,dir).slice({index,stamp,maskIndex,maskStamp,budget,axis:'texture3d',pos:null,radius:0,quality:'display'},entry.controller.signal)
    .then(async response=>{
     const meta=JSON.parse(response.headers.get('X-Plane'))
     const bytes=new Uint8Array(await response.arrayBuffer())
     if(entries.get(id)!==entry)return
     upload(entry,meta,bytes,budget)
     if(cfg().client)return promote(entry,spec)
     const next=globalThis.Studio98?.config.budget||24
     if(next>budget&&bytes.length<meta.shape.reduce((a,b)=>a*b,1))
      setTimeout(()=>{if(entries.get(id)===entry&&!queuePaused)prepare(spec,dir,next)},50)
    }).catch(e=>{if(e.name!=='AbortError'){entry.loading=false;entry.error=true;console.warn('Using server rendering:',e.message)}})
  }catch(e){failed=true;console.warn('Using server rendering:',e.message)}
 }
 function upload(entry,meta,bytes,budget){
     const [w,h,d]=meta.grid
     if(bytes.length!==w*h*d||Math.max(w,h,d)>gl.getParameter(gl.MAX_3D_TEXTURE_SIZE))throw Error('Invalid motion grid')
     const target=gl.TEXTURE_3D,texture=gl.createTexture()
     gl.bindTexture(target,texture)
     gl.pixelStorei(gl.UNPACK_ALIGNMENT,1)
     for(const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T,gl.TEXTURE_WRAP_R])gl.texParameteri(target,p,gl.CLAMP_TO_EDGE)
     for(const p of [gl.TEXTURE_MAG_FILTER,gl.TEXTURE_MIN_FILTER])gl.texParameteri(target,p,gl.LINEAR)
     gl.texImage3D(target,0,gl.R8,w,h,d,0,gl.RED,gl.UNSIGNED_BYTE,bytes)
     if(gl.getError()!==gl.NO_ERROR){gl.deleteTexture(texture);throw Error('Motion texture upload failed')}
     if(entry.texture)gl.deleteTexture(entry.texture)
     Object.assign(entry,{texture,meta,budget,loading:false,bytes:bytes.length})
 }
 const localIds=new WeakMap()
 let localId=0
 function desktop(source,spec,ctx,w,h,data){
  if(failed)return false
  if(!localIds.has(source))localIds.set(source,++localId)
  spec.index='file'+localIds.get(source)
  const id=key(spec)
  try{
   if(!gl&&!init()){gl=null;failed=true;return false}
   if(!entries.has(id)){
    if(entries.size>=2){
     const victim=[...entries].find(([,e])=>!e.pin)
     if(!victim)return false
     release(victim[1])
     entries.delete(victim[0])
    }
    const entry={controller:new AbortController(),spec}
    const {meta,bytes}=data()
    upload(entry,meta,bytes,24);entries.set(id,entry)
   }
   return paint(spec,ctx,w,h)
  }catch(e){console.warn('Display texture unavailable:',e.message);return false}
 }
 function paint(spec,ctx,w,h,refine=false){
  if(globalThis.Studio98?.config.serverOnly&&typeof spec.index==='number')return false
  const entry=entries.get(key(spec))
  if(!entry?.texture||failed||gl.isContextLost())return false
  entries.delete(key(spec));entries.set(key(spec),entry)
  const start=performance.now()
  // Keep the full pixel grid during motion and refine ray depth after release.
  const full=!!native(spec)
  if(entry.roi&&!full)return false
  const cap=full?Math.max(w,h):refine?1024:entry.cap||640
  const factor=Math.min(1,cap/Math.max(w,h))
  const W=Math.max(1,Math.round(w*factor)),H=Math.max(1,Math.round(h*factor))
  if(gl.canvas.width!==W)gl.canvas.width=W
  if(gl.canvas.height!==H)gl.canvas.height=H
  gl.viewport(0,0,W,H)
  gl.useProgram(program)
  gl.activeTexture(gl.TEXTURE1)
  gl.bindTexture(gl.TEXTURE_3D,entry.mask||entry.texture)
  gl.activeTexture(gl.TEXTURE0)
  gl.bindTexture(gl.TEXTURE_3D,entry.texture)
  const u=name=>gl.getUniformLocation(program,name)
  gl.uniform1i(u('seg'),1)
  gl.uniform1i(u('useMask'),+!!entry.mask)
  gl.uniform1i(u('fp16'),+!!entry.half)
  gl.uniform3fv(u('offsetXYZ'),entry.base||[0,0,0])
  gl.uniform3fv(u('tileSize'),entry.size||entry.meta.shape)
  gl.uniform1fv(u('style[0]'),spec.style||[0,1,.62,.65,.35,0,1,1,1,1,1])
  gl.uniform1f(u('weight'),spec.weight??-1)
  gl.uniform1f(u('budget'),full?(refine?4096:192):refine?256:cap<=256?40:cap<=384?64:96)
  gl.uniform2f(u('size'),W,H)
  gl.uniformMatrix3fv(u('cam'),false,spec.camera.flat())
  gl.uniform3fv(u('origin'),spec.origin||[.5,.5,.5])
  gl.uniform3fv(u('lo'),spec.bounds?.slice(0,3)||[0,0,0])
  gl.uniform3fv(u('hi'),spec.bounds?.slice(3)||[1,1,1])
  gl.uniform3fv(u('dims'),entry.meta.shape)
  let [a,b,opacity,invert]=spec.window
  if(spec.rawBand){
   const [low,high]=entry.meta.range
   a=clamp((Math.min(...spec.rawBand)-low)*255/(high-low),0,254.5)
   b=clamp((Math.max(...spec.rawBand)-low)*255/(high-low),a+.5,255)
  }
  gl.uniform4f(u('win'),a/255,b/255,(opacity/100)**2,+invert)
  gl.uniform1i(u('op'),['volume','max','min','surface'].indexOf(spec.method))
  const gpu=full&&entry.gpu?.draw(spec,W,H,a,b,entry,refine)
  entry.backend=gpu?'WebGPU':'WebGL2'
  if(!gpu)gl.drawArrays(gl.TRIANGLES,0,3)
  ctx.drawImage(gpu||gl.canvas,0,0,w,h)
  const elapsed=performance.now()-start
  if(full)entry.last={spec,canvas:ctx.canvas}
  globalThis.Studio98?.sample(full?entry.backend+' · Full':refine?'Local refinement':'WebGL2',elapsed)
  if(refine||full)return true
  if(elapsed>1000/(globalThis.Studio98?.config.fps||30)){
   entry.cap=cap>384?384:cap>256?256:192
   entry.quick=0
  }else if(elapsed<16){
   entry.quick=(entry.quick||0)+1
   if(entry.quick>=30){entry.cap=cap<256?256:cap<384?384:640;entry.quick=0}
  }else entry.quick=0
  return true
 }
 // Reslice only display data. Float requests and scientific exports stay native.
 let sectionProgram
 function section(s){
  const e=native(s)
  if(!e||e.roi||e.mask||!['display8','display'].includes(s.quality))return
  const [X,Y,Z]=e.size
  let {w,h,basis,count=1,pos}=s
  if(s.axis!=='oblique'){
   const i=['XY','XZ','YZ'].indexOf(s.axis)
   if(i<0||!Number.isInteger(pos))return
   const n=[Z,Y,X][i],a=Math.max(0,pos-s.radius),b=Math.min(n-1,pos+s.radius),m=(a+b)/2
   if(pos<0||pos>=n)return
   count=b-a+1
   w=i===2?Y:X;h=i===0?Y:Z
   const x=[1,0,0,0],y=[0,1,0,0],z=[0,0,1,m]
   basis=[[x,y,z],[x,z,y],[z,x,y]][i]
  }
  if(!w||!h||w*h*count>16000000||count>101||Math.max(w,h)>4096)return
  try{
   if(!sectionProgram){
    const fs=`#version 300 es
    precision highp float;
    uniform highp sampler3D grid;
    uniform int op,depth;
    uniform vec4 row[3];
    uniform bool halfGrid;
    out vec4 color;
    void main(){
     vec3 dims=vec3(textureSize(grid,0));
     float sum=0.,valid=0.;
     for(int j=0;j<101;j++){
      if(j>=depth)break;
      vec4 p=vec4(gl_FragCoord.xy-.5,float(j)-float(depth-1)*.5,1.);
      vec3 q=vec3(dot(row[0],p),dot(row[1],p),dot(row[2],p));
      if(any(lessThan(q,vec3(0.)))||any(greaterThan(q,dims-1.)))continue;
      float v=texture(grid,(q+.5)/dims).r;
      if(halfGrid?v < -65001.:v < .0039)continue;
      if(!halfGrid)v=(v*255.-1.)/254.;
      sum=valid==0.?v:op==1?max(sum,v):op==2?min(sum,v):sum+v;
      valid++;
     }
     float value=op==0?sum/max(valid,1.):sum;
     color=vec4(valid==0.?1.:round(clamp(value,0.,1.)*254.)/255.,0.,0.,1.);
    }`
    const p=gl.createProgram()
    for(const [type,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fs]]){
     const shader=gl.createShader(type);gl.shaderSource(shader,src);gl.compileShader(shader)
     gl.attachShader(p,shader);gl.deleteShader(shader)
    }
    gl.linkProgram(p)
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p))
    sectionProgram=p
   }
   if(gl.canvas.width!==w)gl.canvas.width=w
   if(gl.canvas.height!==h)gl.canvas.height=h
   gl.useProgram(sectionProgram)
   gl.viewport(0,0,w,h);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_3D,e.texture)
   const u=k=>gl.getUniformLocation(sectionProgram,k)
   gl.uniform1i(u('depth'),count);gl.uniform1i(u('halfGrid'),+!!e.half)
   gl.uniform1i(u('op'),s.proj==='Max'?1:s.proj==='Min'?2:0)
   gl.uniform4fv(u('row[0]'),basis.flat())
   gl.drawArrays(gl.TRIANGLES,0,3)
   const raw=new Uint8Array(w*h*4),out=new Uint8Array(w*h)
   gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,raw)
   if(gl.getError()||gl.isContextLost())return
   const ob=s.axis==='oblique'
   for(let j=0;j<out.length;j++){
    const v=raw[j*4]
    out[j]=ob?v:v===255?0:v+(v>=127?1:0)
   }
   const [low,high]=e.meta.range
   return new Response(out,{headers:{'X-Plane':JSON.stringify({low,high,bits:8,w,h,width:w,height:h,pos,shape:e.size,step:1,renderer:'WebGL2 · display'})}})
  }catch(err){console.warn('Native slice fallback:',err.message)}
 }
 function capture(source,out){
  const e=[...entries.values()].find(e=>e.last?.canvas===source)
  if(!e||!native(e.last.spec))return false
  const last=e.last
  const ok=paint(last.spec,out.getContext('2d'),out.width,out.height,true)
  e.last=last
  return ok
 }
 return {prepare,paint,clear,desktop,warm,native,section,capture,
  cancel(index){for(const e of entries.values())if(e.spec.index===index&&e.loading){e.controller.abort();e.loading=false;e.error=true}},
  retry(index){for(const e of entries.values())if(e.spec.index===index&&e.error){e.controller=new AbortController();e.error=false;e.texture&&cfg().client?promote(e,e.spec):prepare(e.spec,e.dir,globalThis.Studio98.config.budget)}},
  stats:()=>[...entries.values()].map(e=>({full:e.full,reason:e.reason,progress:e.progress,backend:e.backend,bytes:e.bytes||0,grid:e.meta?.grid,pin:e.pin,error:e.error,loading:e.loading,index:e.spec.index})),
  pin(index){for(const e of entries.values())if(e.spec.index===index)e.pin=!e.pin},
  resume(){for(const e of entries.values())if(!e.loading&&typeof e.spec.index==="number")cfg().client?warm(e.spec,e.dir):prepare(e.spec,e.dir,globalThis.Studio98?.config.budget||24)}
 }
})()

// One outstanding frame per lane, one replaceable target. A late refinement
// can never overwrite newer camera motion. Keep completed motion frames flowing.
function projectionQueue(dir,accept,fail){
 const controller=new AbortController(),active=new Set()
 let pending,latest,serial=0,displayed=0
 async function run(job){
  active.add(job.lane)
  const start=performance.now()
  try{
   const res=await new VolumeAPI(local.key,dir).slice({...job.spec,motion:job.motion},controller.signal)
   const meta=JSON.parse(res.headers.get('X-Plane'))
   const pixels=new Uint8Array(await res.arrayBuffer())
   if(controller.signal.aborted||job.serial<=displayed||!latest||
      (latest.id!==job.id&&(!job.motion||!latest.motion)))return
   const canvas=document.createElement('canvas')
   canvas.width=meta.w;canvas.height=meta.h
   const im=new ImageData(meta.w,meta.h)
   if(pixels.length!==meta.w*meta.h)throw Error('Incomplete 3D frame')
   const dst=new Uint32Array(im.data.buffer)
   for(let i=0;i<pixels.length;i++)dst[i]=0xff000000|pixels[i]*65793
   canvas.getContext('2d').putImageData(im,0,0)
   displayed=job.serial
   globalThis.Studio98?.sample(meta.renderer,performance.now()-start)
   accept(job,meta,canvas,Math.round(performance.now()-start))
  }catch(e){
   if(!controller.signal.aborted&&latest?.id===job.id){latest=null;fail(e)}
  }finally{
   active.delete(job.lane)
   if(pending&&!active.has(pending.lane)){
    const next=pending;pending=null;run(next)
   }
  }
 }
 return {controller,local(){pending=latest=null},send(id,spec,motion){
  if(controller.signal.aborted||latest?.id===id)return
  latest={id,spec,motion,lane:spec.preview?'preview':'native',serial:++serial}
  pending=null
  if(active.has(latest.lane))pending=latest
  else run(latest)
 }}
}
