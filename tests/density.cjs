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
 await page.setInputFiles('#file',file('spheres.mrc'));await require('./open-gallery.js')(page)
 await page.waitForFunction(()=>volume?.name==='spheres.mrc')
 await page.click('#scenePanel summary')
 await page.click('#sceneShow')
 await page.waitForFunction(()=>views[2].faces.length===0)
 const hits=()=>page.evaluate(()=>{
  const v=views[2]
  return [16,32,48].map(x=>{
   const [u,w]=v.project([x,24,16])
   return v.g.getImageData(Math.floor(u),Math.floor(w),1,1).data[3]>0
  })
 })
 await page.evaluate(()=>{angle=0;elevation=Math.PI/2;render()})
 assert.deepEqual(await hits(),[true,false,true])
 await page.check('#previewBand')
 await page.setInputFiles('#maskFile',file('mask.mrc',64,true))
 await page.waitForFunction(()=>usingMask())
 assert.deepEqual(await hits(),[true,false,false])
 assert.deepEqual(await page.evaluate(()=>{
  const g=views[0].densitySlice.canvas.getContext('2d')
  return [16,48].map(x=>g.getImageData(x,23,1,1).data[3]>0)
 }),[true,false])
 await page.uncheck('#applyMask')
 assert.deepEqual(await hits(),[true,false,true])
 await page.locator('#densityHist').scrollIntoViewIfNeeded()
 const r=await page.locator('#densityHist').boundingBox()
 await page.mouse.move(r.x+r.width*.33,r.y+20);await page.mouse.down()
 await page.mouse.move(r.x+r.width*.9,r.y+20);await page.mouse.up()
 assert(await page.evaluate(()=>band[1]>0&&band[1]<1))
 await page.fill('#densityHigh','-4');await page.keyboard.press('Tab')
 await page.fill('#densityHigh','-3.5');await page.keyboard.press('Tab')
 assert.deepEqual(await hits(),[false,false,false])
 await page.click('#resetBand')
 assert.deepEqual(await hits(),[true,false,true])
 for(const [f,msg] of [[file('small.mrc',32,true),'dimensions'],[file('shift.mrc',64,true,3),'origin']]){
  await page.setInputFiles('#maskFile',f)
  await page.waitForFunction(m=>document.querySelector('#maskError').textContent.includes(m),msg)
 }
 await page.check('#applyMask')
 await page.evaluate(()=>{
  items=[0,32].map(x=>({bounds:[[x,0,0],[x+32,48,32]],folder:'Common',checked:true,history:[]}))
  listItems();activate(0)
  if(primary!==2)promote(2)
 })
 await page.click('#focus')
 assert.equal((await hits())[0],true)
 await page.evaluate(()=>activate(1))
 assert.equal((await hits())[2],false)
 if(!await page.locator('#scenePanel').evaluate(el=>el.open))await page.click('#scenePanel summary')
 await page.click('#clearMask')
 assert.equal((await hits())[2],true)
 await page.evaluate(()=>{rayRenderer=null;render()})
 assert.equal(await page.evaluate(()=>views[2].faces.length),3)
 assert.deepEqual(errors,[])
 console.log('Volume pixels, density brush, raw highlight, permuted mask, grid checks, crop switching and fallback passed')
 }finally{await browser.close()}
})()
