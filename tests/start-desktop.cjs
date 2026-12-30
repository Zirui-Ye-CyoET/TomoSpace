const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process');
(async()=>{
 const home=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'start desktop '));
 const script=`import runpy, sys, TomoSpace as app
original=app.serve
def serve(*args,**kwargs):
    app.pick_local=lambda kind: [str(app.Path('Demo/Phantom-1.mrc').resolve())]
    return original(*args,**kwargs)
app.serve=serve
sys.argv=['tomospace','--no-browser','--workspace',str(app.Path.home()/'TomoSpace')]
runpy.run_path('tomospace',run_name='__main__')`;
 const server=spawn('python3',['-c',script],{env:{...process.env,HOME:home},stdio:['ignore','pipe','inherit']});
 const b=await chromium.launch({args:['--enable-unsafe-swiftshader']});
 try{
 const p=await b.newPage({locale:"zh-CN",viewport:{width:1280,height:760}}),errors=[];
 p.setDefaultTimeout(35000);
 p.on('pageerror',e=>errors.push(e.message));
 let url;for await(const line of require('node:readline').createInterface({input:server.stdout}))if(line.startsWith('http')){url=line;break}
 await p.goto(url);
 await p.click('#newProject');await p.fill('#name','My Project');await p.click('#go');
 await p.waitForSelector('#workspaceWelcome',{state:'detached'});
 const a=p.frames().find(f=>f.url().endsWith('full=1'));
 assert(await a.isVisible('#startEmpty'));
 if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/final56.png'});
 await a.click('#addFirst');
 await a.waitForSelector('#startRows button');
 assert(await a.isVisible('#startPage'));assert(!await a.isVisible('#startEmpty'));
 await a.waitForFunction(()=>!warming);
 assert.equal(await a.evaluate(()=>currentTomo),null);
 await a.click('#startConfirm');await require('./open-gallery.js')(a);
 assert.equal(await a.evaluate(()=>currentTomo.name),'Phantom-1.mrc');
 const originalId=await a.evaluate(()=>{modelMode(true);obj.paired=true;adding=true;placeParticle([10,10,6]);placeParticle([14,14,9]);const id=obj.records[0].uid;modelMode(false);return id})
 await a.click('[data-route="start"]')
 await a.waitForFunction(()=>!warming)
 await a.click('#startRows button')
 await a.fill('#setupInput','4');await a.check('#resampleGrid');await a.fill('#setupTarget','8');await a.click('#setBin')
 await a.click('#startConfirm')
 await a.waitForFunction(()=>!warming&&!applyingStart&&tomos[0].factor===8)
 assert.deepEqual(await a.evaluate(()=>[objects[0].records[0].uid,objects[0].items[0][0]]),[originalId,[5.75,5.75,3.5]])
 await a.click('[data-route=start]')
 await a.click('[data-route=project]')
 await a.click('#saveProject')
 await a.waitForFunction(()=>!projectBusy)
 assert.match(await a.textContent('#projectStatus'),/^Saved/)
 const dir=await a.evaluate(()=>local.path)
 await p.reload();await p.click('#importProject');await p.fill('#path',dir)
 assert(await p.isVisible('#chooseTsp'));assert.equal(await p.locator('#welcomeFile').evaluate(f=>f.files.length),0)
 let release
 const gate=new Promise(resolve=>release=resolve)
 await p.route('**/project/resolve',async route=>{await gate;await route.continue()})
 await p.setInputFiles('#welcomeFile',path.join(dir,'Project','Main.tsp'))
 assert(await p.isEnabled('#go'))
 assert.equal(await p.textContent('#fileName'),'Main.tsp')
 await p.click('#go')
 await p.waitForFunction(()=>analysisReady)
 const restored=p.frames().find(f=>f.url().endsWith('full=1'))
 await restored.waitForSelector('#startRows[aria-busy=true] button')
 assert.match(await restored.textContent('#startRows'),/8×/)
 assert(await restored.isVisible('#startPage'))
 for(const id of ['#libDay','#sumDate','#folderDate'])assert.equal(await restored.getAttribute(id,'placeholder'),'YYYY-MM-DD')
 assert.equal(await p.getAttribute('#day','placeholder'),'YYYY-MM-DD')
 release()
 await restored.waitForFunction(()=>!warming&&tomos[0]?.cover)
 assert(await restored.isVisible('#startRows button'))
 assert.equal(await restored.inputValue("#setupTarget"),"");assert(!await restored.isChecked("#resampleGrid"))
 assert.equal(await restored.inputValue('#setupInput'),'8')
 assert.match(await restored.textContent('#binPreview'),/Applied 4× → 8×/)
 await restored.click('#priorBin');await restored.click('#startConfirm')
 await restored.waitForFunction(()=>!warming&&!applyingStart&&tomos[0].factor===4)
 assert.equal(await restored.evaluate(()=>tomos[0].name),'Phantom-1.mrc')
 assert.deepEqual(errors,[]);console.log('PASS desktop start with simulated native file selection');
 }finally{server.kill();await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
