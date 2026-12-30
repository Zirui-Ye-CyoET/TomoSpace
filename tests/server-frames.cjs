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
    if(process.env.TS_MOTION||process.env.TS_CLIENT)await a.evaluate(()=>Studio98.config.client=0)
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
    if(process.env.TS_CLIENT){
      p.on('console',m=>{if(['warning','error'].includes(m.type()))console.log(m.text().slice(0,220))})
      await a.evaluate(()=>{
        window.TS_TEST_GL=true
        Studio98.config.client=1
        Motion3D.warm(tomos[0])
      })
      console.log("Waiting for native client grid")
      await a.waitForFunction(()=>Motion3D.stats().some(e=>e.full||e.error),null,{timeout:180000})
      const stats=await a.evaluate(()=>Motion3D.stats())
      console.log(stats)
      assert.equal(stats[0].full,true)
      const n=axes.length
      const frames=await a.evaluate(async()=>{
        const t=tomos[0],out=[]
        for(const axis of ['XY','XZ','YZ','oblique']){
          const r=Motion3D.section({axis,quality:'display8',index:t.index,stamp:t.stamp,pos:256,radius:0,w:16,h:16,count:1,basis:[[1,0,0,0],[0,1,0,0],[0,0,1,256]]})
          const v=new Uint8Array(await r.arrayBuffer())
          out.push([axis,v.length,v[0],v[15],v[110]])
        }
        const g=document.createElement('canvas').getContext('2d')
        g.canvas.width=g.canvas.height=64
        const s={index:t.index,stamp:t.stamp,camera:[[1,0,0],[0,1,0],[0,0,1]],window:[0,255,50,0],method:'volume'}
        for(const settle of [false,true])if(!Motion3D.paint(s,g,64,64,settle))throw Error('No local frame')
        return out
      })
      console.log(frames)
      assert.equal(frames[0][1],1048576)
      assert(frames[0][2]<frames[0][4])
      assert(Math.abs(frames[3][3]-frames[0][3])<=1)
      await a.evaluate(()=>chooseView(3))
      await a.waitForFunction(()=>serverRay?.local&&!viewFrame)
      await a.evaluate(()=>{tomos[0].stack.angles[1]+=10;queueView()})
      await a.waitForFunction(()=>serverRay?.local&&!viewFrame)
      await a.waitForTimeout(300)
      assert(!axes.slice(n).includes('projection'))
      assert.deepEqual(errors,[])
      console.log('PASS full client grid, orthoslices, oblique and local-only orbit')
      return
    }
    const turns=axes.length;
    await a.evaluate(()=>setDepth(257));
    await a.waitForFunction(()=>detailJob?.value?.pos===257&&!viewFrame);
    await a.evaluate(()=>setDepth(256));
    await a.waitForFunction(()=>detailJob?.value?.pos===256&&!viewFrame);
    assert.equal(axes.slice(turns).filter(k=>k==="XY").length,1);
    await a.waitForFunction(()=>tomos[0].qProfile?.mean?.length===512&&tomos[0].stack.side);
    if(process.env.TS_BENCH){
      const timings=await a.evaluate(async()=>{
        const t=tomos[0],api=new VolumeAPI(local.key),result={}
        for(const axis of ["XY","XZ","YZ","oblique","projection"]){
          const elapsed=[]
          for(let i=0;i<9;i++){
            const spec={index:t.index,stamp:t.stamp,axis,pos:100+i,radius:0,quality:"display"}
            if(axis==="oblique")Object.assign(spec,{quality:"display8",pos:null,count:1,w:1024,h:1024,basis:[[1,0,0,0],[0,.98,-.2,0],[0,.2,.98,100+i]]})
            if(axis==="projection")Object.assign(spec,{preview:true,pos:null,w:320,h:240,method:"volume",camera:[[1.4,0,0],[0,1,.01*i],[0,-.02*i,3]],window:[0,180,35,0]})
            const start=performance.now()
            const res=await api.slice(spec)
            await res.arrayBuffer()
            if(i)elapsed.push(Math.round(performance.now()-start))
          }
          result[axis]=elapsed.sort((a,b)=>a-b)
        }
        return result
      })
      console.log("Warm request ms incl. transfer",JSON.stringify(timings))
    }
    await a.evaluate(()=>chooseView(4));await a.waitForFunction(()=>viewMode===4&&rvFrame&&!viewFrame);await a.evaluate(()=>changeReviewAxis(0,13))
    await a.waitForFunction(()=>detailJob?.value&&detailJob.id.includes('oblique')&&!rvWheelActive&&!viewFrame)
    await a.evaluate(()=>{for(let i=0;i<=12;i++)changeReviewAxis(0,13+i)})
    await a.waitForFunction(()=>!rvWheelActive&&!viewFrame&&detailJob?.value&&reviewNow().pose.angles[0]===25)
    if(process.env.TS_MOTION)await a.evaluate(()=>window.TS_TEST_GL=true)
    await a.evaluate(()=>chooseView(3));
    await a.waitForFunction(()=>!!serverRay?.value&&!viewFrame);
    assert.equal(await a.evaluate(()=>tomos[0].stack.projection.d),512);
    if(process.env.TS_MOTION){
      await a.waitForFunction(()=>serverRay?.value&&!serverRay.inFlight&&!viewFrame)
      // Deliberately hold the next refinement while the user orbits again.
      await a.evaluate(()=>{
        const fn=VolumeAPI.prototype.slice
        window.motionRequests=0
        VolumeAPI.prototype.slice=async function(s,signal){
          if(s.axis==='projection'){
            window.motionRequests++
            if(!s.preview&&window.holdHQ)await new Promise(done=>window.releaseHQ=done)
          }
          return fn.call(this,s,signal)
        }
        window.holdHQ=true
        tomos[0].stack.angles[1]+=10;queueView()
      })
      await a.waitForFunction(()=>!!window.releaseHQ)
      await a.evaluate(()=>{orbitActive=true;tomos[0].stack.angles[1]+=5;queueView()})
      await a.waitForFunction(()=>serverRay?.local&&!viewFrame)
      const start=await a.evaluate(()=>motionRequests)
      const samples=await a.evaluate(async()=>{
        const times=[]
        for(let i=0;i<8;i++){
          tomos[0].stack.angles[1]+=4;queueView()
          await new Promise(requestAnimationFrame)
          if(!serverRay.local)throw Error('Lost motion frame')
          times.push(performance.now())
        }
        return times.map(x=>Math.round(x-times[0]))
      })
      console.log('Local motion frame timestamps (ms)',samples)
      assert.equal(await a.evaluate(()=>motionRequests),start)
      await a.evaluate(()=>{holdHQ=false;releaseHQ();orbitActive=false;queueView()})
      await a.waitForFunction(()=>!serverRay.inFlight&&!serverRay.local&&!viewFrame)
      await a.evaluate(async()=>{
        Studio98.open()
        await Studio98.act('bookmark')
        await Studio98.act('key')
        await Studio98.act('close')
      })
      assert.equal(await a.evaluate(()=>tomos[0].studio98.bookmarks.length),1)
      assert(await a.evaluate(()=>!JSON.parse(serverRay.id).preview))
    }
    await a.evaluate(()=>chooseView(0));
    await a.evaluate(()=>navigateXY())
    await a.waitForFunction(()=>volume?.streaming&&!gallery.open&&volume._cache.size>=3)
    if(process.env.TS_MOTION){
      await a.evaluate(()=>{document.querySelector('#renderStyle').value='volume';render()})
      await a.waitForFunction(()=>navServerRay?.lastValue)
      await a.evaluate(()=>{angle+=.3;render()})
      await a.waitForFunction(()=>views[2].backend?.includes('WebGL2'))
      await a.waitForFunction(()=>navServerRay?.lastPose===navServerRay?.lastId)
      await a.evaluate(async()=>{
        Studio98.open()
        await Studio98.act('bookmark')
        const {entries}=unpackSession(packSession({layerSerial,sequence,active:0,reviewOnly:true,entries:[{hash:'a'.repeat(64),name:'test.mrc',studio98:currentTomo.studio98}]}))
        if(!entries[0].studio98.bookmarks.some(b=>b.camera.side===false))throw Error('Camera not restored')
        await Studio98.act('close')
      })
    }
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
