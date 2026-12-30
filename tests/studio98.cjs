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
 page.setDefaultTimeout(15000)
 await page.goto((process.env.TOMO_PAGE||require('url').pathToFileURL(process.cwd()+'/outputs/TomoSpace.html').href));await page.click("#resume");await page.waitForSelector("#resume",{state:"detached"})
 await page.setInputFiles('#file',file('spheres.mrc'));await require('./open-gallery.js')(page)
 await page.waitForFunction(()=>volume?.name==='spheres.mrc')
 await page.click('#scenePanel summary')
 await page.click('#sceneShow')
 await page.evaluate(()=>{window.TS_TEST_GL=true})
 await page.click('#navStudio')
 assert(await page.isVisible('#studio98'))
 await page.selectOption('#studio98 [data-key=mode]','surface')
 const response=await page.evaluate(async()=>{
   const s=Studio98
   await s.act('bookmark');await s.act('key')
   angle+=.7;render();await s.act('key')
   document.querySelector('[data-seconds]').value='.5'
   const entry=currentTomo.studio98
   const d=s.frame(entry.path[0],entry.path[1],.5)
   await s.act('focus');await s.act('focus')
   return [entry.bookmarks.length,entry.path.length,d.angle-entry.path[0].angle,s.report().textures.length]
 })
 assert.deepEqual(response.slice(0,2),[1,2])
 assert(Math.abs(response[2]-.35)<1e-6)
 assert(response[3]>0)
 await page.evaluate(()=>Studio98.act('play'))
 const download=page.waitForEvent('download',{timeout:18000})
 await page.evaluate(async()=>{
  await Studio98.act('record')
  for(let i=0;i<8;i++){angle+=.03;render();await new Promise(requestAnimationFrame)}
  await Studio98.act('stop')
 })
 const d=await download
 const bytes=require('fs').readFileSync(await d.path())
 assert.equal(bytes.subarray(0,4).toString('hex'),'1a45dfa3')
 await page.evaluate(()=>Studio98.act('close'))
 assert(!await page.isVisible('#studio98'))
 assert.deepEqual(errors,[])
 console.log('PASS Studio camera interpolation, focus, GL surface and WebM',bytes.length)
 }finally{await browser.close()}
})()
