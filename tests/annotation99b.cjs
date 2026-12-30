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
    const task=t=>p.locator('#awTask').getByRole('button',{name:t,exact:true}).click({timeout:15000})
    const snap=async n=>{if(process.env.AW_CAPTURE)await p.screenshot({path:process.env.AW_CAPTURE+n+'.png',scale:'css'})}
    const point=async(x,y)=>{
      const a=await p.evaluate(([x,y])=>{
        const v=views[0],r=v.c.getBoundingClientRect()
        return [r.x+v.transform.x(x),r.y+v.transform.y(y)]
      },[x,y])
      await p.mouse.click(...a)
      await p.waitForTimeout(200)
    }
    try{
      await p.click('#staJump');await snap('start')
      await task('Directed');await point(26,19)
      await p.waitForFunction(()=>!!annDraft,null,{timeout:4000})
      await point(34,23)
      assert.deepEqual(await p.evaluate(()=>[obj.items.length,!!obj.records[0].head]),[1,true])
      await task('Finish Picking');await task('Particle Gallery')
      assert.equal(await p.locator('#lab99 .cards99 button').count(),1)
      await p.click('#lab99 [data-do=close]')
      await task('Export');await snap('export')
      await p.locator('#awTask select').first().selectOption('csv')
      const download=p.waitForEvent('download',{timeout:7000})
      await p.locator('#awTask button.awHot').last().click()
      assert((await download).suggestedFilename().endsWith('.csv'))
      await task('Tasks');await task('Trace filaments');await p.waitForTimeout(180);await point(12,10);await point(41,26)
      await task('Finish tracing');await snap('curve')
      assert.match(await p.textContent('#awTask'),/Preview · [1-9]/)
      await task('Generate Particles')
      await p.waitForFunction(()=>obj.sentFrom&&obj.records[0].tubeId===1)
      await p.click('#awSegment')
      await p.evaluate(()=>{
        const mask=new Uint8Array(D[0]*D[1])
        for(let y=5;y<42;y++)mask.fill(1,y*D[0]+5,y*D[0]+58)
        newDerivedLayer('Plane',[planeStroke(mask,[0,1,2],15,viewBox(),'demo')],{})
        AnnotationUI.schedule()
      })
      await p.locator('#awTree .awName').filter({hasText:'Plane'}).click()
      await task('Create Surface')
      await p.click('#lab99 [data-do=pickOn]',{timeout:6500})
      await task('Start Picking');await point(30,23)
      assert(await p.evaluate(()=>!!obj.records[0]?.axisSource))
      await task('Finish Picking')
      await task('Clean')
      assert(await p.isVisible('#cpDedup'))
      await snap('clean')
      assert.deepEqual(errors,[])
      console.log('PASS directed picking, focused gallery, CSV, trace preview, handoff, component surface, oriented picking, cleaning')
    }catch(e){
      await snap('error')
      console.error(await p.locator('#awTask').allTextContents(),await p.textContent('#modelStatus'))
      throw e
    }
  }finally{await browser.close()}
})()
