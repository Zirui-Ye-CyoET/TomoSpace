const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const url=process.env.TOMO_PAGE||require('node:url').pathToFileURL(process.cwd()+'/outputs/TomoSpace.html').href;
(async()=>{
  const browser=await chromium.launch();
  try{
    const p=await browser.newPage({viewport:{width:1350,height:850},deviceScaleFactor:2});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.setDefaultTimeout(14000);
    await p.goto(url+'#model');
    await p.click('#resume');
    await p.waitForSelector('#resume',{state:'detached'});
    await p.evaluate(()=>document.documentElement.classList.add('hasTomo'));
    await p.waitForFunction(()=>views[0].hud&&views[0].peekFrame);
    const checks=await p.evaluate(()=>{
      const g=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
      g.canvas.width=g.canvas.height=128;
      g.scale(2,2);
      const alpha=(x,y)=>g.getImageData(x,y,1,1).data[3];
      SliceHUD.cross(g,32,32,64,64,0,1);
      const gap=Array.from({length:24},(_,i)=>alpha(i+52,64)+alpha(64,i+52));
      const edges=[alpha(51,64),alpha(76,64),alpha(64,51),alpha(64,76)];
      const halo=(z,active=false)=>{
        g.clearRect(0,0,64,64);
        const r=Math.sqrt(100-z*z);
        ParticleInk.halo(g,2,32,32,r,z,10,'#4ADE80','#4ADE80',active,false);
        const buf=g.getImageData(0,0,128,128).data;
        let max=0,bound=0,arcs=0;
        for(let i=3;i<buf.length;i+=4){
          max=Math.max(max,buf[i]);
          if(buf[i])bound=Math.max(bound,Math.abs(((i>>2)%128)-64));
          if(buf[i]&&Math.abs(((i>>2)%128)-64)>23)arcs++;
        }
        return {center:alpha(64,64),max,bound,arcs};
      };
      return {gap,edges,normal:halo(0),far:halo(8),selected:halo(0,true),
        ratio:views[0].hud.canvas.width/views[0].c.width,
        legend:[...document.querySelectorAll('#cpLegend span')].map(e=>e.style.getPropertyValue('--ink'))};
    });
    assert.equal(checks.ratio,2);
    assert.ok(checks.gap.every(x=>!x)&&checks.edges.every(x=>x>0));
    assert.ok(checks.normal.center&&checks.selected.center===0&&checks.selected.arcs>0);
    assert.ok(checks.far.bound<checks.normal.bound&&checks.far.max<checks.normal.max&&!checks.far.center);
    assert.deepEqual(checks.legend,['#4ADE80','#F87171','#FBBF24','#C084FC']);
    const held=()=>p.evaluate(()=>document.documentElement.classList.contains('peekHeld'));
    await p.evaluate(()=>{const input=document.createElement('input');input.id='typing';document.body.append(input);input.focus()});
    await p.keyboard.down('h');assert.equal(await held(),false);await p.keyboard.up('h');
    await p.evaluate(()=>document.querySelector('#typing').remove());
    const pane=p.locator('article.primaryPlane canvas');
    assert.ok((await p.title()).includes('v'+require('node:fs').readFileSync('VERSION','utf8').trim()));
    // Place a synthetic tint on the same canvas as segmentation. Peek must
    // suppress even rasterized overlays, leaving the underlying canvas intact.
    await p.evaluate(()=>{
      const v=views[0];v.g.save();v.g.fillStyle='#ff00aa';v.g.fillRect(10,10,40,40);v.g.restore();
    });
    const before=await pane.screenshot();
    await p.keyboard.down('h');
    assert(await held());
    assert(await p.isVisible('#peekStatus'));
    assert.ok(!before.equals(await pane.screenshot()));
    assert.equal(await p.evaluate(()=>{
      const v=views[0];
      const raw=v.c.parentElement.querySelector('.rawPeek');
      return !!raw&&raw.clientWidth===v.c.width&&raw.clientHeight===v.c.height&&
        v.g.getImageData(20,20,1,1).data[0]===255;
    }),true);
    await p.keyboard.up('h');
    assert.equal(await held(),false);
    assert.equal(await p.locator('.rawPeek').count(),0);
    assert.ok(before.equals(await pane.screenshot()));
    await p.keyboard.press('Control+t');
    const guides=await p.evaluate(()=>guidesHidden());
    await p.keyboard.down('h');
    await p.evaluate(()=>window.dispatchEvent(new Event('blur')));
    assert.equal(await held(),false);
    await p.keyboard.up('h');
    assert.equal(await p.evaluate(()=>guidesHidden()),guides);
    await p.keyboard.press('Control+t');
    await p.click('#slicer');
    await p.waitForFunction(()=>oblique.on&&oblique.peekFrame&&!sliceJob);
    await p.keyboard.down('h');
    assert(await p.isVisible('#sliceViewport .rawPeek'));
    await p.keyboard.up('h');
    assert.equal(await p.locator('.rawPeek').count(),0);
    assert.deepEqual(errors,[]);
    console.log('PASS DPR 2 gap, depth, selected center, legend, raw hold, typing, blur, Ctrl+T and Slicer');
  }finally{await browser.close()}
})().catch(e=>{console.error(e.message.slice(0,450),e.stack.split('\n').slice(-2));process.exitCode=1});
