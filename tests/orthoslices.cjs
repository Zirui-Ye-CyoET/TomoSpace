const {chromium}=require('playwright'),assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']})
 try{
 const page=await browser.newPage({viewport:{width:1500,height:880}})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.setDefaultTimeout(4500)
 const key=k=>page.keyboard.press(k)
 await page.goto((process.env.TOMO_PAGE||require('url').pathToFileURL(process.cwd()+'/outputs/TomoSpace.html').href));await page.click("#resume");await page.waitForSelector("#resume",{state:"detached"})
 await page.click('#scenePanel summary');await page.click('#sceneShow')
 assert.equal(await page.evaluate(()=>primary),2)
 const backend=await page.evaluate(()=>views[2].backend)
 console.log('Backend:',backend)
 if(process.env.SCENE_CAPTURE){
  await page.mouse.move(2,2)
  await page.screenshot({path:'work/Orthoslices.png'})
 }
 const data=Buffer.alloc(1024+128*96*64)
 for(const [i,n] of [[0,128],[1,96],[2,64],[7,128],[8,96],[9,64],[16,1],[17,2],[18,3]])data.writeInt32LE(n,4*i)
 for(const [i,n] of [[10,256],[11,192],[12,256]])data.writeFloatLE(n,4*i)
 for(let z=0;z<64;z++)for(let y=0;y<96;y++)for(let x=0;x<128;x++)data[1024+x+128*(y+96*z)]=x+y
 await page.setInputFiles('#file',{name:'xyz.mrc',buffer:data,mimeType:'application/octet-stream'});await require('./open-gallery.js')(page)
 await page.waitForFunction(()=>volume?.name==='xyz.mrc')
 if(!await page.isVisible('#sceneShow'))await page.click('#scenePanel summary')
 if(await page.evaluate(()=>primary!==2))await page.click('#sceneShow')
 await page.selectOption('#renderStyle','planes')
 const view=page.locator('section article').nth(2).locator('canvas')
 assert(await page.evaluate(()=>{
  const v=views[2]
  return v.faces.length===3&&v.faces.every(f=>f.img===views.find(t=>t.a?.[2]===f.k).real)&&Math.abs(v.basis[2][1]/v.fit+2*Math.cos(elevation))<1e-8
 }))
 await page.click('#planeXZ');await page.click('#planeYZ')
 const xyz=[38,35,32]
 const location=await page.evaluate(p=>{
  const v=views[2],r=v.c.getBoundingClientRect(),[x,y]=v.project(p.map(n=>n+.5))
  return [x+r.x,y+r.y]
 },xyz)
 await page.mouse.click(...location)
 assert.deepEqual(await page.evaluate(()=>P),xyz)
 for(const fallback of [false,true]){
  assert(await page.evaluate(fallback=>{
   const gl=planeRenderer
   if(fallback)planeRenderer=null
   render()
   const v=views[2],expected=[[18,17,32],[92,79,32]].every(p=>{
    const [x,y]=v.project(p.map(n=>n+.5))
    const val=v.g.getImageData(Math.floor(x),Math.floor(y),1,1).data
    return val[3]===255&&Math.abs(val[0]-grayFor((p[0]+p[1])<<24>>24))<=4
   })
   planeRenderer=gl;render()
   return expected
  },fallback))
 }
 await page.click('#planeXZ');await page.click('#planeYZ')
 const r=await view.boundingBox()
 await page.mouse.move(r.x+60,r.y+60);await page.mouse.down()
 await page.mouse.move(r.x+119,r.y+102,{steps:4});await page.mouse.up()
 assert(await page.evaluate(()=>angle!==.61&&elevation!==.51))
 await page.mouse.wheel(0,-120);await page.waitForFunction(()=>views[2].zoom>views[2].fit)
 await page.mouse.down({button:'middle'});await page.mouse.move(r.x+159,r.y+137);await page.mouse.up({button:'middle'})
 assert(await page.evaluate(()=>views[2].pan.some(n=>n!==0)))
 await page.click('#sceneHome')
 assert(await page.evaluate(()=>angle===.61&&elevation===.51&&views[2].zoom===null&&views[2].pan.every(n=>!n)))
 for(const [kind,button] of [['roi','#roiCreateFolder'],['measure','#folderCreate']]){
  const folder=page.locator('#'+kind+'Folders .branch').filter({hasText:'Review'})
  await page.click(button);await page.fill('#folderName','Review');await key('Enter')
  await folder.locator('span').click();await key('Escape')
  assert.equal(await folder.count(),0)
  await key('Control+z');assert.equal(await folder.count(),1)
  await folder.locator('span').dblclick();await page.fill('#folderName','Editing');await key('Escape')
  assert.equal(await folder.count(),1)
 }
 await page.evaluate(()=>{
  items=[{bounds:[[10,15,20],[78,75,60]],folder:'Review',checked:false,history:[]}]
  listItems();activate(0)
  if(primary!==2)promote(2)
 })
 assert(await page.evaluate(()=>views[2].handles.length===6&&views[2].edges.length===12))
 await page.click('#focus')
 assert(await page.evaluate(()=>crop&&views[2].faces.every(f=>f.lo===R[0]&&f.hi===R[1])&&!views[2].handles.length))
 await page.click('#focus')
 const group=page.locator('#roiFolders .branch').filter({hasText:'Review'})
 await group.locator('span').click();await key('Escape');await page.click('#decline')
 assert.equal(await group.count(),1)
 await group.locator('span').click();await key('Escape');await page.click('#proceed')
 assert.equal(await group.count(),0)
 await key('Control+z');assert.equal(await group.count(),1)
 assert.deepEqual(errors,[])
 console.log('Orthoslices, physical scaling, texture samples, pick, camera, ROI/crop and folder Esc passed')
 }finally{await browser.close()}
})()
