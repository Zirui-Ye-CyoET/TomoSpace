const { chromium } = require("playwright"),
  fs = require("node:fs"),
  assert = require("node:assert/strict"),
  { spawn } = require("node:child_process");
(async () => {
  const home = fs.mkdtempSync(process.cwd() + "/local test "),
    inputs = [];
  for (let i = 0; i < 3; i++) {
    const file = home + "/volume" + i + ".mrc",
      buf = Buffer.alloc(1024 + 64 * 48 * 32 * 4);
    [64, 48, 32, 2, 0, 0, 0, 64, 48, 32].forEach((v, j) =>
      buf.writeInt32LE(v, j * 4),
    );
    [64, 48, 32].forEach((v, j) => buf.writeFloatLE(v, 40 + 4 * j));
    for (let k = 1024; k < buf.length; k += 4)
      buf.writeFloatLE(Math.sin(k / 66) + i, k);
    fs.writeFileSync(file, buf);
    inputs.push(file);
  }
  const server = spawn("python3", ["TomoSpace.py", "--no-browser", "--slices", ...inputs], {
    env: { ...process.env, HOME: home },
    stdio: ["ignore", "pipe", "inherit"],
  });
  let browser, page;
  try {
    let url;
    for await (const line of require("node:readline").createInterface({
      input: server.stdout,
    }))
      if (line.startsWith("http")) {
        url = line;
        break;
      }
    browser = await chromium.launch({
      executablePath: "/usr/bin/chromium",
      args: ["--enable-unsafe-swiftshader"],
    });
    page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    page.setDefaultTimeout(12000);
    const errors = [],
      vols = [];
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.log(e.message);
    });
    page.on("request", (r) => {
      if (/\/input\/\d+$/.test(r.url())) vols.push(new URL(r.url()).pathname);
    });
    await page.goto(url);await page.click("#resume");await page.waitForSelector("#resume",{state:"detached"});
    await page.waitForFunction(() => frame && previews >= 1);
    assert.equal(vols.length, 0);
    await page.click("#stage");
    assert(await page.isVisible("#slicePoint"));
    await page.keyboard.press("Control+t");assert(!await page.isVisible("#slicePoint"));
    await page.keyboard.press("t");assert(!await page.isVisible("#slicePoint"));
    await page.keyboard.press("Control+t");assert(await page.isVisible("#slicePoint"));
    await page.keyboard.press("Semicolon");assert(!await page.isVisible("#list"));
    await page.keyboard.press("Semicolon");
    await page.keyboard.press("Quote");assert(!await page.isVisible("#decision"));
    await page.keyboard.press("Quote");
    await page.click("#monitor");
    await page.waitForFunction(() =>
      document.querySelector("#meter").textContent.includes("NumPy CPU"),
    );
    await page.selectOption("#budget", "32");
    await page.keyboard.press("Escape");
    await page.click("#next");
    await page.waitForFunction(() => frame && row.index === 1 && hits >= 1);
    let failuresLeft=1;
    await page.route("**/stream/slice",route=>failuresLeft-- > 0 ? route.abort() : route.continue());
    await page.route("**/library/update",route=>route.request().postData()?.includes('"decision"')?route.abort():route.continue());
    await page.selectOption("#decision", "Keep");
    await page.waitForFunction(()=>document.querySelector("#save").textContent.includes("queued"));
    assert(await page.evaluate(()=>sessionStorage.getItem(draftKey()).includes("Keep")));
    await page.unroute("**/library/update");
    await page.waitForFunction(()=>dirty.size===0);
    assert.equal(await page.evaluate(()=>sessionStorage.getItem(draftKey())),null);
    await page.evaluate(() => move(12));
    await page.waitForFunction(() => frame.pos === 12);
    await page.waitForFunction(()=>api.retries>0 && timings.some(t=>t.kind==="scroll"));
    await page.click("#monitor");
    await page.waitForFunction(()=>document.querySelector("#meter").textContent.includes("Scroll p95"));
    const download=page.waitForEvent("download");
    await page.click("#metricSave");
    const report=JSON.parse(fs.readFileSync(await (await download).path()));
    assert(report.timings.length>=3 && report.retries>=1);
    await page.keyboard.press("Escape");
    await page.click("#full");
    await page.waitForFunction(
      () =>
        analysisReady && paused && !document.querySelector("#full").disabled,
    );
    const analysis = page.frames().find((f) => f.url().endsWith("full=1"));
    console.log("analysis", await page.locator("#save").textContent(), vols);
    assert.deepEqual(vols, ["/input/1"]);
    assert.deepEqual(
      await analysis.evaluate(() => [
        tomos.length,
        currentTomo.index,
        currentTomo.review.decision,
        P[2],
      ]),
      [1, 1, "Keep", 12],
    );
    await analysis.evaluate(() => {
      currentTomo.tags = ["bridge"];
      syncRecord(currentTomo);
    });
    await page.click("#full");
    await page.waitForFunction(
      () => !paused && frame && row.tags?.includes("bridge"),
    );
    assert.equal(await page.inputValue("#tags"), "bridge");
    await page.click("#full");
    await page.waitForFunction(
      () => paused && !document.querySelector("#full").disabled,
    );
    assert.equal(vols.length, 1);
    assert.deepEqual(errors, []);
    console.log(
      "PASS local shell, prefetch, performance, current-only full load, position and QC round trip, reuse",
    );
  } catch (err) {
    if (page)
      console.log(
        await page.evaluate(() => [
          document.querySelector("#msg")?.textContent,
          document.querySelector("#save")?.textContent,
        ]),
      );
    throw err;
  } finally {
    server.kill();
    await browser?.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
})();
