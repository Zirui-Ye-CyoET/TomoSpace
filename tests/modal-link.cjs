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
    const checks=await p.evaluate(()=>{
      R=[[10,6,4],[54,42,28]];crop=true;P=[32,24,16];
      const dots=demoObject('Test',0,'#ffee11',3,[[[18,12,16]],[[52,12,16]]]);
      const line=demoObject('Trace',1,'#ee2288',2,[[[13,26,16],[32,35,16],[51,24,16]]]);
      line.smooth=true;
      const membrane=demoObject('Surface',2,'#22ff33',2,[[[12,20,16],[50,20,16],[50,38,16]]]);
      objects=[dots,line,membrane].map(o=>Runtime.identify(o));
      modChoose(dots,0,false);
      const v=views[0];
      const hit=q=>modHit(v,...modProject(v,q).slice(0,2));
      const mid=Runtime.tracePath(line.items[0],metric(),true)[8];
      window.curveMid=mid;
      const [x,y]=modProject(v,dots.items[0][0]);
      $('#pickRadius').checked=false;
      const small=!modHit(v,x+9,y);
      $('#pickRadius').checked=true;$('#pickIDs').checked=true;
      const g=v.hud,fill=g.fillText,labels=[];
      g.fillText=function(t,x,y,max){labels.push([x,x+Math.min(this.measureText(t).width,max)]);fill.call(this,t,x,y,max)};
      render(1);g.fillText=fill;
      const original=v.c.width,ratios=[];
      for(const d of [1.25,1.5,2]){
        v.c.width=Math.round(original*d);v.c.height=Math.round(v.c.clientHeight*d);
        ratios.push(hit(dots.items[0][0])?.o===dots&&hit(mid)?.o===line&&hit([30,20,16])?.o===membrane&&!modHit(v,-1,-1));
      }
      render();
      return [small,labels.length===2&&labels.every(([l,r])=>l>=0&&r<=v.c.clientWidth),...ratios];
    });
    assert.deepEqual(checks,[true,true,true,true,true]);
    for(const index of [1,0]){
      const [x,y]=await p.evaluate(i=>{
        const v=views[0],r=v.c.getBoundingClientRect();
        const [x,y]=modProject(v,i?curveMid:objects[0].items[0][0]);
        return [r.left+x,r.top+y];
      },index);
      await p.mouse.move(x,y);
      await p.waitForFunction(i=>views[0].hoverPick===objects[i].items[0],index);
      await p.mouse.click(x,y);
      assert(await p.evaluate(i=>obj===objects[i]&&instance===0,index));
    }
    await p.evaluate(()=>{
      modSelection=new Set(obj.items);
      window.savedSelection=modSelection;window.savedPose=[angle,elevation,instance];
      $('#modelParticles').click();
    });
    const canvas=p.locator('#particles81 canvas').last();
    const rect=await canvas.boundingBox();
    const before=await p.locator('#particles81 canvas').last().evaluate(c=>c.toDataURL());
    await p.mouse.move(rect.x+80,rect.y+95);await p.mouse.down();await p.mouse.move(rect.x+159,rect.y+142,{steps:3});await p.mouse.up();
    await p.waitForFunction(v=>document.querySelectorAll('#particles81 canvas')[1].toDataURL()!==v,before);
    await p.mouse.move(rect.x+100,rect.y+100);await p.mouse.down({button:'right'});
    await p.mouse.move(rect.x+160,rect.y+145,{steps:3});await p.mouse.up({button:'right'});
    await p.selectOption('#particlePlane',{label:'XY'});
    await p.waitForFunction(()=>document.querySelector('#particles81 .line b').textContent.startsWith('Z '));
    await p.keyboard.press('Escape');
    await p.waitForFunction(()=>!document.querySelector('#particles81').open);
    await p.evaluate(()=>new Promise(requestAnimationFrame));
    assert(await p.evaluate(()=>savedSelection===modSelection&&modSelection.size===2&&
      savedPose.every((v,i)=>v===[angle,elevation,instance][i])));
    const guards=await p.evaluate(()=>{
      const dots=obj,r=obj.records[0],pt=obj.items[0][0].slice();
      Object.assign(r,{tail:[17,12,16],head:[19,12,16]});
      $('#annAxis').checked=true;$('#relPanel').open=true;
      const g=views[0].hud;let calls=0;
      const fn=ParticleInk.chevron;ParticleInk.chevron=()=>calls++;
      drawAnnotation(views[0],g);const shown=calls>0;
      obj.shown=false;calls=0;drawAnnotation(views[0],g);obj.shown=true;
      ParticleInk.chevron=fn;
      r.excluded=['test'];$('#annDistance').value=2;
      placeParticle(pt);
      const replaced=dots.items.length===3&&!annWarning;
      const line=objects[1];line.smooth=false;line.items[0]=[[12,20,8],[22,20,18]];
      modChoose(line,0,false);$('#annStep').value=1;
      const sample=_sampleFilamentsToParticles([0],true).records[0];
      const delta=sample.head.map((v,k)=>v-sample.tail[k]);
      const calibrated=Math.abs(delta[0]-delta[2])<1e-8&&delta[0]>0;
      dots.handoffSource=true;dots.shown=true;dots.records[1].cls=8;
      $('#staColor').value='Class';$('#staColor').dispatchEvent(new Event('change'));
      const legend=[...$('#staLegend').children].find(b=>b.textContent==='Class 8');
      legend?.click();
      const hidden=!!ParticleStyle.hide(dots.records[1]);
      const locked=Runtime.identify(demoObject('Locked',0,'#fff',2,[[[30,20,16]]]));
      locked.locked=true;objects.push(locked);modChoose(locked,0,false);
      $('#staJump').click();const target=obj!==locked&&!obj.locked;
      obj.sentFrom='source';obj.items.push([[30,20,16]]);const n=objects.length;
      $('#sendParticles').click();
      return [shown,calls===0,replaced,calibrated,hidden,target,n===objects.length];
    });
    assert.deepEqual(guards,Array(7).fill(true));
    await p.evaluate(()=>{
      angle=0;elevation=0;
      const back=demoObject('Back',0,'#e07777',2,[[[31.5,35,15.5]]]);
      const front=demoObject('Front',0,'#33cc55',2,[[[31.5,10,15.5]]]);
      front.locked=true;
      objects=[back,front].map(o=>Runtime.identify(o));modChoose(back,0,false);
      $('#modelParticles').click();
    });
    await p.waitForFunction(()=>document.querySelector('#particles81 output').textContent.includes('2 visible'));
    const center=await canvas.boundingBox();
    const cx=center.x+center.width/2,cy=center.y+center.height/2;
    await p.mouse.click(cx,cy);
    assert.equal(await p.evaluate(()=>P[1]),10);
    await p.selectOption('#particleGesture',{label:'Box select'});await p.locator('#particleGesture').blur();
    await p.mouse.move(cx-24,cy-24);await p.mouse.down();await p.mouse.move(cx+24,cy+24);await p.mouse.up();
    await p.keyboard.press('Delete');
    await p.waitForFunction(()=>document.querySelector('#particles81 output').textContent.includes('Skipped 1 locked'));
    await p.keyboard.press('Escape');
    await p.waitForFunction(()=>instance===0&&obj===objects[1]);
    assert(await p.evaluate(()=>!objects[0].items.length&&objects[1].items.length===1&&modSelection.has(objects[1].items[0])));
    assert.deepEqual(errors,[]);
    console.log('PASS crop/DPR, curve and particle hits, selection, camera, hidden poses, replacement, anisotropy and handoff');
  }finally{await browser.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
