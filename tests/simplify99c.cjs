const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const url=process.env.TOMO_PAGE||require('node:url').pathToFileURL(process.cwd()+'/outputs/TomoSpace.html').href;
(async()=>{
 const browser=await chromium.launch()
 try{
  for(const legacy of ['models','sessions']){
   const p=await browser.newPage({viewport:{width:1366,height:850}})
   const errors=[]
   p.on('pageerror',e=>errors.push(e.message))
   await p.goto(url)
   await p.click('#resume')
   await p.waitForSelector('#resume',{state:'detached'})
   const actual=await p.evaluate(async store=>{
    await new Promise((resolve,reject)=>{
     const req=indexedDB.deleteDatabase('TomoSpaceRecovery')
     req.onsuccess=resolve
     req.onerror=()=>reject(req.error)
    })
    await new Promise((resolve,reject)=>{
     const req=indexedDB.open('TomoSpaceRecovery',1)
     req.onupgradeneeded=()=>req.result.createObjectStore(store).put('legacy','old')
     req.onsuccess=()=>{req.result.close();resolve()}
     req.onerror=()=>reject(req.error)
    })
    await recoveryDB('new','session')
    await recoveryStore('new','model')
    return [await recoveryTransaction(store,'old'),await recoveryDB('new'),await recoveryStore('new')]
   },legacy)
   assert.deepEqual(actual,['legacy','session','model'])
   for(const screen of [true,false]){
    assert.deepEqual(await p.evaluate(screen=>{
     const c=document.createElement('canvas'),g=c.getContext('2d')
     c.width=300;c.height=200
     const style=document.querySelector('#barStyle').value
     const bar=SharedScaleBar.renderOnCanvas(g,{pixels:80,label:'20 nm',bottom:200,w:300,h:200,screen,outline:style==='outline'})
     const alpha=(x,y)=>g.getImageData(x,y,1,1).data[3]
     return [style,bar.pixels,bar.label,alpha(230,186),alpha(230,189),alpha(204,185)]
    },screen),['plain',80,'20 nm',255,0,0])
   }
   await p.click('#tsBtnSettings')
   await p.click('#tsSettingsHost summary:text-is("Performance")')
   await p.selectOption('#qualityLimit','128')
   await p.keyboard.press('Escape')
   assert(await p.isHidden('#tsSettingsMenu'))
   assert(await p.evaluate(()=>document.querySelector('section').matches('main section')))
   assert.equal(await p.locator('#modHighlight,#annDialog,#rvShot').count(),0)
   assert.deepEqual(errors,[])
   await p.close()
  }
  console.log('PASS both legacy recovery orders, Settings and retired controls')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
