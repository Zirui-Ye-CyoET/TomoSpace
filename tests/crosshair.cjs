const {chromium}=require('playwright'),assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try{
  const p=await browser.newPage({viewport:{width:1500,height:840}})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.goto((process.env.TOMO_PAGE||require('url').pathToFileURL(process.cwd()+'/outputs/TomoSpace.html').href));await p.click("#resume");await p.waitForSelector("#resume",{state:"detached"})
  const data=Buffer.alloc(1024+128**3)
  for(const [i,n] of [[0,128],[1,128],[2,128],[7,128],[8,128],[9,128],[16,1],[17,2],[18,3]])data.writeInt32LE(n,4*i)
  for(let i=1024;i<data.length;i++)data[i]=i%199
  await p.setInputFiles('#file',{name:'test.mrc',mimeType:'application/octet-stream',buffer:data});await require('./open-gallery.js')(p)
  await p.waitForFunction(()=>volume?.name==='test.mrc')
  await p.evaluate(()=>{
   window.planes=views.filter(v=>v.a)
   window.pixels=()=>planes.map(({c,g})=>g.getImageData(0,0,c.width,c.height).data)
   window.matches=(before,tolerance=0)=>pixels().every((a,i)=>a.every((x,j)=>Math.abs(x-before[i][j])<=tolerance))
  })
  for(let i=0;i<3;i++){
   const [x,y]=await p.evaluate(i=>{
    const r=planes[i].c.getBoundingClientRect()
    return [Math.floor(r.x+r.width/2),Math.floor(r.y+r.height/2)]
   },i)
   await p.mouse.move(x-40,y-36);await p.mouse.down()
   await p.mouse.move(x+36,y+28,{steps:7})
   assert(await p.evaluate(i=>{
    const v=planes[i],c=v.c,id=drag.id
    for(let n=0;n<120;n++)move({pointerId:id,offsetX:c.width/2+n%50,offsetY:c.height/2-n%40},v)
    return !!crossFrame
   },i))
   await p.mouse.up()
   assert(await p.evaluate(({i,x,y})=>{
    const v=planes[i],r=v.c.getBoundingClientRect(),q=v.pos(x+36-r.x,y+28-r.y)
    if(crossFrame||drag||q.some((n,j)=>n!==P[v.a[j]]))return false
    const before=pixels()
    for(const {c} of planes)c.width=c.width
    render()
    // Reallocating the canvas can shift edge antialiasing by one channel level.
    return matches(before,1)
   },{i,x,y}))
  }
  await p.click('#box')
  const rect=await p.locator('section canvas').first().boundingBox()
  const x=rect.x+rect.width/2,y=rect.y+rect.height/2
  await p.mouse.move(x-90,y-70);await p.mouse.down();await p.mouse.move(x+90,y+70);await p.mouse.up()
  await p.keyboard.press('Escape')
  await p.click('#roiFolders .instance')
  await p.click('#focus')
  assert(await p.evaluate(()=>{
   if(!crop||planes.some(v=>v.rect)||!$('#details output').hidden)return false
   const before=pixels()
   enabled=false
   for(const v of planes){v.g.clearRect(0,0,v.c.width,v.c.height);slice(v,v.c.width,v.c.height);barOnScreen(v)}
   enabled=true
   return matches(before)
  }))
  await p.click('#measure')
  await p.mouse.click(x-20,y,{button:'middle'});await p.mouse.click(x+20,y,{button:'middle'})
  assert(await p.evaluate(()=>!!ruler.v.readout&&JSON.stringify(measures[0].region)===JSON.stringify(R)))
  await p.keyboard.press('Escape');await p.click('#focus')
  assert(await p.evaluate(()=>!crop&&planes.every(v=>v.rect)&&!$('#details output').hidden))
  assert.deepEqual(errors,[])
  console.log('Linked drag final pixels, virtual crop overlay, measurement region and parent restore passed')
 }finally{await browser.close()}
})()
