const {chromium}=require('playwright'),assert=require('node:assert/strict')
;(async()=>{
 const b=await chromium.launch({channel:'msedge'})
 try{
  const p=await b.newPage(),errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.goto((process.env.TOMO_PAGE||require('node:url').pathToFileURL(process.cwd()+'/outputs/TomoSpace.html').href));await p.click("#resume");await p.waitForSelector("#resume",{state:"detached"})
  const set=async n=>{await p.fill('#zoomValue',String(n));await p.press('#zoomValue','Enter')}
  await set(1)
  await p.keyboard.press('Equal')
  assert.equal(await p.evaluate(()=>views[0].transform.s),1.25)
  await p.keyboard.press('Minus')
  await p.locator('article .bar b').nth(1).click()
  await set(2.75)
  assert.deepEqual(await p.evaluate(()=>views.slice(0,2).map(v=>v.transform.s)),[1,2.75])
  const pan=await p.evaluate(()=>views[1].pan)
  const rect=await p.locator('article canvas').nth(1).boundingBox()
  await p.mouse.move(rect.x+90,rect.y+70);await p.mouse.down({button:'middle'})
  await p.mouse.move(rect.x+115,rect.y+80);await p.mouse.up({button:'middle'})
  assert.deepEqual(await p.evaluate(()=>views[1].pan),[pan[0]+25,pan[1]+10])
  await p.click('#zoomFit')
  assert.deepEqual(await p.evaluate(()=>[views[1].zoom,...views[1].pan]),[null,0,0])
  await p.click('#slicer')
  await p.evaluate(()=>{
   const ctx=oblique.c.getContext('2d'),fill=ctx.fillRect
   ctx.fillRect=function(x,y,w,h){
    if(h===4)window.lastBar=[x+w,y,w]
    fill.call(this,x,y,w,h)
   }
   $('#barOn').checked=true;$('#barSize').value=50
   $('#barOn').dispatchEvent(new Event('change'))
  })
  assert.equal(await p.evaluate(()=>oblique.zoom),null)
  await set(1)
  await p.waitForFunction(()=>!sliceJob)
  const bar=await p.evaluate(()=>window.lastBar)
  assert.equal(bar[2],50)
  await p.keyboard.press('NumpadAdd')
  assert.equal(await p.evaluate(()=>oblique.screen.s),1.25)
  await set(2)
  await p.waitForFunction(()=>!sliceJob)
  const initial=await p.evaluate(()=>oblique.pan)
  const v=await p.locator('#sliceCanvas').boundingBox()
  await p.mouse.move(v.x+200,v.y+150);await p.mouse.down()
  await p.mouse.move(v.x+245,v.y+175);await p.mouse.up()
  assert.deepEqual(await p.evaluate(()=>[...oblique.pan,...lastBar]),[initial[0]+45,initial[1]+25,...bar.slice(0,2),100])
  await p.click('#zoomFit')
  assert.deepEqual(await p.evaluate(()=>[oblique.zoom,...oblique.pan]),[null,0,0])
  await p.click('#sliceClose')
  await p.setViewportSize({width:970,height:680})
  assert(await p.evaluate(()=>document.querySelector('header').scrollWidth<=970))
  assert.deepEqual(errors,[])
  console.log('Independent zoom, keyboard, middle pan, Fit and viewport bar passed')
 }finally{await b.close()}
})()
