const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
(async()=>{
 const server=http.createServer((req,res)=>{
   const path=req.url.slice(1).split('?')[0];
   if(!/^(TomoSpace\.html|modules\/[\w-]+\.(css|js))$/.test(path)){res.writeHead(404);res.end();return}
   res.setHeader('Content-Type',path.endsWith('js')?'application/javascript':path.endsWith('css')?'text/css':'text/html');
   res.end(fs.readFileSync('outputs/'+path))
 });
 const b=await chromium.launch();
 try{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 const p=await b.newPage(), errors=[];
 p.setDefaultTimeout(10000)
 p.on('pageerror',e=>errors.push(e.stack));
 await p.goto('http://127.0.0.1:'+server.address().port+'/TomoSpace.html#model');
 await p.click('#resume');
 await p.waitForSelector('#resume',{state:'detached'});
 const result=await p.evaluate(async()=>{
   document.documentElement.classList.add('hasTomo');
   const check={};
   const demo=demoObject('Check',0,typeColors[0],12,[[[100,100,50]],[[101,100,50]],[[149,100,50]]]);
   objects.push(demo);modChoose(demo,0,false);
   $('#qcRadius').value=1.5*annSpacing()[0];
   await $('#qcPreview').onclick();
   check.selection=modSelection.size;
   $('#qcReject').click();
   check.rejected=obj.records[1].qc;
   annotationStep(false);
   check.undo=obj.records?.[1]?.qc!=='Rejected';
   obj.items=[0,8,16].map(x=>[[100+x,100,50]]);
   Runtime.identify(obj).records.forEach((r,i)=>Object.assign(r,{tubeId:1,trackLength:i*80}));
   $('#filCleanSpacing').value=12*annSpacing()[0];
   $('#filCleanAnalyze').click();
   check.unoriented=obj.records.every(r=>r.cleanStatus==='unknown');
   $('#filCleanSpacing').value=5*annSpacing()[0];
   $('#filCleanReject').click();
   check.recomputed=obj.records.every(r=>r.qc==='Rejected');
   const contour=demoObject('Loft',2,typeColors[2],2,[40,41].map(z=>[[100,100,z],[104,100,z],[104,104,z],[100,104,z]]));
   objects.push(contour);modChoose(contour,0,false);
   await $('#measureLoft').onclick();
   check.area=$('#loftStatus').textContent.includes('nm²');
   const f=demoObject('Trace',1,typeColors[1],2,[[[100,100,50],[108,100,50],[108,110,50]]]);
   objects.push(f);modChoose(f,0,false);
   await $('#traceScan').onclick();
   check.trace=$('#traceStatus').textContent.startsWith('1 / 1');
   const buf=new ArrayBuffer(1024+32),v=new DataView(buf);
   [2,2,2,2,0,0,0,2,2,2].forEach((x,i)=>v.setInt32(i*4,x,true));
   [2,2,2].forEach((x,i)=>v.setFloat32(40+i*4,x,true));
   v.setFloat32(1024+4*7,.75,true);
   const file=new File([buf],'test.mrc'),source={shape:[2,2,2],spacing:[1,1,1],origin:[0,0,0]};
   check.map=Array.from(await mapValues(file,[[1,1,1],[0,0,0]],source,new AbortController().signal));
   try{await mapValues(file,[[0,0,0]],{...source,origin:[1,0,0]},new AbortController().signal)}catch{check.guard=true}
   return check;
 });
 const prior=await p.evaluate(()=>{
   const tube=demoObject('Pose',0,typeColors[0],12,[40,48,56].map(z=>[[100,100,z]]));
   objects.push(tube);modChoose(tube,0,false);
   Runtime.identify(obj).records.forEach((r,i)=>{
     const z=40+i*8,d=i===1?-1:1;
     Object.assign(r,{tubeId:1,trackLength:i*80,tail:[100,100,z-d],head:[100,100,z+d],rel:{a:null,b:[37,i===1?180:0,0]}});
   });
   $('#filCleanSpacing').value=50*annSpacing()[0];
   $('#filCleanAnalyze').click();
   const before=structuredClone(obj.records);
   $('#filCleanFixFlip').click();
   return {before,after:obj.records};
 });
 assert.deepEqual(prior.after[1].beforeFlip,prior.before[1].rel);
 assert.deepEqual(prior.after[0].rel,prior.before[0].rel);
 assert.deepEqual(prior.after[2].rel,prior.before[2].rel);
 await p.keyboard.press('Control+z');
 assert.deepEqual(await p.evaluate(()=>obj.records),prior.before);
 console.log(result,errors)
 assert.deepEqual(errors,[]);
 assert.deepEqual(result,{selection:1,rejected:'Rejected',undo:true,unoriented:true,recomputed:true,area:true,trace:true,map:[.75,0],guard:true})
 }finally{server.close();await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
