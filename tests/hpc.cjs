const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs')
const path=require('node:path'),{spawn}=require('node:child_process'),net=require('node:net')
;(async()=>{
 const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'ts-hpc-'))
 const data=path.join(root,'data'),work=path.join(root,'private')
 fs.mkdirSync(data)
 const bytes=Buffer.alloc(1024+64**3)
 for(const [i,n] of [[0,64],[1,64],[2,64],[7,64],[8,64],[9,64],[16,1],[17,2],[18,3]])bytes.writeInt32LE(n,4*i)
 for(let i=10;i<13;i++)bytes.writeFloatLE(128,i*4)
 for(let i=1024;i<bytes.length;i++)bytes[i]=i%177
 fs.writeFileSync(path.join(data,'切片 A.mrc'),bytes)
 fs.writeFileSync(path.join(data,'a.mdoc'),'PixelSpacing = 2')
 const proxy=net.createServer()
 await new Promise(ok=>proxy.listen(0,'127.0.0.1',ok))
 const proc=spawn(process.platform==='win32'?'python':'python3',['TomoSpace_HPC.py','--data-root',data,'--work-root',work,'--local-port',String(proxy.address().port)],{windowsHide:true})
 proc.stderr.pipe(process.stderr)
 let browser
 try{
 const info=await new Promise((ok,fail)=>{proc.stdout.once('data',x=>ok(JSON.parse(x.toString())));proc.once('exit',fail)})
 proxy.on('connection',socket=>{
  const upstream=net.connect(info.port,'127.0.0.1')
  upstream.on('error',()=>socket.destroy());socket.on('error',()=>upstream.destroy())
  socket.pipe(upstream).pipe(socket)
 })
 browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'})
 const p=await browser.newPage(),errors=[]
 p.setDefaultTimeout(7000)
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
 await p.goto(info.url)
 await p.waitForSelector('#open')
 const bad=await p.evaluate(async root=>{
  const req=async(path,body,key=local.key)=> (await fetch(path,{method:'POST',headers:{'X-TomoSpace':key},body})).status
  return [await req('/remote/ui','','bad'),await req('/remote/list',JSON.stringify({path:root,kind:'volumes'})),await req('/working-directory',root)]
 },root)
 assert.deepEqual(bad,[403,400,400])
 await p.click('#open')
 await p.locator('#rpRows .rpFile').filter({hasText:'切片 A.mrc'}).click()
 await p.click('#rpOK')
 await p.locator('#galleryGrid .cardNav[aria-disabled=false]').click()
 await p.waitForFunction(()=>!gallery.open&&volume?.shape[2]===64)
 assert.equal(await p.evaluate(()=>currentTomo.index),0)
 await p.click('#projectsBtn');await p.fill('#projectName','Remote');await p.click('#saveProject')
 await p.waitForFunction(()=>!projectBusy)
 assert(fs.existsSync(path.join(work,'Project','Remote.tsp')),await p.textContent('#projectStatus'))
 await p.reload();await p.click('#projectsBtn');await p.click('#openProject')
 await p.click('#rpWork');await p.locator('.rpFile').filter({hasText:'Project'}).click()
 await p.locator('.rpFile').filter({hasText:'Remote.tsp'}).click();await p.click('#rpOK')
 await p.waitForFunction(()=>!projectBusy&&currentTomo?.name==='切片 A.mrc')
 assert.deepEqual(errors,[])
 console.log('HPC tunnel proxy, access policy, MRC, project save and relink passed')
 }finally{
 if(browser)await browser.close()
 proxy.close();proc.kill();fs.rmSync(root,{recursive:true,force:true})
 }
})()