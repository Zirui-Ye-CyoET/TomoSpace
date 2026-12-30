const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
function file(name, nx = 64, mask = false, offset = 0) {
  const data = Buffer.alloc(1024 + nx * 48 * 32 * 4);
  for (const [i, n] of [
    [0, mask ? 48 : nx],
    [1, mask ? nx : 48],
    [2, 32],
    [3, 2],
    [7, nx],
    [8, 48],
    [9, 32],
    [16, mask ? 2 : 1],
    [17, mask ? 1 : 2],
    [18, 3],
  ])
    data.writeInt32LE(n, 4 * i);
  for (const [i, n] of [
    [10, nx],
    [11, 48],
    [12, 32],
    [49, offset],
  ])
    data.writeFloatLE(n, 4 * i);
  for (let z = 0; z < 32; z++)
    for (let y = 0; y < 48; y++)
      for (let x = 0; x < nx; x++) {
        const signal =
          (x - 16) ** 2 + (y - 24) ** 2 + (z - 16) ** 2 < 90 ||
          (x - 48) ** 2 + (y - 24) ** 2 + (z - 16) ** 2 < 90;
        data.writeFloatLE(
          mask ? (x < 32 ? 2 : 0) : signal ? -3 : 1,
          1024 + 4 * ((mask ? y + 48 * x : x + nx * y) + nx * 48 * z),
        );
      }
  return { name, buffer: data, mimeType: "application/octet-stream" };
}
(async () => {
  const browser = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1500, height: 900 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") console.log(m.text().slice(0, 300));
    });
    page.setDefaultTimeout(6000);page.setDefaultNavigationTimeout(30000);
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
      obj.items=[10,11,20,30,40,50].map(x=>[[x,15,10]]);
      Runtime.identify(obj).records.forEach((r,i)=>{
        const x=obj.items[i][0][0],d=i===3?-1:1;
        Object.assign(r,{cls:i%2+1,score:x,tail:[x,15,10-d],head:[x,15,10+d]});
      });
      modUpdate();
    });
    await p.selectOption('#staColor','Class');
    await p.click('#staLegend button');
    assert(await p.evaluate(()=>ParticleStyle.hide(obj.records[0])));
    await p.click('#staLegend button');
    await p.click('#cleanPro > summary');
    await p.check('#cpDedup');
    await p.fill('#cpDist','2');
    await p.check('#cpOrient');
    await p.waitForFunction(()=>CleaningPro.current()?.drop.length===1);
    assert.equal(await p.evaluate(()=>CleaningPro.current().flips.length),1);
    await p.click('#cpApply');
    await p.waitForFunction(()=>obj.records.filter(r=>r.excluded).length===1);
    await p.click('#cpUndo');
    await p.waitForFunction(()=>!obj.records.some(r=>r.excluded));
    await p.waitForFunction(()=>CleaningPro.current()?.flips.length===1);
    await p.click('#cleanPro details:has(#cpFlip) > summary');
    await p.click('#cpFlip');
    await p.waitForFunction(()=>obj.records[3].cleanFlipped===true);
    await p.click('#cpUndo');
    assert.equal(await p.evaluate(()=>!!obj.records[3].cleanFlipped),false);
    await p.click('#cpPresets summary');
    const take=async id=>{
      const download=p.waitForEvent('download');
      await p.click(id);
      return require('fs').readFileSync(await (await download).path(),'utf8');
    };
    const recipe=await take('#savePreset');
    assert.equal(JSON.parse(recipe).parameters.Dist,2);
    await p.fill('#cpDist','3');
    await p.setInputFiles('#recipeFile',{name:'preset.json',mimeType:'application/json',buffer:Buffer.from(recipe)});
    await p.waitForFunction(()=>document.querySelector('#cpDist').value==='2'&&!!CleaningPro.current());
    assert.match(await take('#cpCSV'),/nn_dist_A,local_density/);
    await p.click('#cpApply');
    assert.equal(JSON.parse(await take('#cpReport')).active,5);
    await p.click('#cpExcluded');
    await p.click('#cpRestore');
    assert.equal(await p.evaluate(()=>obj.records.some(r=>!!r.excluded)),false);
    await p.evaluate(()=>{
      const t=currentTomo,source=sourceGrid(t);
      const aux={name:'Synthetic mask',kind:'Mask',relative:false};
      source.auxiliary=[aux];source.index=0;
      auxSessions.set(aux,{index:1,name:aux.name});
      window.oldRequest=VolumeAPI.prototype.request;
      VolumeAPI.prototype.request=async (path,body)=>{
        if(path==='/stream/meta')return {json:async()=>({stamp:'test'})};
        if(path!=='/stream/mask-distance')throw Error('Unexpected request');
        return {json:async()=>body.xyz.map(([x])=>({dist_to_mask_A:x-25,inside_mask:x<25}))}
      };
      window.oldLocal=window.localOutput;
      document.querySelector('#cpDedup').checked=false;
      document.querySelector('#cpOrient').checked=false;
      document.querySelector('#cpMargin').value='6';
      document.querySelector('#cpMask').checked=true;
      cleanRefresh();
    });
    await p.waitForFunction(()=>CleaningPro.current()?.boundary.length===2);
    await p.click('#boundaryStart');
    await p.keyboard.press('z');
    assert.equal(await p.evaluate(()=>CleaningPro.current().drop.length),3);
    await p.keyboard.press('Control+z');
    assert.equal(await p.evaluate(()=>CleaningPro.current().drop.length),2);
    await p.keyboard.press('Escape');
    await p.click('#outsideBlock');
    assert.deepEqual(await p.evaluate(()=>obj.records.map(r=>!!r.excluded)),[false,false,false,false,true,true]);
    await p.click('#cpUndo');
    await p.evaluate(()=>{VolumeAPI.prototype.request=window.oldRequest;document.querySelector('#cpMask').checked=false});
    console.log('PASS margin, boundary keyboard review, reversible outside block');
    await p.click('#sendParticles');
    assert(await p.evaluate(()=>obj.records.every(r=>r.source_type==='model')));
    await p.evaluate(()=>modChoose(objects.find(o=>o.handoffSource),-1,false));
    await p.click('#sendParticles');
    await p.click('#handoffChoice button:text("Update Existing")');
    assert.equal(await p.evaluate(()=>objects.filter(o=>o.sentFrom).length),1);
    assert.deepEqual(errors,[]);
    console.log('PASS preview, class visibility and undo');
  }
 finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
