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
    await page.waitForFunction(()=>tomos[0]?.cover&&!warming&&!importPending);
    page.setDefaultTimeout(16000)
    await page.evaluate(()=>showXY(0))
    await page.evaluate(()=>{
      tomos[0].tags=['ribosome']
      const input=document.querySelector('#rvTags')
      input.focus();input.value='rib';input.dispatchEvent(new Event('input'))
      document.querySelector('#rvTagSuggest button').dispatchEvent(new MouseEvent('mousedown'))
      input.blur()
    })
    assert.deepEqual(await page.evaluate(()=>tomos[0].tags),['ribosome'])
    await page.evaluate(()=>{showGallery();tomos[0].selected=true;syncGallerySelection()})
    await page.click('#galleryDelete')
    await page.waitForFunction(()=>tomos.length===0&&tsActivePage()==='start')
    for(const key of ['Control+z','Control+y','Control+z']){
      await page.keyboard.press(key)
      await page.waitForFunction(n=>tomos.length===n&&!warming,key.endsWith('z')?1:0)
    }
    console.log('PASS tag completion and last Gallery removal with Start undo / redo')
    await page.evaluate(async()=>{
      const a=tomos[0],batch={multiple:true}
      auxDialog.showModal()
      const h={shape:[64,48,32],order:[1,2,3],origin:[0,0,0],spacing:[1,1,1]}
      window.choices=(async()=>{
        const pick=(spacing,hdr=h)=>maskChoice({name:'mask'},a,hdr,{...h,spacing},batch)
        return [await pick([4,4,4]),await pick([6,6,6]),await pick([5,5,5],{...h,shape:[1,1,1]})]
      })()
    })
    await page.click('#maskApplyAll')
    const choices=await page.evaluate(()=>window.choices)
    assert.deepEqual(choices.map(x=>x?.spacing??null),[[4,4,4],[6,6,6],null])
    await page.evaluate(()=>{
      auxDialog.close()
      const t=tomos[0]
      t.auxiliary=[{name:'sample.mrc',kind:'Mask'}]
      t.leveling={files:[{path:'volume_leveled.mrc'}]}
      manageLinks()
    })
    page.on('dialog',d=>d.accept())
    const links=page.locator('#manageLinks .linkRows button')
    await links.first().click()
    await links.first().click()
    assert.deepEqual(await page.evaluate(()=>[tomos[0].auxiliary.length,versionPaths(tomos[0]).length]),[0,0])
    await page.click('#manageLinks button:text("Undo unlink")')
    assert.equal(await page.evaluate(()=>versionPaths(tomos[0]).length),1)
    assert.deepEqual(errors,[])
    console.log('PASS per-source Apply all, incompatible shape rejected, mask and leveled unlink and undo')
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
