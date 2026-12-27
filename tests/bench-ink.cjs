const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
// Generated density only. Independent from saved projects and local research data.
function file(name) {
  const data=Buffer.alloc(1024+512*384*8*4);
  for(const [i,n] of [[0,512],[1,384],[2,8],[3,2],[7,512],[8,384],[9,8],[16,1],[17,2],[18,3]])
    data.writeInt32LE(n,4*i);
  for(const [i,n] of [[10,512],[11,384],[12,8]])data.writeFloatLE(n,4*i);
  for(let i=1024;i<data.length;i+=4)data.writeFloatLE(((i*17)>>>2)%139,i);
  return {name,buffer:data,mimeType:'application/octet-stream'};
}
(async () => {
  const browser = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1500, height: 900 },deviceScaleFactor:Number(process.env.DPR||1),
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") console.log(m.text().slice(0, 300));
    });
    page.setDefaultTimeout(20000);
    await page.goto(
      process.env.TOMO_PAGE ||
        require("url").pathToFileURL(process.cwd() + "/outputs/TomoSpace.html")
          .href,
    );
    await page.click("#resume");
    await page.waitForSelector("#resume", { state: "detached" });
    await page.setInputFiles("#file", file("spheres.mrc"));
    await page.waitForSelector("#galleryGrid:visible");
    await page.setInputFiles("#file", file("other.mrc"));
    await page.waitForFunction(
      () => tomos.length === 2 && tomos.every((t) => t.cover),
    );
    await require("./open-gallery.js")(page);
    await page.waitForFunction(() => !!volume);
    const p = page;
    p.on("pageerror", (e) => console.error(e.stack));
    await p.click("#modToggle");

    await p.evaluate(()=>{
      P=[256,192,4];obj.size=4;obj.expanded=false;
      obj.items=Array.from({length:3367},(_,i)=>[[4+i%67*7.6,4+Math.floor(i/67)*7.4,4]]);
      Runtime.identify(obj).records.forEach((r,i)=>{
        const [x,y]=obj.items[i][0];
        Object.assign(r,{cls:i%5+1,score:i/3367,tail:[x-Math.cos(i),y-Math.sin(i),4],head:[x+Math.cos(i),y+Math.sin(i),4]});
      });
      modUpdate();
      $('#staColor').value='Class';$('#staColor').dispatchEvent(new Event('change'));
      $('#cpRadius').value=$('#cpDensityR').value='18';$('#cpMeta').checked=true;$('#cleanPro').open=true;
    });

    await p.waitForFunction(()=>CleaningPro.current()?.rows.length===3367);
    const result=await p.evaluate(async()=>{
      const times=[],frames=[],ink=[];
      const v=views[0],draw=modelOverlay;
      let last;
      modelOverlay=view=>{
        const t=performance.now();
        draw(view);
        if(view===v)ink.push(performance.now()-t);
      };
      try{
        for(let i=0;i<80;i++){
          await new Promise(requestAnimationFrame);
          const start=performance.now();
          P[2]=4+i%3;
          v.zoom=v.fit*(.84+.1*Math.sin(i*.1));v.pan[0]=Math.sin(i*.25)*8;
          render(1);
          if(i>=20){times.push(performance.now()-start);frames.push(start-last)}
          last=start;
        }
      }finally{modelOverlay=draw}
      const stats=list=>{
        list.sort((a,b)=>a-b);
        return {medianMs:list[30],p95Ms:list[56]};
      };
      return {overlay:stats(ink.slice(-60)),render:stats(times),
        fps:60000/frames.reduce((a,b)=>a+b),pane:[v.c.width,v.c.height],dpr:devicePixelRatio,
        preview:CleaningPro.current()?.rows.length,classes:$('#staLegend').children.length,
        tint:cleanTint(obj.records[0])};
    });
    console.log(JSON.stringify(result));
    assert.equal(result.preview,3367);
    assert.equal(result.classes,5);
    assert.equal(result.tint,'#4ADE80');
    if(process.env.TS_REQUIRE_60)assert.ok(result.fps>=59,'Below 60 Hz target');
    assert.deepEqual(errors,[]);
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
