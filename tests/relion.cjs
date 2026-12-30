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
    page.setDefaultTimeout(30000);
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
    await p.click("#pickModes button:nth-child(3)");
    async function place(x, y, z, button = "left") {
      const [u, v] = await p.evaluate(
        ([x, y, z]) => {
          setSlice(2, z);
          const view = views[0],
            r = view.c.getBoundingClientRect(),
            q = modProject(view, [x, y, z]);
          return [r.x + q[0], r.y + q[1]];
        },
        [x, y, z],
      );
      await p.mouse.click(u, v, { button });
    }
    await place(18, 24, 10);
    await place(18, 24, 18);
    assert(await p.evaluate(() => annDraft?.head && !obj.items.length));
    await place(26, 24, 14);
    assert(await p.evaluate(() => obj.records[0].side && !annDraft));
    await p.click("#relPanel > summary");
    await p.waitForSelector("#relViews canvas");
    await p.evaluate(()=>{document.querySelector('#relText').hidden=true});
    await p.click("#relPreview");
    await p.waitForFunction(()=>!document.querySelector('#relText').hidden);
    console.log(await p.textContent("#relStatus"));
    assert.match(await p.textContent("#relText"), /TomoSubtomogramPsi/);
    await p.selectOption("#relRoll", "manual");
    await p.fill("#relAngle", "45");
    await p.click("#relApply");
    assert.match(await p.textContent("#relStatus"), /Adjusted 1/);
    const data =
      "data_particles\nloop_\n_rlnTomoName\n_rlnCenteredCoordinateXAngst\n_rlnCenteredCoordinateYAngst\n_rlnCenteredCoordinateZAngst\n_rlnTomoSubtomogramRot\n_rlnTomoSubtomogramTilt\n_rlnTomoSubtomogramPsi\nspheres 1 2 3 15 45 75\nother 3 2 1 30 45 90\n";
    await p.setInputFiles("#relInput", {
      name: "particles.star",
      mimeType: "text/plain",
      buffer: Buffer.from(data),
    });
    await p.waitForSelector("#relImport:enabled");
    await p.click("#relImport");
    await p.waitForFunction(()=>document.querySelector("#relStatus").textContent.includes("Appended"));
    console.log(await p.textContent("#relStatus"));
    assert.match(await p.textContent("#relStatus"), /Appended 2/);
    await p.evaluate(()=>{document.querySelector('#relText').hidden=true});
    await p.click("#relPreview");
    await p.waitForFunction(()=>!document.querySelector('#relText').hidden);
    assert.match(await p.textContent("#relStatus"), /3 oriented/);
    await p.selectOption("#ioLayout","peet");
    await p.evaluate(()=>{document.querySelector('#relText').hidden=true});
    await p.click("#relPreview");
    await p.waitForFunction(()=>!document.querySelector('#relText').hidden);
    assert.match(await p.textContent("#relText"), /_coords.csv/);
    assert.match(await p.textContent("#relText"), /_angles.csv/);
    await p.selectOption("#ioLayout","normal");
    await p.click("#relSave");
    await p.waitForSelector("#splitChoice");
    const message=await p.textContent("#splitChoice");
    await p.click("#export_cancel");
    await p.waitForFunction(()=>document.querySelector("#relStatus").textContent.includes("cancelled"));
    assert.match(message,/Imported particles: 2 .*New picks: 1/);
    const splitDownload=p.waitForEvent("download");
    await p.click("#relSave");
    await p.click("#export_split");
    const archive=await (await splitDownload).path();
    const entry=name=>require("node:child_process").execFileSync("unzip",["-p",archive,"RELION/"+name]).toString();
    assert.equal(entry('source_1_patched.star'),data);
    assert.match(entry('new_particles.star'),/^# version 50001/);
    assert.equal(JSON.parse(entry('source_1_manifest.json')).source_rows,2);
    const event = p.waitForEvent("download");
    await p.click("#relSave");
    await p.click("#export_reduced");
    const download = await event;
    const body=require("node:child_process").execFileSync("unzip",["-p",await download.path(),"RELION/particles.star"]).toString();
    assert.match(body,/^# version 50001/);
    assert.match(body,/_rlnTomoTiltSeriesPixelSize/);
    assert.match(body, /spheres 1 2 3 1 15 45 75/);
    assert.match(body, /other 3 2 1 1 30 45 90/);
    await p.selectOption("#relVersion", "3");
    await p.evaluate(()=>{document.querySelector('#relText').hidden=true});
    await p.click("#relPreview");
    await p.waitForFunction(()=>!document.querySelector('#relText').hidden);
    assert.match(await p.textContent("#relText"), /_rlnAnglePsi/);
    await p.click("#pickModes button:nth-child(1)");
    await place(10, 10, 10);
    await p.selectOption("#relVersion", "5");
    const zipped = p.waitForEvent("download");
    await p.click("#relSave");
    await p.click("#export_reduced");
    const zip = await zipped;
    const contents = require("node:child_process")
      .execFileSync("unzip", ["-p", await zip.path(), "RELION/centers.star"])
      .toString();
    assert.match(contents, /CenteredCoordinateXAngst/);
    assert.doesNotMatch(contents, /AngleRot/);
    const fs = require("node:fs"),
      dir = fs.mkdtempSync(
        require("node:path").join(
          require("node:os").tmpdir(),
          "relion-project-",
        ),
      );
    try {
      fs.writeFileSync(
        dir + "/optimisation_set.star",
        "data_\n_rlnTomoParticlesFile particles.star\n_rlnTomoTomogramsFile tomograms.star\n",
      );
      fs.writeFileSync(dir + "/particles.star", data);
      fs.writeFileSync(
        dir + "/tomograms.star",
        "data_global\nloop_\n_rlnTomoName\n_rlnTomoSizeX\n_rlnTomoSizeY\n_rlnTomoSizeZ\n_rlnTomoTiltSeriesPixelSize\n_rlnTomoTomogramBinning\nspheres 128 96 64 0.5 2\nother 128 96 64 0.5 2\n",
      );
      await p.setInputFiles("#relDir", dir);
      await p.waitForFunction(() =>
        document.querySelector("#relSummary").textContent.includes("2 grids"),
      );
      assert(await p.evaluate(() => tomos.every((t) => t.relGrid.bin === 2)));
      await p.evaluate(()=>{document.querySelector('#relText').hidden=true});
    await p.click("#relPreview");
    await p.waitForFunction(()=>!document.querySelector('#relText').hidden);
      assert.match(await p.textContent("#relStatus"), /3 oriented · 1 centers/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    for(const v of [3,5])assert.ok((await p.textContent('#exportR'+v)).startsWith('Relion'+v+' star'));
    const csv=await p.evaluate(()=>[ScientificIO.motlHeader,ScientificIO.motlRow(1,[15,35,80],[1,0,-1],2)].join('\n'));
    const upload=(name,body)=>({name,mimeType:'text/plain',buffer:Buffer.from(body)});
    await p.setInputFiles('#peetFiles',[upload('sim.point','10 11 12'),upload('sim.csv',csv)]);
    await p.waitForFunction(()=>obj?.records?.[0]?.source_type==='peet');
    assert.deepEqual(await p.evaluate(()=>obj.items[0][0]),[11,11,11]);
    await p.selectOption('#relScope','object');
    for(const v of [3,5]){
      await p.selectOption('#relVersion',String(v));
      const result=await p.evaluate(()=>{
        const row=Runtime.relParse(relBuild()[0][1]).rows[0];
        const {center,r}=relGet(currentTomo).decode(row);
        return {center,valid:!!r.tail,cls:row.cls};
      });
      assert.deepEqual(result,{center:[11,11,11],valid:true,cls:2});
    }
    await p.setInputFiles('#peetFiles',[upload('sim.point','10 11 12'),upload('sim.csv',csv)]);
    await p.click('#duplicate_only');
    await p.waitForFunction(()=>document.getElementById('relStatus').textContent.includes('Imported 0'));
    assert.deepEqual(await p.evaluate(()=>{
      const o=obj;ParticleSets.inspect(o);document.getElementById('particleInspection').close();
      o.items[0][0][0]+=1;
      const moved=ParticleSets.status(o,0,relGet(currentTomo)).flags.includes('Moved');
      ParticleSets.restore(o,0);
      ParticleSets.operate('copy',[o]);
      ParticleSets.operate('merge',[o,obj],'Combined');
      ParticleSets.operate('class',[obj]);
      return [moved,obj.items.length,obj.items[0][0],obj.records[0].cls];
    }),[true,2,[11,11,11],2]);
    await p.setInputFiles('#peetFiles',upload('sim.xyz','5 6 7'));
    await p.waitForFunction(()=>obj?.records?.[0]?.sourcePose?.orientationValid===false);
    await p.selectOption('#ioLayout','peet');
    assert.deepEqual(await p.evaluate(()=>relBuild().map(([name])=>name.split('.').pop())),['xyz','mod']);
    assert.deepEqual(errors, []);
    console.log(
      "PASS full picking, orientation, roll, multi-tomo STAR append, download and R3 conversion",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
