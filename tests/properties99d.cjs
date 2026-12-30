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
    await p.click('#modToggle')
    const result=await p.evaluate(()=>{
      const check=(condition,msg)=>{if(!condition)throw Error(msg)}
      const change=(id,value)=>{
        const e=$('#'+id)
        e.value=value
        for(const type of ['input','change'])e.dispatchEvent(new Event(type,{bubbles:true}))
      }
      const hidden=id=>$('#'+id).closest('label').hidden
      const picks=obj
      check(!$('#modRadiusRow').hidden&&$('#curveWidth').hidden,'Particle controls')
      change('pickDiameter','3')
      check(obj.size===15&&$('#modSize').value==='15','Diameter to voxels')
      change('modSizeBar','23')
      check(+$('#pickDiameter').value===4.6,'Slider to diameter')
      $('#pickRadius').click()
      check($('#radiusNote').textContent.includes('off'),'Disabled radius hint')
      $('#pickRadius').click()
      const line=Runtime.identify(demoObject('Line',1,'#abc123',2,[[[1,1,1],[10,10,1]]]))
      objects.push(line);modChoose(line,0,false)
      check(!$('#curveWidth').hidden&&$('#modRadiusRow').hidden&&$('#objectTypeRow').hidden,'Line controls')
      change('modWidthBar','4.5')
      check(line.width===4.5&&picks.size===23,'Per-object editing')
      line.locked=true;modUpdate()
      check($('#modWidthBar').disabled&&$('#modColor').disabled,'Locks')
      const membrane=Runtime.identify(demoObject('Membrane',2,'#bbaaff',3,[]))
      objects.push(membrane);modChoose(membrane,-1,false)
      check(!$('#annSurface').hidden&&$('#annFiber').hidden&&$('#sendParticles').hidden,'Membrane tools')
      modChoose(picks,-1,false)
      change('annRef','f'+objects.indexOf(line))
      check($('#annRelation').value==='Near curve'&&!hidden('annRange'),'Reference matching')
      change('cpSearch','radius')
      check(hidden('cpK')&&!hidden('cpRadius'),'Search')
      change('cpMode','axial')
      check(hidden('cpFlipDeg')&&$('#cpFlip').hidden,'Axial mode')
      change('cpKind','range')
      check(!hidden('cpLow')&&!hidden('cpSide'),'Custom range')
      change('cpKind','inside')
      check(hidden('cpLow')&&hidden('cpHigh')&&hidden('cpSide'),'Inside mask')
      check(hidden('qcFloor')&&hidden('qcOutside'),'No linked maps')
      change('segShape','Brush');change('segExtent','Ball');change('segShape','Polygon')
      check($('#segExtent').value==='Plane'&&hidden('segRadius')&&hidden('segLayers'),'Polygon tools')
      change('segExtent','Slab')
      check(!hidden('segLayers'),'Slab depth')
      change('annOp','Density range')
      check(!$('#annLow').closest('.selRow').hidden&&$('#annOther').hidden,'Density')
      change('annOp','Union')
      check($('#annLow').closest('.selRow').hidden&&!$('#annOther').hidden,'Union')
      change('annOp','Remove islands')
      check(!hidden('islandSize')&&$('#annOther').hidden,'Islands')
      change('previewAlpha','42')
      check($('#maskCanvas').style.opacity==='0.42','Thumbnail')
      const inputs=[...document.querySelectorAll(':is(#modInspector,#particleSection,#segmentPanel) :is(input,select,button)[id]')]
      check(inputs.every(e=>document.querySelectorAll('#'+e.id).length===1),'Duplicate controls')
      return inputs.length
    })
    assert.deepEqual(errors,[])
    console.log('PASS conditional controls, units, locked objects, mask and cleaning options. Unique controls:',result)
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
