const {chromium}=require('playwright'), assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({args:['--enable-unsafe-webgpu','--enable-unsafe-swiftshader','--use-angle=swiftshader']})
 try{
  const p=await browser.newPage()
  p.on('console',m=>console.log(m.text().slice(0,300)))
  await p.route('http://127.0.0.1/',route=>route.fulfill({contentType:'text/html',body:'<title>GPU test</title>'}))
  await p.goto('http://127.0.0.1/')
  await p.addScriptTag({path:'outputs/modules/04-webgpu.js'})
  const info=await p.evaluate(async()=>{
   window.TS_TEST_GPU=true
   const size=[16,16,16],gpu=await ClientGPU.create(size,false)
   if(!gpu)return {available:false}
   gpu.write([0,0,0],size,new Uint8Array(4096).fill(128))
   const spec={method:'max',camera:[[1,0,0],[0,1,0],[0,0,1]],window:[0,255,40,0]}
   const canvas=gpu.draw(spec,16,16,0,255,{base:[0,0,0],meta:{shape:size}},true)
   const c=document.createElement('canvas').getContext('2d')
   c.drawImage(canvas,0,0)
   const pixel=c.getImageData(8,8,1,1).data[0]
   gpu.destroy()
   return {available:true,pixel}
  })
  console.log(info)
  if(info.available)assert(Math.abs(info.pixel-128)<2)
  else if(process.env.TS_REQUIRE_GPU)throw Error('WebGPU unavailable')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
