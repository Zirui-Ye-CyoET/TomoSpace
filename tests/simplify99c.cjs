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
   await p.click('#tsBtnSettings')
   await p.click('#tsSettingsHost summary:text-is("Performance")')
   await p.selectOption('#qualityLimit','128')
   await p.keyboard.press('Escape')
   assert(await p.isHidden('#tsSettingsMenu'))
   assert.equal(await p.locator('#modHighlight,#annDialog,#rvShot').count(),0)
   assert.deepEqual(errors,[])
   await p.close()
  }
  console.log('PASS both legacy recovery orders, Settings and retired controls')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
