const {chromium}=require('playwright'),assert=require('node:assert/strict')
;(async()=>{const b=await chromium.launch({channel:'msedge'})
try{
 const p=await b.newPage();p.on('pageerror',console.error)
 await p.goto((process.env.TOMO_PAGE||require('url').pathToFileURL(process.cwd()+'/outputs/TomoSpace.html').href));await p.click("#resume");await p.waitForSelector("#resume",{state:"detached"})
 const m=Buffer.alloc(1024+512*512*96)
 for(const [i,n] of [[0,512],[1,512],[2,96],[7,512],[8,512],[9,96],[16,1],[17,2],[18,3]])m.writeInt32LE(n,i*4)
 for(let i=1024;i<m.length;i++)m[i]=((i>>18)+(i%17))%125
 m.write('MAP ',208);m[212]=68
 await p.setInputFiles('#file',{name:'synth.mrc',mimeType:'application/octet-stream',buffer:m});await require('./open-gallery.js')(p)
 await p.waitForFunction(()=>volume?.name==='synth.mrc')
 // A non-central selection must move the crosshair, never the sampled XY bounds.
 await p.evaluate(()=>{P=[318,307,48];render()})
 await p.click('#slicer')
 await p.waitForFunction(()=>!sliceJob)
 const compareXY=()=>p.evaluate(()=>{
  const v=oblique,xy=views[0]
  const pixels=c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data
  const a=pixels(v.real),b=pixels(xy.real)
  return [cursorXYZ(v),v.raw.filter(x=>!Number.isFinite(x)).length,
   v.raw.length===xy.raw.length&&v.raw.every((x,i)=>x===xy.raw[i]),
   a.length===b.length&&a.every((x,i)=>x===b[i])]
 })
 assert.deepEqual(await compareXY(),[[318,307,48],0,true,true])
 await p.evaluate(()=>{oblique.offset=1;finishSlice()})
 await p.waitForFunction(()=>!sliceJob)
 assert(await p.evaluate(()=>{
  const expected=projectPlane(0,1,2,49,50,'Mean')
  return oblique.raw.every((n,i)=>n===expected[i])
 }))
 await p.click('#sliceReset')
 assert.deepEqual(await compareXY(),[[318,307,48],0,true,true])
 await p.click('#sliceClose')
 await p.evaluate(()=>{views[0].zoom=.5;views[0].pan=[11,-9];render()})
 await p.click('#slicer')
 assert.deepEqual(await compareXY(),[[318,307,48],0,true,true])
 assert.deepEqual(await p.evaluate(()=>[oblique.screen.s,...oblique.pan]),[.5,11,-9])
 await p.click('#sliceClose')
 await p.evaluate(()=>{P=[256,256,48];resetZoom();render()})
 await p.click('#slicer')
 await p.evaluate(()=>{
  $('#slImg').value=31;oblique.angles=[7,12,3];finishSlice()
 })
 await p.waitForFunction(()=>!sliceJob)
 await p.mouse.move(412,318)
 await p.evaluate(()=>{
  window.rendered=[]
  const paint=paintSlicer
  paintSlicer=(...args)=>{
   paint(...args)
   rendered.push([oblique.stack?.offset,oblique.count,oblique.W,oblique.interactive])
  }
 })
 for(const [steps,target] of [[20,20],[-12,8],[4,12]]){
  for(let j=0;j<Math.abs(steps);j++)await p.mouse.wheel(0,100*Math.sign(steps))
  await p.waitForFunction(n=>oblique.stack?.offset===n&&!scrolling&&!sliceJob,target)
  assert(await p.evaluate(()=>rendered.length>0&&rendered.every(([z,n,w,preview])=>
   Number.isFinite(z)&&n===31&&w===512&&!preview)))
  assert(await p.evaluate(()=>{
   const fresh={...oblique,stack:null,planeKey:null}
   const job=sampleSlice(fresh,false)
   while(!job.next().done){}
   return fresh.raw.every((n,i)=>Object.is(n,oblique.raw[i])||Math.abs(n-oblique.raw[i])<.0001)
  }))
 }
 console.log('Img 31 forward and reverse scroll, full stack and pixel comparison passed')
}finally{await b.close()}})()
