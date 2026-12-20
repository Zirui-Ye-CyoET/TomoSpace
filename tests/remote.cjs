const { chromium } = require("playwright"),
  fs = require("fs"),
  path = require("path"),
  assert = require("assert/strict"),
  os = require("os"),
  { spawn, execFileSync } = require("child_process");
(async () => {
  const home = fs.mkdtempSync(path.join(process.cwd(), "remote-test-")),
    env = { ...process.env, HOME: home, XDG_DATA_HOME: home + "/share" };
  let server, browser;
  try {
    execFileSync("sh", ["install.sh"], { env });
    const files = [];
    const batch=Number(process.env.TOMO_BATCH||50);
    assert([10,30,50].includes(batch));
    for (let i = 0; i < batch; i++) {
      const p = path.join(home, "tomo " + i + ".mrc"),
        f = fs.openSync(p, "w");
      const h = Buffer.alloc(1024);
      [1024, 1024, 512, 2].forEach((n, j) => h.writeInt32LE(n, j * 4));
      fs.writeSync(f, h);
      fs.ftruncateSync(f, 1024 + 2 ** 31);
      const a = new Float32Array(1024 ** 2);
      for (let j = 0; j < a.length; j++) a[j] = (j % 1024) + i;
      fs.writeSync(f, a, 0, a.byteLength, 1024 + 256 * 4194304);
      fs.closeSync(f);
      files.push(p);
    }
    async function start(inputs) {
      server = spawn(
        home + "/.local/bin/tomospace",
        ["--remote", "--port", "0", ...inputs],
        { env, stdio: ["ignore", "pipe", "inherit"] },
      );
      for await (const line of require("readline").createInterface({
        input: server.stdout,
      }))
        if (line.startsWith("http")) return line;
      throw Error("No URL");
    }
    const url = await start(files);
    browser = await chromium.launch({
      executablePath: "/usr/bin/chromium",
      args: ["--disable-gpu"],
    });
    const page = await browser.newPage({
      viewport: { width: 1366, height: 768 },
    });
    page.on("response", async (r) => {
      if (r.status() >= 400)
        console.log(r.status(), (await r.text()).slice(0, 300));
    });
    page.on("console", (msg) => console.log(msg.text().slice(0, 100)));
    const failures = [];
    page.on("pageerror", (e) => {
      failures.push(e.message);
      console.error(e);
    });
    let full = 0;
    page.on("request", (r) => {
      if (r.url().includes("/input/")) full++;
    });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 35,
      downloadThroughput: 12500000,
      uploadThroughput: 12500000,
    });
    page.setDefaultTimeout(10000);
    const now = Date.now();
    await page.goto(url);await page.click("#resume");await page.waitForSelector("#resume",{state:"detached"});
    await page.waitForFunction(() => frame?.pos === 256);
    console.log(
      "first plane ms",
      Date.now() - now,
      await page.evaluate(() => [
        bytes,
        rows.length,
        frame.w,
        frame.h,
        frame.pixels[1023],
      ]),
    );
    assert.equal(await page.evaluate(() => bytes), 1048576);
    assert.equal(await page.locator("#list button").count(), batch);
    await page.waitForFunction(() => previews>=1);
    const cacheState=await page.evaluate(()=>[cache.size,bytes,slowNetwork]);
    assert.equal(cacheState[0],cacheState[2]?4:6);
    assert.equal(cacheState[1],cacheState[2]?1835008:2359296);
    console.log("idle bytes", await page.evaluate(() => bytes));
    const motion = await page.evaluate(async () => {
      const shown = new Set();
      for (let i = 0; i < 22; i++) {
        step(1);
        await new Promise((r) => setTimeout(r, 35));
        shown.add(frame.pos);
      }
      return shown.size;
    });
    assert.ok(motion >= 3);
    console.log("different planes during motion", motion);
    await page.waitForFunction(
      () => frame?.pos === 278 && frame.quality === "display",
    );
    await page.evaluate(() => move(256));
    await page.waitForFunction(() => frame.pos === 256);
    await page.selectOption("#resolution", "float");
    await page.waitForFunction(() => frame.quality === "float");
    assert.equal(await page.evaluate(() => frame.pixels[1023]), 1023);
    await page.selectOption("#quality", "Satisfactory");
    await page.click("[data-a=YZ]");
    await page.waitForFunction(() => frame?.h === 512 && frame.pos === 512);
    assert.equal(
      await page.evaluate(() => frame.pixels[256 * 1024 + 511]),
      512,
    );
    await page.click("[data-a=XZ]");
    await page.waitForFunction(() => frame?.h === 512 && frame.pos === 512);
    assert.equal(
      await page.evaluate(() => frame.pixels[256 * 1024 + 511]),
      511,
    );
    await page.selectOption("#decision", "Keep");
    await page.fill("#tags", "microtubule,mitochondria");
    await page.click("#commit");
    await page.waitForFunction(() => !dirty.size);
    await page.selectOption("#resolution", "quick");
    await page.click("#next");
    await page.waitForFunction(() => row.index === 1 && frame?.w === 512);
    await page.fill("#filter", "microtubule,mitochondria");
    assert.equal(await page.locator("#list button").count(), 1);
    await page.evaluate(async()=>{
      for(let i=0;i<24;i++){
        const pos=257+i;
        move(pos);
        while(frame?.pos!==pos)await new Promise(resolve=>requestAnimationFrame(resolve));
      }
    });
    console.log('sample timings',await page.evaluate(()=>({firstSlice,scroll:percentile("scroll"),switching:percentile("switch"),canceled:queue.cancelled,bytes})));
    await page.goto("about:blank");
    server.kill();
    const reopened = await start([]);
    await page.goto(reopened);await page.click("#resume");await page.waitForSelector("#resume",{state:"detached"});
    await page.waitForFunction(() => frame?.pos === 256);
    assert.equal(
      await page.evaluate(
        () =>
          rows.filter(
            (r) =>
              r.review?.decision === "Keep" &&
              r.review?.quality === "Satisfactory" &&
              r.tags?.includes("mitochondria"),
          ).length,
      ),
      1,
    );
    await page.goto(reopened + "&full=1");await page.click("#resume");await page.waitForSelector("#resume",{state:"detached"});
    await page.waitForFunction(() => window.localOutput?.inputCount === 0);
    assert.equal(full, 0);
    assert.deepEqual(failures, []);
    console.log("PASS");
  } finally {
    server?.kill();
    await browser?.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
})();
