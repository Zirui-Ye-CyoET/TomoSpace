const {chromium}=require('playwright'),assert=require('node:assert/strict')
function file(name,nx=64,mask=false,offset=0){
 const data=Buffer.alloc(1024+nx*48*32*4)
 for(const [i,n] of [[0,mask?48:nx],[1,mask?nx:48],[2,32],[3,2],[7,nx],[8,48],[9,32],[16,mask?2:1],[17,mask?1:2],[18,3]])data.writeInt32LE(n,4*i)
 for(const [i,n] of [[10,nx],[11,48],[12,32],[49,offset]])data.writeFloatLE(n,4*i)
 for(let z=0;z<32;z++)for(let y=0;y<48;y++)for(let x=0;x<nx;x++){
  const signal=(x-16)**2+(y-24)**2+(z-16)**2<90||(x-48)**2+(y-24)**2+(z-16)**2<90
  data.writeFloatLE(mask?(x<32?2:0):signal?-3:1,1024+4*((mask?y+48*x:x+nx*y)+nx*48*z))
 }
 return {name,buffer:data,mimeType:'application/octet-stream'}
}
;(async()=>{
 const browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']})
 try{
 const page=await browser.newPage({viewport:{width:1500,height:900}})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,300))})
 page.setDefaultTimeout(6000)
 await page.goto((process.env.TOMO_PAGE||require('url').pathToFileURL(process.cwd()+'/outputs/TomoSpace.html').href));await page.click("#resume");await page.waitForSelector("#resume",{state:"detached"})
 const p=page
 const first=file('two-spheres.mrc')
 // One isolated voxel beyond the ball but inside the search margin.
 first.buffer.writeFloatLE(-3,1024+4*(27+64*(24+48*16)))
 await p.setInputFiles('#file',first);await require('./open-gallery.js')(p)
 await p.waitForFunction(()=>volume?.name==='two-spheres.mrc')
 await p.click('#segmentPanel summary')
 const ring=async (index,z,x,y,r)=>{
  const [a,b,len]=await p.evaluate(([index,z,x,y,r])=>{
   const v=views[index]
   setSlice(v.a[2],z)
   const rect=v.c.getBoundingClientRect(),t=v.transform
   return [rect.left+t.x(x),rect.top+t.y(y),r*t.s]
  },[index,z,x,y,r])
  await p.mouse.move(a,b);await p.mouse.down();await p.mouse.move(a+len,b,{steps:5});await p.mouse.up()
 }
 const run=async()=>{
  await p.click('#ballStart')
  await ring(0,25,16.5,24.5,3)
  await ring(0,16,16.5,24.5,9.5)
  assert.equal(await p.evaluate(()=>activeLayer.strokes.length),0)
  await ring(0,7,16.5,24.5,3)
  await p.waitForFunction(()=>!!segPreview)
 }
 await run()
 const check=()=>p.evaluate(()=>{
  const out=selectionGrid([0,0,0],D,D)
  let mismatch=0,count=0
  for(let z=0;z<32;z++)for(let y=0;y<48;y++)for(let x=0;x<64;x++){
   const a=out[x+64*(y+48*z)]
   count+=a
   if(a!==+((x-16)**2+(y-24)**2+(z-16)**2<90))mismatch++
  }
  return {mismatch,count}
 })
 assert.deepEqual(await check(),{mismatch:0,count:3575})
 assert.equal(await p.evaluate(()=>P[2]),16)
 assert.equal(await p.evaluate(()=>activeLayer.strokes.length),0)
 assert.equal(await p.evaluate(()=>selectionSlice(views[0]).labels.some(Boolean)),true)
 if(process.env.CAPTURE)await p.screenshot({path:'work/balls8.png'})
 await p.selectOption('#ballMargin','25')
 assert(await p.isHidden('#segAccept'))
 await p.click('#ballRun')
 await p.waitForFunction(()=>!!segPreview)
 assert.deepEqual(await check(),{mismatch:0,count:3575})
 await p.click('#segCancel')
 assert.equal((await check()).count,0)
 await run()
 await p.click('#segAccept')
 assert.deepEqual(await check(),{mismatch:0,count:3575})
 await p.keyboard.press('Control+z')
 assert.equal((await check()).count,0)
 await p.keyboard.press('Control+y')
 assert.deepEqual(await check(),{mismatch:0,count:3575})
 await p.click('#ballStart')
 await ring(1,24,16.5,16.5,9.5)
 await ring(1,15,16.5,16.5,3)
 await ring(1,33,16.5,16.5,3)
 await p.waitForFunction(()=>!!segPreview)
 assert.deepEqual(await check(),{mismatch:0,count:3575})
 await p.click('#segCancel')
 // Large bright object with texture, an enclosed void and an open notch.
 const W=208,H=192,L=164,R=73
 const data=Buffer.alloc(1024+W*H*L*4)
 for(const [i,n] of [[0,W],[1,H],[2,L],[3,2],[7,W],[8,H],[9,L],[16,1],[17,2],[18,3]])data.writeInt32LE(n,i*4)
 for(const [i,n] of [[10,W],[11,H],[12,L]])data.writeFloatLE(n,i*4)
 let expected=0,voids=0
 for(let z=0;z<L;z++)for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const r2=(x-104)**2+(y-96)**2+(z-82)**2,voidHere=r2<25
  const on=r2<R*R&&!voidHere&&!(x>154&&Math.abs(y-96)<4)
  if(on)expected++
  if(voidHere)voids++
  data.writeFloatLE((on?4:-1)+.3*Math.sin(x*3+y+5*z),1024+4*(x+W*(y+H*z)))
 }
 await p.reload();await p.click("#resume");await p.waitForSelector("#resume",{state:"detached"})
 await p.setInputFiles('#file',{name:'bright.mrc',buffer:data,mimeType:'application/octet-stream'},{timeout:30000});await require('./open-gallery.js')(p)
 await p.waitForFunction(()=>volume?.name==='bright.mrc')
 await p.click('#segmentPanel summary');await p.click('#ballStart')
 for(const z of [10,82,154])await ring(0,z,104.5,96.5,Math.sqrt(R*R-(z-82)**2))
 await p.waitForFunction(()=>!!segPreview)
 const count=()=>p.evaluate(()=>selectionGrid([0,0,0],D,D).reduce((a,b)=>a+b,0))
 assert.equal(await count(),expected)
 assert.match(await p.textContent('#ballInfo'),/≥/)
 await p.check('#ballFill');await p.click('#ballRun')
 await p.waitForFunction(()=>!!segPreview)
 assert.equal(await count(),expected+voids)
 assert.equal(await p.evaluate(()=>segPreview.out.length),145)
 console.log('Bright density, 145 slices, gap filling and open notch passed',expected,voids)
 assert.deepEqual(errors,[])
 console.log('Auto density, isolated noise, XYZ mask, orthogonal guides, preview, undo and redo passed')
 }finally{await browser.close()}
})()
