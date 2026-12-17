const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs')
const path=require('node:path'),{spawn}=require('node:child_process'),http=require('node:http')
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
 const proxy=http.createServer()
 const requests=[]
 const big=process.env.LARGE==='1'
 if(big){
  const file=path.join(data,'切片 A.mrc'),h=bytes.subarray(0,1024)
  for(const [i,n] of [[0,1024],[1,1024],[2,512],[3,2],[7,1024],[8,1024],[9,512]])h.writeInt32LE(n,4*i)
  fs.writeFileSync(file,h)
  fs.truncateSync(file,1024+2**31)
  const fd=fs.openSync(file,'r+')
  const row=Buffer.alloc(4096)
  for(let x=0;x<1024;x++)row.writeFloatLE(x,4*x)
  fs.writeSync(fd,row,0,4096,1024+256*4194304)
  fs.closeSync(fd)
 }
 await new Promise(ok=>proxy.listen(0,'127.0.0.1',ok))
 const proc=spawn(process.env.TS_PYTHON||'python3',['TomoSpace_HPC.py','--data-root',data,'--work-root',work,'--stream','--jupyter-base','http://127.0.0.1:'+proxy.address().port+'/user/labtest/lab'],{windowsHide:true})
 proc.stderr.pipe(process.stderr)
 let browser
 try{
 const info=await new Promise((ok,fail)=>{proc.stdout.once('data',x=>ok({url:x.toString().trim().split(' ').at(-1)}));proc.once('exit',fail)})
 const prefix=new URL(info.url).pathname
 const port=+prefix.split('/').at(-2)
 proxy.on('request',(req,res)=>{
  if(!req.url.startsWith(prefix)){res.writeHead(404);res.end();return}
  if(req.method==='POST'&&req.headers['x-xsrftoken']!=='xyz'){res.writeHead(403);res.end();return}
  const route='/'+req.url.slice(prefix.length)
  const upstream=http.request({hostname:'127.0.0.1',port,path:route,headers:{...req.headers,host:'127.0.0.1:'+port},method:req.method},r=>{
    requests.push([route,+r.headers['content-length'],r.statusCode])
    if(req.method==='GET')r.headers['set-cookie']='_xsrf=xyz; Path=/'
    res.writeHead(r.statusCode,r.headers);r.pipe(res)
  })
  upstream.on('error',()=>res.destroy());req.pipe(upstream)
 })
 browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'})
 const p=await browser.newPage(),errors=[]
 p.setDefaultTimeout(20000)
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
 await p.goto(info.url)
 await p.waitForSelector('#open')
 const bad=await p.evaluate(async root=>{
  const req=async(path,body,key=local.key)=> (await window.tsFetch(path,{method:'POST',headers:{'X-TomoSpace':key},body})).status
  return [await req('/remote/ui','','bad'),await req('/remote/list',JSON.stringify({path:root,kind:'volumes'})),await req('/working-directory',root)]
 },root)
 assert.deepEqual(bad,[403,400,400])
 await p.click('#open')
 await p.locator('#rpRows .rpFile').filter({hasText:'切片 A.mrc'}).click()
 await p.click('#rpOK')
 await p.locator('#galleryGrid .cardNav[aria-disabled=false]').waitFor()
 console.log('Gallery',await p.evaluate(()=>streamBytes))
 await p.evaluate(()=>{tomos[0].selected=true;showXY(0)})
 await p.waitForFunction(()=>tomos[0].stack.refined)
 await p.evaluate(()=>{reviewNow().pose.angles=[13,23,7];paintView()})
 await p.waitForFunction(()=>tomos[0].stack.refined)
 console.log('View',await p.evaluate(()=>streamBytes))
 await p.evaluate(()=>navigateXY(0))
 await p.waitForFunction(()=>!gallery.open&&volume?.stream&&views.filter(v=>v.a).every(v=>v.refined))
 assert.equal(await p.evaluate(()=>currentTomo.index),0)
 console.log('Navigate',await p.evaluate(()=>streamBytes))
 const test=await p.evaluate(async()=>{
  const result=views[0].raw[(D[1]-1)*D[0]+5]
  for(let z=5;z<=17;z++){P[2]=z;render()}
  const blob=await cropMRC(volume,cropInfo(volume,[[2,3,4],[6,7,8]],'ROI'),()=>{})
  return [result,new Uint8Array(await blob.arrayBuffer())[1024]]
 })
 assert.equal(test[0],big?5:(1024+32*4096+5)%177)
 if(!big)assert.equal(await p.evaluate(async()=>{const src=await streamContours(volume,{a:[1,2,0],box:full},ballSections({rings:[{x:24,y:30,r:5,z:10},{x:25,y:31,r:6,z:25}]}),()=>true);return voxel(src,16+64*(24+64*30))}),bytes.readInt8(1024+16+64*(24+64*30)))
 if(!big)assert.equal(test[1],(1024+4*4096+3*64+2)%177)
 await p.waitForFunction(()=>views[0].refined&&!streamJobs.size)
 assert(!requests.some(([path])=>path==='/input/0'))
 if(big){assert.deepEqual(errors,[]);console.log(requests);return}
 await p.evaluate(()=>{slicerMode(true);oblique.angles[0]=30;finishSlice()})
 await p.waitForFunction(()=>oblique.refined)
 await p.evaluate(()=>slicerMode(false))
 await p.click('#projectsBtn');await p.fill('#projectName','Remote');await p.click('#saveProject')
 await p.waitForFunction(()=>!projectBusy)
 assert(fs.existsSync(path.join(work,'Project','Remote.tsp')),await p.textContent('#projectStatus'))
 await p.reload();await p.click('#projectsBtn');await p.click('#openProject')
 await p.click('#rpWork');await p.locator('.rpFile').filter({hasText:'Project'}).click()
 await p.locator('.rpFile').filter({hasText:'Remote.tsp'}).click();await p.click('#rpOK')
 await p.waitForFunction(()=>!projectBusy&&currentTomo?.name==='切片 A.mrc')
 assert.deepEqual(errors,[])
 console.log(requests);console.log('HPC stream proxy, access policy, MRC, project save and relink passed')
 }finally{
 if(browser)await browser.close()
 proxy.close();proc.kill();fs.rmSync(root,{recursive:true,force:true,maxRetries:10})
 }
})()
