// Display-only motion renderer. Camera rows map screen offsets and ray depth
// to the same normalized source box as volume_ray.cpp. Never used for export.
const Motion3D=(()=>{
 const vertex=`#version 300 es
 void main(){gl_Position=vec4(float((gl_VertexID<<1)&2)*2.-1.,float(gl_VertexID&2)*2.-1.,0.,1.);}`
 const fragment=`#version 300 es
 precision highp float;
 uniform highp sampler3D grid;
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
   for(int i=0;i<320;i++){
    if(float(i)>=count)break;
    float t=start+(float(i)+.5)*stepSize;
    float sampleValue=texture(grid,a+d*t).r*255.;
    if(sampleValue<.99)continue;
    float b=(sampleValue-1.)/254.;
    if(op==1||op==2){peak=op==1?max(peak,b):min(peak,b);continue;}
    if(b<win.x||b>win.y)continue;
    float u=(b-win.x)/max(1./255.,win.y-win.x);
    int j=min(3,int(u*4.));
    float tf=mix(style[6+j],style[7+j],4.*u-float(j));
    if(tf<=0.)continue;
    float fade=1.-style[2]*(t+.5);
    if(op==3){
     vec3 q=a+d*t,gradient=vec3(0.);
     float occ=0.;
     for(int a0=0;a0<3;a0++){
      vec3 delta=vec3(0.);delta[a0]=1./float(textureSize(grid,0)[a0]);
      float l1=(texture(grid,q+delta).r*255.-1.)/254.;
      float l2=(texture(grid,q-delta).r*255.-1.)/254.;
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
   entry.controller.abort()
   if(entry.texture)gl.deleteTexture(entry.texture)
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
  canvas.addEventListener('webglcontextrestored',()=>{gl=null;failed=false})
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
 function prepare(spec,dir='',budget=24){
  if(globalThis.Studio98?.config.serverOnly)return

  const id=key(spec)
  const prior=entries.get(id)
  if(failed||prior?.loading||prior?.error||prior?.budget>=budget)return
  try{
   if(!gl&&!init()){failed=true;gl=null;return}
   if(!prior&&entries.size>=2){
    const victim=[...entries].find(([,e])=>!e.pin)
    if(!victim)return
    const [name,item]=victim
    item.controller.abort()
    if(item.texture)gl.deleteTexture(item.texture)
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
     victim[1].controller.abort()
     if(victim[1].texture)gl.deleteTexture(victim[1].texture)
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
  if(!entry?.texture||failed)return false
  const start=performance.now()
  // Bound the interactive pass on slower integrated adapters. Final frames
  // always use the native source. Use hysteresis to avoid oscillation.
  const cap=refine?1024:entry.cap||640
  const factor=Math.min(1,cap/Math.max(w,h))
  const W=Math.max(1,Math.round(w*factor)),H=Math.max(1,Math.round(h*factor))
  if(gl.canvas.width!==W)gl.canvas.width=W
  if(gl.canvas.height!==H)gl.canvas.height=H
  gl.viewport(0,0,W,H)
  gl.bindTexture(gl.TEXTURE_3D,entry.texture)
  const u=name=>gl.getUniformLocation(program,name)
  gl.uniform1fv(u('style[0]'),spec.style||[0,1,.62,.65,.35,0,1,1,1,1,1])
  gl.uniform1f(u('weight'),spec.weight??-1)
  gl.uniform1f(u('budget'),refine?256:cap<=256?40:cap<=384?64:96)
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
  gl.drawArrays(gl.TRIANGLES,0,3)
  ctx.drawImage(gl.canvas,0,0,w,h)
  const elapsed=performance.now()-start
  globalThis.Studio98?.sample(refine?'Local refinement':'WebGL2',elapsed)
  if(refine)return true
  if(elapsed>1000/(globalThis.Studio98?.config.fps||30)){
   entry.cap=cap>384?384:cap>256?256:192
   entry.quick=0
  }else if(elapsed<16){
   entry.quick=(entry.quick||0)+1
   if(entry.quick>=30){entry.cap=cap<256?256:cap<384?384:640;entry.quick=0}
  }else entry.quick=0
  return true
 }
 return {prepare,paint,clear,desktop,
  cancel(index){for(const e of entries.values())if(e.spec.index===index&&e.loading){e.controller.abort();e.loading=false;e.error=true}},
  retry(index){for(const e of entries.values())if(e.spec.index===index&&e.error){e.controller=new AbortController();e.error=false;prepare(e.spec,e.dir,globalThis.Studio98.config.budget)}},
  stats:()=>[...entries.values()].map(e=>({bytes:e.bytes||0,grid:e.meta?.grid,pin:e.pin,error:e.error,loading:e.loading,index:e.spec.index})),
  pin(index){for(const e of entries.values())if(e.spec.index===index)e.pin=!e.pin},
  resume(){for(const e of entries.values())if(!e.loading&&typeof e.spec.index==="number")prepare(e.spec,e.dir,globalThis.Studio98?.config.budget||24)}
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
