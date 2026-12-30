const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs')
const path=require('node:path'),{spawn,execFileSync}=require('node:child_process')
;(async()=>{
 const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'tomo queue '))
 const file=Buffer.alloc(1024+128*128*32)
 for(const [i,n] of [[0,128],[1,128],[2,32],[7,128],[8,128],[9,32],[16,1],[17,2],[18,3]])file.writeInt32LE(n,i*4)
 for(const [i,n] of [[10,256],[11,256],[12,64]])file.writeFloatLE(n,i*4)
 for(let y=0;y<128;y++)for(let x=0;x<128;x++)file[1024+16*128*128+y*128+x]=y
 for(const dir of ['a','b','outputs'])fs.mkdirSync(path.join(root,dir))
 fs.writeFileSync(path.join(root,'a','same.mrc'),file)
 const reversed=Buffer.from(file)
 for(let y=0;y<128;y++)for(let x=0;x<128;x++)reversed[1024+16*128*128+y*128+x]=127-y
 fs.writeFileSync(path.join(root,'b','same.mrc'),reversed)
 fs.cpSync(path.join(path.dirname(process.env.TOMO_BASELINE||'outputs/TomoSpace.html'),'modules'),path.join(root,'outputs','modules'),{recursive:true})
 fs.copyFileSync(process.env.TOMO_BASELINE||'outputs/TomoSpace.html',path.join(root,'outputs','TomoSpace.html'))
 const proc=spawn('python',['-u','-c','import TomoSpace as t,sys;t.ROOT=t.Path(sys.argv[1]);s=t.serve(t.input_files(sys.argv[2:]));s.initial_count=0;print(s.host);s.serve_forever()',root,path.join(root,'**','*.mrc'),path.join(root,'a','same.mrc')],{windowsHide:true})
 const b=await chromium.launch({channel:'msedge'})
 try{
 const host=await new Promise((ok,fail)=>{proc.stdout.once('data',x=>ok(x.toString().trim()));proc.once('exit',fail)})
 const p=await b.newPage(),errors=[];p.setDefaultTimeout(30000)
 p.on('pageerror',e=>{errors.push(e.message);console.error(e)})
 await p.goto('http://'+host);await p.click("#resume");await p.waitForSelector("#resume",{state:"detached"})
 await p.evaluate(()=>addTomos([{name:'same.mrc',index:0}]))
 await require('./open-gallery.js')(p)
 await p.waitForFunction(()=>currentTomo&&volume)
 await p.evaluate(async()=>{
   modelMode(true)
   const o=Runtime.identify(demoObject('Reference',0,'#baaacd',5,[[[25,26,11]]]))
   o.records[0].qc='Accepted'
   modRemember();objects.push(o);modChoose(o,0)
   projectField.value='Reference'
   await writeProject()
 })
 assert(fs.existsSync(path.join(root,'Project','Reference.tsp')),await p.textContent('#projectStatus'))
 fs.cpSync('outputs/modules',path.join(root,'outputs','modules'),{recursive:true})
 fs.copyFileSync('outputs/TomoSpace.html',path.join(root,'outputs','TomoSpace.html'))
 async function reopen(){
   await p.reload();await p.click('#resume')
   await p.waitForSelector('#resume',{state:'detached'})
   await p.evaluate(()=>readProject(()=>projectRequest('open','Reference.tsp')))
   assert.deepEqual(await p.evaluate(()=>[modOn,obj.name,obj.items[0][0],obj.records[0].qc,typeof Lab99]),[true,'Reference',[25,26,11],'Accepted','object'])
 }
 await reopen()
 // Both clients load the same generation, then commit conflicting edits.
 const q=await b.newPage()
 q.on('pageerror',e=>errors.push(e.message))
 await q.goto('http://'+host);await q.click('#resume')
 await q.waitForSelector('#resume',{state:'detached'})
 await q.evaluate(()=>readProject(()=>projectRequest('open','Reference.tsp')))
 assert(await q.evaluate(()=>appState.project.disk.token))
 await p.evaluate(async()=>{obj.name='First';touchProject();await writeProject()})
 const conflict=await q.evaluate(async()=>{
   obj.name='Second';touchProject()
   try{await writeProject()}catch(e){return [e.message,appState.project.dirty]}
 })
 assert.match(conflict[0],/Save As/);assert.equal(conflict[1],true)
 await q.evaluate(async()=>{$('#projectAs').value='Second';await writeProject(false,true)})
 assert(fs.existsSync(path.join(root,'Project','Second.tsp')))
 await p.evaluate(()=>{obj.name='Recovered';touchProject()})
 await p.waitForFunction(()=>appState.project.phase==='protected',null,{timeout:23000})
 assert(await p.evaluate(()=>appState.project.dirty))
 await p.close()
 const z=await b.newPage()
 z.on('pageerror',e=>errors.push(e.message))
 await z.goto('http://'+host);await z.click('#resume');await z.waitForSelector('#resume',{state:'detached'})
 let notice=''
 z.once('dialog',async d=>{notice=d.message();await d.accept()})
 await z.evaluate(()=>readProject(()=>projectRequest('open','Reference.tsp')))
 assert.match(notice,/newer automatic recovery/)
 assert.deepEqual(await z.evaluate(()=>[obj.name,appState.project.dirty]),['Recovered',true])
 await z.evaluate(()=>writeProject())
 assert.equal(await z.evaluate(()=>appState.project.dirty),false)
 // Legacy managed sessions can exist before the first import.
 const raw={format:'tomospace-project',version:2,name:'Blank',entries:[],ui:{page:'start'}}
 fs.writeFileSync(path.join(root,'Project','Blank.tsp'),Buffer.concat([
  Buffer.from('TSP2'+'b'.repeat(32)+'\n'),require('node:zlib').gzipSync(JSON.stringify(raw))
 ]))
 await z.evaluate(()=>readProject(()=>projectRequest('open','Blank.tsp')))
 assert.deepEqual(await z.evaluate(()=>[appState.project.name,tomos.length,appState.snapshot().page]),['Blank',0,'start'])
 assert.deepEqual(errors,[])
 console.log('PASS concurrent edits, Save As, timed checkpoint, tab loss, restore and commit')
 }finally{proc.kill();await b.close();fs.rmSync(root,{recursive:true,force:true})}
})()
