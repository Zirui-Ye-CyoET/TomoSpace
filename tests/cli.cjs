const { chromium } = require("playwright"),
  fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const { spawn, execFileSync } = require("node:child_process");
const { createInterface } = require("node:readline");
(async () => {
  const home = fs.mkdtempSync(
      path.join(require("node:os").tmpdir(), "Tomo CLI "),
    ),
    cwd = path.join(home, "data set"),
    env = { ...process.env, HOME: home, SSH_CONNECTION: "test" };
  const run = (cmd, args) =>
    execFileSync(cmd, args, { cwd, env, encoding: "utf8" });
  let server, browser;
  try {
    fs.mkdirSync(cwd);
    run("tar", ["xzf", process.env.TS_TAR, "-C", home]);
    const system = !!process.env.TS_SYSTEM;
    if (system) env.TOMOSPACE_DATA_ROOTS = cwd;
    run(
      "bash",
      system
        ? [home + "/install-system.sh", home + "/shared install"]
        : [home + "/install-cli.sh", cwd],
    );
    const cli =
      home +
      (system ? "/shared install/bin/tomospace" : "/.local/bin/tomospace");
    assert.match(run(cli, ["--check"]), /TomoSpace 0.7.8/);
    for (const [i, name] of ["a test.mrc", "b.mrc"].entries())
      fs.copyFileSync("Demo/Phantom-" + (i + 1) + ".mrc", path.join(cwd, name));
    for (const name of ["A", "B", "C"]) {
      const dir = path.join(cwd, name, "nested");
      fs.mkdirSync(dir, { recursive: true });
      fs.copyFileSync("Demo/Phantom-3.mrc", path.join(dir, name + ".mrc"));
      fs.writeFileSync(path.join(dir, "ignore.txt"), "metadata");
      fs.symlinkSync(path.join(cwd, "a test.mrc"), path.join(dir, "link.mrc"));
    }
    server = spawn(cli, ["--bridge", "--port", "0"], {
      cwd,
      env,
      stdio: ["ignore", "pipe", "inherit"],
    });
    const lines = createInterface({ input: server.stdout })[
      Symbol.asyncIterator
    ]();
    async function next(prefix) {
      for (;;) {
        const { done, value } = await lines.next();
        if (done) throw Error("bridge exited");
        if (value.startsWith(prefix)) return value;
      }
    }
    await next("TomoSpace ready");
    browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
    const errors = [];
    async function open(args) {
      const page = await browser.newPage({
        viewport: { width: 1400, height: 860 },
      });
      page.on("pageerror", (e) => {
        errors.push(e.message);
        console.log(e.message);
      });
      page.setDefaultTimeout(14000);
      run(cli, args);
      const url = await next("http:");
      assert.match(
        url,
        /^http:\/\/127\.0\.0\.1:\d+\/\?session=[A-Za-z0-9_-]+&launch=[a-f0-9]{32}$/,
      );
      await page.goto(url);
      return page;
    }
    async function full(page) {
      try {
        await page.waitForFunction(
          () => analysisReady && document.body.classList.contains("direct"),
        );
      } catch (e) {
        console.log(await page.textContent("#save"));
        throw e;
      }
      assert.equal((await page.locator("#analysis").boundingBox()).y, 0);
      return page.frames().find((f) => f.url().endsWith("&full=1"));
    }
    const p = await open([]);
    await p.waitForSelector("#newProject");
    assert(!(await p.isVisible("#resume")));
    await p.click("#importProject");
    await p.click("#pick");
    await p.click("#dirList button:text-is('A')");
    await p.click("#dirList button:text-is('nested')");
    await p.click("#dirTrail button:text-is('A')");
    await p.click("#useFolder");
    assert.equal(await p.inputValue("#path"), path.join(cwd, "A"));
    await p.click("#welcomeBack");
    await p.click("#newProject");
    await p.click("#pick");
    await p.waitForSelector("#dirList button");
    const original = await p.inputValue("#path");
    await p.fill("#dirFilter", "A");
    assert.equal(await p.locator("#dirList button:visible").count(), 1);
    await p.click("#dirList button:visible");
    await p.click("#dirList button:text-is('nested')");
    await p.waitForSelector("#useFolder:enabled");
    assert.equal(
      await p.textContent("#dirPath"),
      path.join(cwd, "A", "nested"),
    );
    await p.click("#dirUp");
    await p.click("#cancelFolder");
    assert.equal(await p.inputValue("#path"), original);
    await p.click("#pick");
    await p.click("#dirList button:text-is('B')");
    await p.click("#useFolder");
    assert.equal(await p.inputValue("#path"), path.join(cwd, "B"));
    await p.click("#pick");
    await p.waitForSelector("#useFolder:enabled");
    assert.equal(await p.textContent("#dirPath"), path.join(cwd, "B"));
    await p.keyboard.press("Escape");
    assert.equal(await p.inputValue("#path"), path.join(cwd, "B"));
    await p.fill("#name", "Testing");
    await p.click("#go");
    const a = await full(p);
    await a.waitForSelector("#startEmpty:visible");
    await a.click("#galleryAdd");
    await p.waitForSelector("#files label");
    let release;
    const hold = new Promise((resolve) => (release = resolve));
    await p.route("**/input/**", async (route) => {
      await hold;
      await route.continue();
    });
    await p.locator("#files label").first().click();
    await p.click("#add");
    await a.waitForFunction(() => tomos.length === 1 && warming);
    assert(await a.isEnabled("#galleryAdd"));
    await a.click("#startFolders");
    await p.waitForSelector(".folderRow");
    await p.locator(".folderRow span").first().click();
    await p
      .locator(".folderRow span")
      .nth(2)
      .click({ modifiers: ["Shift"] });
    assert.equal(await p.locator(".folderRow input:checked").count(), 3);
    await p
      .locator(".folderRow span")
      .nth(1)
      .click({ modifiers: ["Control"] });
    assert.equal(await p.locator(".folderRow input:checked").count(), 2);
    await p.click("#add");
    await a.waitForFunction(() => tomos.length === 3 && warming);
    await a.click("#galleryAdd");
    await p.locator("#files label").last().click();
    await p.click("#add");
    await a.waitForFunction(() => tomos.length === 4 && warming);
    release();
    await a.waitForFunction(() => !warming && tomos.every((t) => t.stack));
    assert.equal(await a.locator("#startRows button").count(), 4);
    assert.deepEqual(await a.evaluate(() => tomos.map((t) => t.name)), [
      "a test.mrc",
      "A.mrc",
      "C.mrc",
      "b.mrc",
    ]);
    console.log(
      "PASS welcome, workspace picker and recursive folder queue with pending volume",
    );

    await p.close();
    const q = await open(["*.mrc"]);
    const f = await full(q);
    await f.waitForFunction(
      () => currentTomo?.name === "a test.mrc" && !switching,
    );
    assert.equal(await f.evaluate(() => tomos.length), 2);
    assert.equal(await f.isVisible("#gallery"), false);
    await f.evaluate(() => {
      document.querySelector("#slabPanel").open = true;
    });
    await f.click("#levelNav");
    const waitLevel = async () => {
      await f.waitForFunction(
        () =>
          !document.querySelector("#lvApply").disabled ||
          /error|unavailable|invalid|before leveling|original 3D|Install/i.test(
            document.querySelector("#lvStatus").textContent,
          ),
      );
      assert.equal(await f.textContent("#lvStatus"), "");
    };
    await waitLevel();
    await f.click("#lvAuto");
    await waitLevel();
    assert.match(await f.textContent("#lvConfidence"), /confidence/);
    await f.click("#lvLines");
    await f.waitForFunction(
      () => document.querySelector("#lvStatus").textContent === "",
    );
    for (const a of [1, 2]) {
      const cv = f.locator("#lvPlanes canvas").nth(a);
      const r = await cv.boundingBox();
      await q.mouse.move(r.x + 0.25 * r.width, r.y + 0.6 * r.height);
      await q.mouse.down();
      await q.mouse.move(r.x + 0.75 * r.width, r.y + 0.4 * r.height);
      await q.mouse.up();
    }
    await f.click("#lvLines");
    await waitLevel();
    assert((await f.inputValue("#lvAngles input[type=number] >> nth=0")) > 1);
    await f.fill("#lvAngles input[type=number] >> nth=0", "7.25");
    await f.fill("#lvAngles input[type=number] >> nth=1", "-3.5");
    await f.fill("#lvLow", "-17");
    await f.fill("#lvHigh", "18");
    await waitLevel();
    await f.click("#lvApply");
    await f.selectOption("#lvZoom", "2");
    await waitLevel();
    await f.selectOption("#lvMode", "2");
    if (process.env.SHOTS)
      await q.screenshot({ path: process.env.SHOTS + "/level.png" });
    const xy = f.locator("#lvPlanes canvas").first();
    const box = await xy.boundingBox();
    for (const x of [0.46, 0.53])
      await xy.click({ position: { x: x * box.width, y: box.height * 0.5 } });
    const picked = await f.evaluate(() => ({
      r: obj?.records?.[instance],
      s: currentTomo.leveling,
      center: obj?.items?.[instance]?.[0],
      message: document.querySelector("#lvStatus").textContent,
    }));
    assert(picked.r?.head, picked.message);
    const work = (p) =>
      picked.s.forward
        .slice(0, 3)
        .map((row) => row[3] + p.reduce((n, d, i) => n + row[i] * d, 0));
    assert(Math.abs(work(picked.r.head)[2] - work(picked.r.tail)[2]) < 1e-6);
    assert(picked.r.head[2] > picked.r.tail[2]);
    const star = await f.evaluate(() => {
      currentTomo.relGrid = { name: "TS_005" };
      return relBuild()[0][1];
    });
    assert(
      star.includes("TS_005") &&
        star.includes("_rlnCenteredCoordinateXAngst") &&
        star.includes("Tilt"),
    );
    await f.click("#lvGenerate");
    await f.waitForFunction(() => !document.querySelector("#lvClose").disabled);
    assert.match(await f.textContent("#lvStatus"), /Saved transform/);
    const out = await f.textContent("#lvFiles");
    assert.equal(
      fs.statSync(out).size,
      1024 + 4 * picked.s.shape.reduce((s, d) => s * d),
    );
    assert.deepEqual(
      JSON.parse(fs.readFileSync(out.replace(".mrc", ".transform.json")))
        .inverse,
      picked.s.inverse,
    );
    await f.click("#lvClose");
    await f.click("#levelNav");
    await waitLevel();
    assert.equal(await f.inputValue("#lvLow"), "-17");
    await f.click("#lvClose");
    console.log(
      "PASS leveling, axis picking, projected coordinates, derived MRC and sidecar",
    );
    await f.click("#tomoNext");
    await f.waitForFunction(() => currentTomo?.name === "b.mrc" && !switching);
    await f.click("#modToggle");
    assert(await f.isVisible("#relPanel"));
    await f.click("#modToggle");
    await q.close();
    // The default command uses linked slices. Only Full analysis transfers a large file.
    const large=path.join(cwd,"large.mrc")
    fs.copyFileSync("Demo/Phantom-1.mrc",large)
    const fd=fs.openSync(large,'r+')
    const z=Buffer.alloc(4);z.writeInt32LE(256)
    fs.writeSync(fd,z,0,4,8);fs.writeSync(fd,z,0,4,36)
    fs.ftruncateSync(fd,1024+192*192*256*2);fs.closeSync(fd)
    const fast=await open(["large.mrc"])
    const frame=await full(fast)
    await frame.waitForSelector("#fastFull")
    assert.equal(await frame.evaluate(()=>currentTomo==null),true)
    await frame.click("#fastFull")
    await frame.waitForFunction(()=>currentTomo?.name==="large.mrc"&&!switching)
    assert.equal(await frame.isVisible("#gallery"),false)
    await fast.close()
    console.log("PASS direct Stream Navigate and explicit Full analysis")
    const r = await open(["--slices", "a test.mrc"]);
    await r.waitForFunction(() => frame && row.name === "a test.mrc");
    assert(!(await r.isVisible("#analysis")));
    assert.deepEqual(errors, []);
    console.log(
      "PASS private CLI, Start, server picker, wildcard, Navigate, RELION, next, slices",
    );
  } finally {
    server?.kill();
    await browser?.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
