const {chromium}=require('playwright'),assert=require('node:assert/strict')
;(async()=>{
 const b=await chromium.launch({channel:'msedge'})
 try{
 const p=await b.newPage({viewport:{width:1280,height:800}}),errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 await p.goto((process.env.TOMO_PAGE||require('node:url').pathToFileURL(process.cwd()+'/outputs/TomoSpace.html').href)+'#model');await p.click("#resume");await p.waitForSelector("#resume",{state:"detached"})
 p.setDefaultTimeout(3000)
 const rows=p.locator('#modTree .instance'),chosen=p.locator('.instance.chosen')
 const planes=()=>p.locator('article:visible').count()
 assert.equal(await planes(),3)
 await rows.nth(0).click()
 assert(await p.evaluate(()=>[views[1],views[3]].every(v=>{
  const [x,y]=modProject(v,P)
  return v.detail&&Math.abs(x-v.c.width/2)<1&&Math.abs(y-v.c.height/2)<1
 })))

 const scales=()=>p.evaluate(()=>views.filter(v=>v.a).map(v=>v.transform.s))
 const initial=await scales()
 await p.click('#zoomIn')
 const zoomed=await scales()
 for(const i of [1,2])assert(Math.abs(zoomed[i]/initial[i]-zoomed[0]/initial[0])<1e-5)
 const setXY=async n=>{await p.fill('#zoomValue',String(n));await p.press('#zoomValue','Enter');return scales()}
 const eight=await setXY(8),twenty=await setXY(20),five=await setXY(5)
 for(const i of [1,2]){
  const ratio=initial[i]/initial[0]
  for(const result of [eight,twenty,five])assert(Math.abs(result[i]-Math.min(8,result[0]*ratio))<1e-5)
 }
 await p.locator('article .bar b').nth(1).click()
 await setXY(12)
 await p.locator('article .bar b').first().click()
 assert.equal((await setXY(30))[1],12)
 assert.deepEqual(await p.evaluate(()=>[0,1,2].map(type=>highlightFor({type}))),['#ff0000','#ff0000','#ff0000'])
 await setXY(zoomed[0])
 await p.evaluate(()=>{views[1].pan=[20,30];views[1].followParticle=false;render()})
 const xy=await p.locator('article canvas').first().boundingBox()
 const [x,y]=await p.evaluate(()=>modProject(views[0],obj.items[instance][0]))
 await p.mouse.click(x+xy.x,y+xy.y)
 assert(await p.evaluate(()=>[views[1],views[3]].every(v=>{
  const [x,y]=modProject(v,obj.items[instance][0])
  return Math.hypot(x-v.c.width/2,y-v.c.height/2)<.01
 })))
 await rows.nth(2).click({modifiers:['Control']})
 assert.equal(await chosen.count(),2)
 await rows.nth(4).click({modifiers:['Shift']})
 assert.equal(await chosen.count(),3)
 const counts=()=>p.evaluate(()=>objects.slice(0,2).map(o=>o.items.length))
 const [n,m]=await counts()
 await p.keyboard.press('Delete')
 assert.deepEqual(await counts(),[n-3,m])
 await p.click('#modBack');assert.equal(await chosen.count(),3)
 const target=p.locator('[title="Landmarks"]')
 const pts=await p.evaluate(()=>Array.from(modSelection))
 await rows.nth(3).dragTo(target)
 assert.deepEqual(await counts(),[n-3,m+3])
 assert.deepEqual(await p.evaluate(()=>obj.items.slice(-3)),pts)
 assert.equal(await chosen.count(),3)
 await p.click('#modBack');assert.deepEqual(await counts(),[n,m])
 await rows.nth(1).dragTo(target)
 assert.deepEqual(await counts(),[n-1,m+1])
 assert.equal(await p.evaluate(()=>new Set(obj.names).size),m+1)
 await p.click('#triSwitch');assert.equal(await planes(),4)
 await p.click('#modFocus')
 const resize=async(index,dx,dy)=>{
  const r=await p.locator('.splitGrip').nth(index).boundingBox(),x=r.x+r.width/2,y=r.y+r.height/2
  await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+dx,y+dy,{steps:4});await p.mouse.up()
 }
 const sizes=()=>p.evaluate(()=>views.map(v=>[v.c.clientWidth,v.c.clientHeight]))
 const before=await sizes()
 await resize(0,-55,0);await resize(1,0,24);await resize(2,0,-19)
 const after=await sizes()
 assert(after[0][0]<before[0][0]-50&&after[1][1]>before[1][1]+20&&after[2][1]>before[2][1]+15)
 await p.click('#modFocus')
 await p.click('#triSwitch');assert.equal(await planes(),3)
 await p.click('#nav');assert.equal(await planes(),4)
 await p.click('#box');assert.equal(await planes(),3)
 assert.deepEqual(errors,[])
 console.log('Range, Ctrl, batch deletion, undo, classification, three planes passed')
 }finally{await b.close()}
})()
