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
      for(let z=0;z<nz;z++)fs.writeSync(fd,pixels,0,pixels.length,1024+z*pixels.length);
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
    const turns=axes.length;
    await a.evaluate(()=>setDepth(257));
    await a.waitForFunction(()=>detailJob?.value?.pos===257&&!viewFrame);
    await a.evaluate(()=>setDepth(256));
    await a.waitForFunction(()=>detailJob?.value?.pos===256&&!viewFrame);
    assert.equal(axes.slice(turns).filter(k=>k==="XY").length,1);
    await a.waitForFunction(()=>tomos[0].qProfile?.mean?.length===512&&tomos[0].stack.side);
    await a.evaluate(()=>chooseView(3));
    await a.waitForFunction(()=>!!serverRay?.value&&!viewFrame);
    assert.equal(await a.evaluate(()=>tomos[0].stack.projection.d),512);
    await a.evaluate(()=>chooseView(0));
    await a.click("#goNavigate");
    await a.waitForFunction(()=>document.querySelectorAll("#fastNav canvas").length===3&&[...document.querySelectorAll("#fastNav canvas")].every(c=>c.width===1024));
    console.log("including profile, 3D and Navigate",bytes,"bytes",axes);
    assert.equal(full,0);
    assert(!axes.includes("proxy"));
    assert(axes.includes("projection"));
    assert.deepEqual(errors,[]);
    console.log("PASS server frames");
  } finally {
    server.kill();
    await b.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
