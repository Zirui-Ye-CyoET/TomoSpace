const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const url=process.env.TOMO_PAGE||require('node:url').pathToFileURL(process.cwd()+'/outputs/TomoSpace.html').href;
function phantom(name){
  const buffer=Buffer.alloc(1024+64*48*32);
  for(const [i,n] of [[0,64],[1,48],[2,32],[7,64],[8,48],[9,32],[16,1],[17,2],[18,3]])buffer.writeInt32LE(n,i*4);
  for(const [i,n] of [[10,64],[11,48],[12,64]])buffer.writeFloatLE(n,i*4);
  for(let i=1024;i<buffer.length;i++)buffer[i]=i%64;
  return {buffer,name,mimeType:'application/octet-stream'};
}
(async()=>{
  const browser=await chromium.launch(),errors=[];
  try{
    const p=await browser.newPage({viewport:{width:1500,height:900},deviceScaleFactor:2});
    p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
    await p.goto(url);await p.click('#resume');
    await p.setInputFiles('#file',[phantom('a.mrc'),phantom('b.mrc')]);
    await p.waitForFunction(()=>tomos.length===2&&tomos.every(t=>t.cover));
    await require('./open-gallery.js')(p);
    await p.waitForFunction(()=>!!volume);
    await p.click('#modToggle');
    p.setDefaultTimeout(18000)
    await p.evaluate(()=>{
      const pts=demoObject('Test',0,'#ffee11',3,[[[18,12,16]],[[52,12,16]]])
      const curve=demoObject('Trace',1,'#ee2288',2,[[[13,26,16],[32,35,16],[51,24,16]]])
      objects=[pts,curve].map(o=>Runtime.identify(o))
      modChoose(pts,0,false)
      const box=viewBox(),v=new Uint8Array(D[0]*D[1])
      v[11+10*D[0]]=v[12+10*D[0]]=v[19+18*D[0]]=1
      newDerivedLayer('Label',[planeStroke(v,[0,1,2],12,box,'fixture')],{})
      Lab99.open('p')
    })
    const click=k=>p.click('#lab99 [data-do="'+k+'"]'),tab=k=>p.click('#lab99 [data-tab="'+k+'"]')
    const status=()=>p.textContent('#lab99 footer')
    try{
      assert.equal(await p.locator('#lab99 canvas').count(),6)
      await click('all');await click('Accepted')
      assert.ok(await p.evaluate(()=>objects[0].records.every(r=>r.qc==='Accepted')))
      await p.click('#lab99 .body99 > details > summary')
      await p.fill('#lab99 [data-field=name]','Review')
      await click('save');await click('none');await click('load');await click('exclude')
      assert.equal(await p.evaluate(()=>Workspace99.audit(objects).excluded),2)
      await click('restore')
      await tab('s');await click('scan')
      await p.waitForSelector('#lab99 [data-do=surface]')
      assert.equal(await p.locator('#lab99 tr').count(),3)
      await click('surface');await click('smooth');await click('flip')
      assert.equal(await p.evaluate(()=>currentTomo.lab99[0].meshes.length),3)
      await tab('s');await click('isolate')
      await p.waitForFunction(()=>activeLayer.name.endsWith('isolate'))
      await click('scan');await p.waitForSelector('#lab99 [data-do=centers]');p.once("dialog",d=>d.accept());await click('centers')
      assert.equal(await p.evaluate(()=>obj.records[0].source_type),'segment')
      await click('close')
      await p.evaluate(()=>{modChoose(objects[1],0,false);Lab99.open('f')})
      await click('straight')
      await p.waitForFunction(()=>document.querySelector('#lab99 footer').textContent.startsWith('Distance'))
      await click('forward')
      assert.equal(await p.locator('#lab99 canvas').count(),2)
      await tab('v');await click('close')
      await p.evaluate(()=>{
        const a={kind:'Mask',name:'test labels',relative:false}
        sourceGrid(currentTomo).auxiliary=[a]
        auxSessions.set(a,{file:tomos[0].file})
        return Lab99.quick(a,'surface')
      })
      assert.match(await status(),/Multiple positive values/)
      await p.selectOption('#lab99 [data-field=aux]','0')
      await p.selectOption('#lab99 [data-field=predicate]','Label ID')
      await click('importLabel')
      await p.waitForFunction(()=>activeLayer.name==='test labels Label ID 1')
      assert.deepEqual(await p.evaluate(()=>[...selectionGrid([0,0,0],[3,1,1],[3,1,1])]),[0,1,0])
      await click('close')
      assert.deepEqual(errors,[])
      console.log('Passed gallery, selections, review, label instances, mesh versions, center transfer and filament sections')
    }catch(e){console.error(await status());throw e}
  }finally{await browser.close()}
})()
