const { chromium } = require("playwright"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  { spawn } = require("node:child_process");
(async () => {
  const home = fs.mkdtempSync(
      path.join(require("node:os").tmpdir(), "large-grid-"),
    ),
    root = path.join(home, "inputs");
  fs.mkdirSync(root);
  const n = 1,
    nz = 512,
    size = 1024 + 1024 * 1024 * nz * 4,
    header = Buffer.alloc(1024);
  [1024, 1024, nz, 2, 0, 0, 0, 1024, 1024, nz].forEach((x, i) =>
    header.writeInt32LE(x, i * 4),
  );
  [4096, 4096, nz * 4].forEach((x, i) => header.writeFloatLE(x, 40 + i * 4));
  [1, 2, 3].forEach((x, i) => header.writeInt32LE(x, 64 + i * 4));
  header.write("MAP DA", 208);
  const pixels = Buffer.alloc(1024 * 1024 * 4);
  for (let i = 0; i < pixels.length / 4; i++)
    pixels.writeFloatLE((i % 271) / 271, 4 * i);
  for (let i = 0; i < n; i++) {
    const fd = fs.openSync(path.join(root, i + ".mrc"), "wx");
    fs.writeSync(fd, header);
    fs.ftruncateSync(fd, size);
    fs.writeSync(
      fd,
      pixels,
      0,
      pixels.length,
      1024 + (nz >> 1) * pixels.length,
    );
    if(process.env.TS_DENSE){
      const noise=Array.from({length:8},(_,seed)=>{
        const buf=Buffer.alloc(pixels.length)
        let state=seed+1
        for(let j=0;j<buf.length;j+=4){
          state=(Math.imul(state,1664525)+1013904223)>>>0
          buf.writeFloatLE(state/4294967296,j)
        }
        return buf
      })
      for(let z=0;z<nz;z++)fs.writeSync(fd,noise[z%8],0,pixels.length,1024+z*pixels.length);
      fs.fsyncSync(fd);
    }
    fs.closeSync(fd);
    if(process.env.TS_DENSE)require("node:child_process").execFileSync("python3",["-c",
      "import os,sys;f=open(sys.argv[1],'rb');os.posix_fadvise(f.fileno(),0,0,os.POSIX_FADV_DONTNEED)",path.join(root,i+".mrc")]);
  }
  const server = spawn(
    "python3",
    [process.env.TOMOSPACE_BENCH_LAUNCHER||"tomospace", "--remote", "--port", "0", "--data-root", root],
    {
      env: { ...process.env, HOME: home },
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  const b = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
  try {
    const p = await b.newPage({ viewport: { width: 1400, height: 860 } }),
      errors = [];
    p.on("pageerror", (e) => {
      console.error(e);
      errors.push(e.message);
    });
    let url;
    for await (const line of require("readline").createInterface({
      input: server.stdout,
    }))
      if (line.startsWith("http")) {
        url = line;
        break;
      }
    if(process.env.TS_WIFI){
      const cdp=await p.context().newCDPSession(p);
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions",{offline:false,latency:15,downloadThroughput:355e6/8,uploadThroughput:50e6/8});
    }
    await p.goto(url);
    await p.click("#newProject");
    await p.fill("#path", home);
    await p.fill("#name", "Performance");
    await p.click("#go");
    await p.waitForFunction(() => analysisReady && paused);
    const a = p.frames().find((f) => f.url().endsWith("full=1"));
    let bytes=0,full=0;
    const axes=[];
    const batches=[];
    let runs=[];
    p.on("request",r=>{if(r.url().endsWith("/stream/frames"))runs.push(...r.postDataJSON().positions)});
    p.on('requestfinished',async r=>{
      if(!r.url().endsWith('/stream/frames'))return;
      const spec=r.postDataJSON(), t=r.timing();
      batches.push({n:spec.positions.length,axis:spec.axis,fmt:spec.quality,ms:Math.round(t.responseEnd)});
    });
    p.on("response",r=>{
      const route=new URL(r.url()).pathname;
      if(/^\/input\/\d+$/.test(route))full++;
      if(route==="/stream/slice")axes.push(r.request().postDataJSON().axis);
      bytes+=Number(r.headers()["content-length"]||0);
    });
    assert.equal(await a.isChecked("#startPreload"),false);
    await a.click("#galleryAdd");
    await p.waitForSelector("#files label");
    await p.click("#allFiles");
    const t=Date.now();
    await p.click("#add");
    await a.waitForFunction(()=>tomos[0]?.stack?.remote&&!warming);
    await a.click("#startAll");
    await a.click("#startConfirm");
    const start=Date.now();
    await a.locator("#galleryGrid button").first().dblclick();
    await a.waitForFunction(()=>browsing===0&&detailJob?.value&&viewXY.width===1024&&!viewFrame);
    console.log("2 GiB first View",Date.now()-t,"ms from Add",Date.now()-start,"ms from double click",bytes,"bytes",axes);
    assert(bytes<1600000);
    assert.equal(await a.evaluate(()=>!!tomos[0].stack.data),false);
    const play=async(sel)=>{
      await a.locator(sel).click({button:'middle'})
      await a.waitForFunction(()=>cine?.shown>=60||!cine,null,{timeout:30000})
      const stats=await a.evaluate(()=>({count:cine?.shown,fps:cine?.fps,pos:tomos[0].stack.position[2]}))
      console.log(sel,stats,await a.evaluate(()=>[cine?.ui.report.title,quality()]),batches.splice(0))
      assert(stats.count>=60)
      await p.keyboard.press("Escape")
      assert(await a.evaluate(()=>!cine))
      return stats
    }
    if(process.env.TS_BUFFER)await a.evaluate(value=>{viewCinema.buffer.value=navCinema.buffer.value=value},process.env.TS_BUFFER)
    const stats=await play("#viewXY")
    assert.equal(stats.pos,256+stats.count)
    const field=k=>a.locator('#galleryBottom [data-c='+k+']')
    await field('more').click()
    await field('range').selectOption('Custom')
    await field('first').fill('255')
    await field('last').fill('257')
    await field('loop').selectOption('Once')
    await field('play').click()
    await a.waitForFunction(()=>!cine&&viewCinema.report.textContent.includes('Finished'))
    assert.equal(await a.evaluate(()=>tomos[0].stack.position[2]),257)
    for(const kind of ['zip','mkv','mp4']){
      await field('format').selectOption(kind)
      await field('save').click()
      await a.waitForFunction(()=>!viewCinema.busy)
      const file=await field('status').textContent()
      console.log(kind,file)
      assert(fs.existsSync(file))
      const exec=require("node:child_process").execFileSync
      if(kind==='zip')assert.equal(exec("unzip",["-Z1",file]).toString().trim().split("\n").length,3)
      else assert.match(exec("ffprobe",["-v","error","-count_frames","-show_entries","stream=width,height,nb_read_frames",file]).toString(),/width=1024\nheight=1024\nnb_read_frames=3/)
    }
    await field('more').click()
    await a.evaluate(()=>setDepth(100))
    await a.waitForFunction(()=>detailJob?.value?.pos===100&&!viewFrame)
    await a.evaluate(()=>navigateXY())
    await a.waitForFunction(()=>volume?.streaming&&!gallery.open)
    for (const mode of [0,1,2]) {
      runs=[];
      await a.evaluate(i=>{navCinema.axis.selectedIndex=i;navCinema.sync();navCinema.toggle(1,true)},mode)
      await a.waitForFunction(()=>cine?.shown>=60||!cine,null,{timeout:30000})
      const stat=await a.evaluate(()=>{const s=[cine?.shown,cine?.fps,navCinema.report.textContent,volume._bytes,cine?.ui.report.title];cineStop();return s})
      console.log("Navigate",mode,stat,batches.splice(0))
      assert(stat[0]>=60)
      assert.equal(runs.length,new Set(runs).size,"Do not evict and refetch queued planes")
    }
    assert.equal(full,0)
    assert.deepEqual(errors,[])
    console.log("PASS cine and exports")
  } finally {
    server.kill();
    await b.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
