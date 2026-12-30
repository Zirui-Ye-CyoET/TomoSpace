// Optional volume pipeline. WebGL2 retains an independent copy for sections,
// surface shading, masking and immediate device-loss recovery.
const ClientGPU=(()=>{
 const code=`
 struct Params {
  cam:array<vec4f,3>, origin:vec4f, lo:vec4f, hi:vec4f,
  win:vec4f, range:vec4f, curve:array<vec4f,2>, dims:vec4f, offset:vec4f
 }
 @group(0) @binding(0) var grid:texture_3d<f32>;
 @group(0) @binding(1) var linearSampler:sampler;
 @group(0) @binding(2) var<uniform> u:Params;
 struct Vertex { @builtin(position) p:vec4f, @location(0) uv:vec2f }
 @vertex fn vs(@builtin(vertex_index) i:u32)->Vertex{
  let a=vec2f(f32((i<<1u)&2u),f32(i&2u))*2.-1.;
  return Vertex(vec4f(a,0.,1.),a*vec2f(.5,-.5));
 }
 @fragment fn fs(v:Vertex)->@location(0) vec4f{
  let m=mat3x3f(u.cam[0].xyz,u.cam[1].xyz,u.cam[2].xyz);
  let a=u.origin.xyz+vec3f(v.uv,0.)*m;
  let d=vec3f(0.,0.,-1.)*m;
  let inv=vec3f(1.)/select(d,vec3f(1e-9),abs(d)<vec3f(1e-9));
  let l=(u.lo.xyz-a)*inv;let h=(u.hi.xyz-a)*inv;
  let s=min(l,h);let e=max(l,h);
  let begin=max(u.range.x-.5,max(max(s.x,s.y),s.z));
  let end=min(u.range.y-.5,min(min(e.x,e.y),e.z));
  let rate=abs(d)*u.dims.xyz;
  let n=max(1.,ceil((end-begin)*max(max(rate.x,rate.y),rate.z)));
  let count=min(n,u.range.w);
  let k=1.-pow(1.-u.win.z,n/count);
  let op=u.dims.w;
  var light=0.;var alpha=0.;var peak=select(0.,1.,op==2.);
  if(end>begin){
   for(var j0=0u;j0<min(4096u,u32(count));j0+=1u){
    let i=f32(j0);
    let t=begin+(i+.5)*(end-begin)/count;
    let q=((a+d*t)*u.dims.xyz-u.offset.xyz)/vec3f(textureDimensions(grid));
    let value=textureSampleLevel(grid,linearSampler,q,0.).r;
    let halfGrid=u.offset.w>0.;
    if(select(value<.0039,value < -65001.,halfGrid)){continue;}
    let b=select((value*255.-1.)/254.,clamp(value,0.,1.),halfGrid);
    if(op>0.){peak=select(max(peak,b),min(peak,b),op==2.);continue;}
    if(b<u.win.x||b>u.win.y){continue;}
    let x=(b-u.win.x)/max(1./255.,u.win.y-u.win.x);
    let j=min(3u,u32(x*4.));
    let k1=j+1u;
    let tf=mix(u.curve[0][j],u.curve[k1/4u][k1%4u],4.*x-f32(j));
    let weight=select(select(1.,1.-.92*x,u.origin.w < -.5),.08+.92*x,u.origin.w>.5);
    let add=k*(1.-alpha)*tf*weight;
    light+=add*(1.-u.range.z*(t+.5));alpha+=add;
    if(alpha>.995){break;}
   }
   if(op>0.){light=peak;}
  }
  return vec4f(vec3f(mix(light,1.-light,u.win.w)),1.);
 }`
 let shared
 async function setup(){
  const adapter=await navigator.gpu?.requestAdapter()
  if(!adapter||adapter.info?.isFallbackAdapter&&!window.TS_TEST_GPU)return
  const device=await adapter.requestDevice()
  device.lost.then(()=>{shared=validated=null})
  const format=navigator.gpu.getPreferredCanvasFormat()
  const module=device.createShaderModule({code})
  const pipeline=await device.createRenderPipelineAsync({layout:'auto',
   vertex:{module,entryPoint:'vs'},fragment:{module,entryPoint:'fs',targets:[{format}]}})
  return {device,pipeline,format}
 }
 let validated
 async function probe(){
  const size=[16,16,16],check=await build(size,false)
  if(!check)return false
  try{
   check.write([0,0,0],size,new Uint8Array(4096).fill(128))
   const spec={method:'max',camera:[[1,0,0],[0,1,0],[0,0,1]],window:[0,255,40,0]}
   const frame=check.draw(spec,16,16,0,255,{base:[0,0,0],meta:{shape:size}},true)
   if(!frame)return false
   const c=document.createElement('canvas').getContext('2d')
   c.drawImage(frame,0,0)
   return Math.abs(c.getImageData(8,8,1,1).data[0]-128)<2
  }finally{check.destroy()}
 }
 async function create(size,half){
  validated??=probe().catch(()=>false)
  if(await Promise.race([validated,new Promise(resolve=>setTimeout(()=>resolve(false),3500))]))
   return build(size,half)
 }
 async function build(size,half){
  try{
   const app=await(shared??=setup())
   if(!app||Math.max(...size)>app.device.limits.maxTextureDimension3D)return
   const {device:d,pipeline,format}=app
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('webgpu')
   ctx.configure({device:d,format,alphaMode:'opaque'})
   d.pushErrorScope('out-of-memory')
   const tex=d.createTexture({size,dimension:'3d',format:half?'r16float':'r8unorm',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST})
   if(await d.popErrorScope()){tex.destroy();return}
   const buf=d.createBuffer({size:192,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
   const sampler=d.createSampler({minFilter:'linear',magFilter:'linear'})
   const group=d.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[tex.createView(),sampler,{buffer:buf}].map((resource,binding)=>({resource,binding}))})
   let lost=false
   d.lost.then(()=>lost=true)
   return {
    write(origin,dim,data){d.queue.writeTexture({texture:tex,origin},data,{bytesPerRow:dim[0]*(half?2:1),rowsPerImage:dim[1]},dim)},
    destroy(){tex.destroy();buf.destroy();ctx.unconfigure()},
    draw(s,w,h,a,b,e,settle){
     if(lost||s.method==='surface')return
     try{
      if(canvas.width!==w)canvas.width=w
      if(canvas.height!==h)canvas.height=h
      const f=s.style||[0,1,.62,.65,.35,0,1,1,1,1,1],box=s.bounds||[0,0,0,1,1,1]
      const params=new Float32Array([...s.camera.flatMap(row=>[...row,0]),...(s.origin||[.5,.5,.5]),s.weight??-1,
       ...box.slice(0,3),0,...box.slice(3),0,a/255,b/255,(s.window[2]/100)**2,+s.window[3],
       ...f.slice(0,3),settle?4096:192,...f.slice(6),0,0,0,...e.meta.shape,s.method==='max'?1:s.method==='min'?2:0,...e.base,+half])
      d.queue.writeBuffer(buf,0,params)
      const encoder=d.createCommandEncoder()
      const pass=encoder.beginRenderPass({colorAttachments:[{view:ctx.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'}]})
      pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.draw(3);pass.end()
      d.queue.submit([encoder.finish()])
      return canvas
     }catch{lost=true}
    }
   }
  }catch(err){console.warn('WebGPU unavailable, retaining WebGL2:',err.message)}
 }
 return {create}
})()
