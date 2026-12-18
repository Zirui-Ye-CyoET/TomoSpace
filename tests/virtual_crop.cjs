const {chromium}=require('playwright'),assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try{
 const p=await browser.newPage({viewport:{width:1500,height:850}})
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(5000)
 await p.goto((process.env.TOMO_PAGE||require('url').pathToFileURL(process.cwd()+'/outputs/TomoSpace.html').href));await p.click("#resume");await p.waitForSelector("#resume",{state:"detached"})
 const data=Buffer.alloc(1024+128**3)
 for(const [i,n] of [[0,128],[1,128],[2,128],[7,128],[8,128],[9,128],[16,1],[17,2],[18,3]])data.writeInt32LE(n,4*i)
 for(let i=10;i<13;i++)data.writeFloatLE(256,i*4)
 for(let i=1024;i<data.length;i++)data[i]=i%199
 await p.setInputFiles('#file',{name:'test.mrc',mimeType:'application/octet-stream',buffer:data});await require('./open-gallery.js')(p)
 await p.waitForFunction(()=>volume?.name==='test.mrc')
 await p.click('#measureNew');assert(await p.evaluate(()=>measuring));await p.keyboard.press('Escape')
 await p.click('#create');assert(await p.evaluate(()=>draw));await p.keyboard.press('Escape')
 await p.evaluate(()=>{
  roiFolders.push('Other')
  items=[[[10,15,20],[50,65,60]],[[30,25,26],[90,85,86]]].map((bounds,i)=>({bounds,history:[],folder:roiFolders[i],checked:false}))
  listItems();render()
 })
 const rows=p.locator('#roiFolders .instance')
 const button=p.locator('#focus')
 const inactive=async()=>{
  assert(await button.isDisabled())
  assert.equal(await button.getAttribute('aria-pressed'),'false')
  assert(await p.evaluate(()=>!crop))
 }
 await inactive()
 await rows.first().locator('input').click()
 await inactive()
 await rows.first().click()
 assert(await button.isEnabled())
 await p.click('#roiClear')
 await inactive()
 await rows.last().click()
 await button.click()
 assert(await p.evaluate(()=>crop&&current===1))
 for(const i of [0,1,0]){
  await rows.nth(i).click()
  assert(await p.evaluate(i=>crop&&current===i&&R===items[i].bounds&&views.filter(v=>v.a).every(v=>v.transform.l===R[0]&&!v.rect),i))
 }
 await p.click('#modToggle')
 await p.evaluate(()=>{
  obj.size=12
  obj.items=[[10,15,20],[32.25,42.5,40],[50,40,40],[28,14.9,40],[30,40,60],[35,35,59.75]].map(p=>[p])
  resetNames(obj);obj.expanded=true;modUpdate()
 })
 assert.equal(await p.locator('#modTree .instance').count(),3)
 assert(await p.evaluate(()=>{
  const v=views[0],g=v.g,old=g.arc,arcs=[]
  g.arc=function(...a){arcs.push(a);old.apply(this,a)}
  modelOverlay(v);g.arc=old
  const p=obj.items[1][0],[x,y]=modProject(v,p)
  return arcs.length===1&&modHit(v,x,y)?.point===p&&!modHit(v,...modProject(v,obj.items[2][0]))
 }))
 const c=await p.locator('section canvas').first().boundingBox()
 await p.mouse.click(c.x+c.width/2,c.y+c.height/2,{button:'middle'})
 const result=await p.evaluate(()=>{
  volume.offsetXYZ=[100,200,300]
  return JSON.parse(nativeModel())
 })
 const coords=result.roiCoordinates
 assert.equal(result.objects[0].items.length,7)
 assert.equal(coords.activeROI,'ROI 001')
 assert.deepEqual(coords.regions[0].particles.map(m=>m.instanceIndex),[0,1,5,6])
 assert.deepEqual(coords.regions[0].particles[1].localXYZ,[22.25,27.5,20])
 assert.deepEqual(coords.regions[1].particles[0].localXYZ,[2.25,17.5,14])
 for(const roi of coords.regions)for(const m of roi.particles){
  m.localXYZ.forEach((x,i)=>assert(Math.abs(x+roi.parentStartXYZ[i]-m.parentXYZ[i])<1e-9))
 }
 const files=await p.evaluate(async()=>{
  const out=new Map()
  const old=saveLocal,active=chosen
  saveLocal=async(n,b)=>{out.set(n,b);return n};chosen={}
  try{
   for(const format of ['mod','r3','r5'])await saveModel(format)
   return await Promise.all([...out].filter(([n])=>n.endsWith('.roi.json')).map(async([n,b])=>JSON.parse(await b.text())))
  }finally{saveLocal=old;chosen=active}
 })
 assert.equal(files.length,3)
 for(const f of files)assert.deepEqual(f.regions,coords.regions)
 await p.click('#modToggle')
 await rows.nth(1).click()
 await p.click('#modToggle')
 assert.equal(await p.locator('#modTree .instance').count(),coords.regions[1].particles.length)
 await p.click('#modToggle');await p.click('#focus');await rows.first().click()
 assert(await p.evaluate(()=>!crop))
 await p.locator('#roiFolders .branch').first().click()
 await inactive()
 await rows.nth(1).click()
 await button.click()
 await p.keyboard.press('Delete')
 await inactive()
 await rows.first().click()
 assert(await button.isEnabled())
 assert(await p.evaluate(()=>!crop))
 await p.click('#create')
 await inactive()
 await p.keyboard.press('Escape')
 await inactive()
 assert.deepEqual(errors,[])
 console.log('Virtual crop switching, overlay, hit test, subvoxel coordinates, overlapping ROIs and four export paths passed')
 }finally{await browser.close()}
})()
