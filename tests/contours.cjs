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
 await p.click('#ballStart')
 await ring(0,7,16.5,24.5,3)
 await ring(0,16,16.5,24.5,9.5)
 await ring(0,25,16.5,24.5,3)
 await ring(0,20,16.5,24.5,8.8)
 assert.equal(await p.evaluate(()=>ball.rings.length),4)
 await p.click('#ballRings button:nth-child(2)')
 await p.hover('#xyZ');await p.mouse.wheel(0,-120)
 await p.waitForFunction(()=>ball.active.z===17)
 assert.deepEqual(await p.evaluate(()=>ball.rings.map(r=>r.z)),[7,17,20,25])
 await p.hover('article:first-child canvas');await p.mouse.wheel(0,120)
 await p.waitForFunction(()=>ball.active.z===16)
 await p.click('#addGuide');await p.selectOption('#guideShape','Freehand')
 await p.evaluate(()=>setSlice(2,12))
 const drawPath=async pts=>{
  const [x,y,s]=await p.evaluate(()=>{const v=views[0],r=v.c.getBoundingClientRect();return [r.x+v.transform.x(0),r.y+v.transform.y(0),v.transform.s]})
  for(let i=0;i<pts.length;i++){
   await p.mouse.move(x+s*pts[i][0],y-s*pts[i][1],{steps:i?6:1})
   if(!i)await p.mouse.down()
  }
  await p.mouse.up()
 }
 await drawPath([[10,18],[23,18],[23,30],[10,30],[10,18]])
 assert(await p.evaluate(()=>ball.rings.length===5&&ball.rings[1].points.length>6))
 await drawPath([[16,24],[17,24]])
 assert(await p.evaluate(()=>Math.abs(ball.active.x-17.5)<.2))
 const handle=await p.evaluate(()=>handleOf(ball.active))
 const radius=await p.evaluate(()=>ball.active.r)
 await drawPath([handle,[handle[0]+3,handle[1]]])
 assert(await p.evaluate(()=>ball.active.r)>radius)
 await p.selectOption('#ballMargin','custom');await p.fill('#marginValue','17.5');await p.click('#ballRun')
 await p.waitForFunction(()=>!!segPreview)
 assert.match(await p.evaluate(()=>segPreview.out[0].note),/17.5%/)
 await p.click('#segAccept')
 await p.click('#selectionFolder')
 await p.fill('[aria-label="Selection folder name"]','Cells');await p.keyboard.press('Enter')
 await p.click('#rightAdd')
 assert.equal(await p.evaluate(()=>activeLayer.group),'Cells')
 await p.locator('#layerRows .layerRow').last().dragTo(p.locator('#layerRows summary').first())
 await p.click('#selectionBack')
 assert.equal(await p.evaluate(()=>activeLayer.group),'Cells')
 await p.locator('#layerRows .layerRow').last().dragTo(p.locator('#layerRows summary').first())
 await p.keyboard.press('Enter')
 assert(await p.evaluate(()=>!selectionPending&&activeLayer.group==='Common'))
 await p.locator('#layerRows summary span').filter({hasText:'Cells'}).first().click()
 await p.keyboard.press('Delete')
 assert(await p.evaluate(()=>!selectionGroups.includes('Cells')))
 await p.click('#slabPanel summary')
 await p.waitForFunction(()=>angle===0&&elevation===0)
 assert.deepEqual(errors,[])
 console.log('Variable contours, reposition, freehand edits, margin, folders and slab orientation passed')
 }finally{await browser.close()}
})()
