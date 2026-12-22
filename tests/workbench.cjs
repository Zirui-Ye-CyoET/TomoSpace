const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process');
(async()=>{
 const home=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'welcome test '));
 const server=spawn('python3',['tomospace','--no-browser','--remote','--port','0','--data-root','Demo'],{env:{...process.env,HOME:home},stdio:['ignore','pipe','inherit']});
 const b=await chromium.launch({args:['--enable-unsafe-swiftshader']});
 try{
 const p=await b.newPage({viewport:{width:1280,height:760}}),errors=[];
 p.setDefaultTimeout(9000);
 p.on('pageerror',e=>{console.log(e.message);errors.push(e.message)});
 let url;for await(const line of require('node:readline').createInterface({input:server.stdout}))if(line.startsWith('http')){url=line;break}
 await p.goto(url);
 await p.waitForSelector('#newProject');
 if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/welcome.png'});
 assert.equal(await p.evaluate(()=>rows.length),0);
 await p.click('#newProject');
 const dir=path.join(home,'Grüppe A');
 await p.fill('#path',home);await p.fill('#name','../escape');await p.click('#go');
 assert(await p.locator('#error').textContent());
 await p.fill('#name','Grüppe A');await p.click('#go');
 await p.waitForFunction(()=>analysisReady&&paused);
 for(const key of 'Library Project Volume Measure Selection ROI Image Summary Model'.split(' '))assert(fs.statSync(path.join(dir,key)).isDirectory());
 await p.waitForSelector('#workspaceWelcome',{state:'detached'});
 const a=p.frames().find(f=>f.url().endsWith('full=1'));
 assert.equal(await a.inputValue('#projectName'),'Grüppe A');
 assert(await a.isVisible('#startEmpty'));assert(await a.isVisible('#galleryAdd'));
 assert.equal(await a.inputValue('#startPath'),dir);
 assert(await a.isDisabled('#startConfirm'));
 if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/start56.png'});
 await a.click('#galleryClose');assert(!await a.isVisible('main'));
 await a.click('#backStart');
 await a.click('#galleryLibrary')
 await a.fill('#libFolderName','Grüppe A')
 await a.click('#newFolder')
 await a.waitForFunction(()=>libProject==='Grüppe A'&&!libraryDialog.inert)
 await a.click('#folderStart')
 assert((await a.textContent('#startTarget')).includes('Grüppe A'))
 await a.click('#galleryAdd')
 assert.equal(await p.inputValue('#project'),'Grüppe A')
 await p.locator('#files label').first().click()
 await p.click('#add')
 await a.waitForSelector('#startRows button')
 await a.waitForFunction(()=>!warming)
 await a.click('#startConfirm')
 await a.waitForFunction(()=>!warming)
 assert((await a.locator('#gallerySelect').boundingBox()).y<(await a.locator('#galleryGrid').boundingBox()).y)
 await a.locator('#galleryGrid button').first().dblclick()
 await a.waitForSelector('#viewXY')
 await a.evaluate(()=>document.querySelector('#rvSlab').open=true)
 await a.click('#levelView')
 await a.waitForSelector('#lvApply:enabled')
 await a.fill('#lvAngles input[type=number] >> nth=0','3.5')
 await a.click('#lvApply')
 await a.selectOption('#lvMode','1')
 await a.locator('#lvPlanes canvas').first().click()
 await a.click('#lvClose')
 await a.click('#qcFields button[value="Keep"]')
 await a.click('#rvDone')
 await a.click('#rvExport')
 await a.waitForFunction(()=>document.querySelector('#qcReceipt').textContent.includes('Review.json'))
 await a.click('#rvSave')
 await a.waitForFunction(()=>!projectBusy)
 await a.click('#rvSave')
 await a.waitForFunction(()=>!projectBusy)
 await a.click('#galleryLibrary')
 await a.waitForFunction(()=>!libraryDialog.inert)
 assert((await a.textContent('#libRows')).includes('Keep'))
 assert((await a.textContent('#libRows')).includes('✓'))
 await a.waitForSelector('.libThumb:visible')
 assert((await a.locator('.libThumb').boundingBox()).y>200)
 await a.click('.libStar')
 await a.waitForFunction(()=>!libraryDialog.inert && libShown[0].favorite)
 await a.selectOption('#smartScope','favorites')
 await a.fill('#smartName','Best')
 await a.click('#smartSave')
 await a.waitForFunction(()=>!libraryDialog.inert && savedFilters.length===1)
 await a.click('#libClear')
 await a.selectOption('#smartList','Best')
 assert.equal(await a.inputValue('#smartScope'),'favorites')
 assert.equal(await a.locator('#libRows tr').count(),1)
 await a.click('#batchReport summary')
 assert((await a.textContent('#batchRows')).includes('1 / 1 done'))
 if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/library65.png'})
 await a.click('#libClose')
 await a.click('#galleryLibrary')
 await a.waitForFunction(()=>!libraryDialog.inert)
 await a.selectOption('#smartScope','recent')
 assert.equal(await a.locator('#libRows tr').count(),1)
 await a.locator('#libGroups .day').first().click()
 await a.fill('#folderDate','2032-02-29')
 p.once('dialog',d=>d.accept())
 await a.click('#renameDate')
 await a.waitForFunction(()=>!libraryDialog.inert)
 assert.equal(await a.evaluate(()=>tomos[0].library.date),'20320229')
 await a.fill('#libFolderName','Grüppe B')
 p.once('dialog',d=>d.accept())
 await a.click('#renameFolder')
 await a.waitForFunction(()=>!libraryDialog.inert)
 console.log(await a.textContent('#libNote'))
 assert.equal(await a.evaluate(()=>libProject),'Grüppe B')
 assert(fs.existsSync(path.join(dir,'Library','Grüppe B')))
 const tsp=path.join(dir,'Project','Grüppe B.tsp')
 assert(fs.existsSync(tsp))
 assert(fs.existsSync(path.join(dir,'Project','.recovery','Grüppe B.previous.tsp')))
 assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'Summary','Review.json'))).rows[0].library.project,'Grüppe B')
 await a.click('#libClose')
 await a.click('#galleryProject');assert(await a.isVisible('#projectMenu'))
 await a.click('#closeProject')
 await a.click('#goNavigate')
 await a.waitForSelector('#gallery',{state:'hidden'})
 const guides=a.locator('article .bar:has(#xyZ) #toggleGuides')
 assert.equal(await a.locator('#navTop #toggleGuides').count(),0)
 assert.equal(await guides.count(),1)
 assert.equal(await guides.textContent(),'T')
 await guides.click()
 assert.equal(await guides.getAttribute('aria-pressed'),'false')
 await a.press('#toggleGuides','t')
 assert.equal(await guides.getAttribute('aria-pressed'),'false')
 await a.press('#toggleGuides','Control+t')
 await a.press('#toggleGuides','Semicolon')
 assert(await a.evaluate(()=>document.body.classList.contains('hideLeft')))
 await a.press('#toggleGuides','Semicolon')
 await a.press('#toggleGuides','Quote')
 assert(await a.evaluate(()=>document.body.classList.contains('hideRight')))
 await a.press('#toggleGuides','Quote')
 assert.equal(await guides.getAttribute('aria-pressed'),'true')
 if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/xy58.png'})
 await a.click('#navView')
 await a.waitForSelector('#viewXY')
 await p.reload()
 await p.click('#importProject');await p.fill('#path',dir);await p.setInputFiles('#welcomeFile',tsp);await p.click('#go')
 await p.waitForFunction(()=>analysisReady)
 const restored=p.frames().find(f=>f.url().endsWith('full=1'))
 await restored.waitForFunction(()=>currentTomo&&projectField.value==='Grüppe B')
 assert.equal(await restored.evaluate(()=>currentTomo.leveling.angles[0]),3.5)
 assert.equal(await restored.evaluate(()=>objects.find(o=>o.name==='Leveled centers').items.length),1)
 assert.equal(await restored.evaluate(()=>currentTomo.library.date),'20320229')
 await restored.waitForSelector('#viewXY:visible');assert.equal(await restored.evaluate(()=>browsing),0)
 assert.equal(await restored.evaluate(()=>currentTomo.library.project),'Grüppe B')
 assert.deepEqual(errors,[])
 console.log('PASS folder, Start, QC, rename, JSON, backup, Navigate and project restore')
 }finally{server.kill();await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
