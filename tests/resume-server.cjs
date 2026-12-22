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
    nz = 6,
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
    fs.closeSync(fd);
  }
  const launch = (program = "tomospace") =>
    spawn(
      "python3",
      [program, "--remote", "--port", "0", "--data-root", root],
      {
        env: { ...process.env, HOME: home },
        stdio: ["ignore", "pipe", "inherit"],
      },
    );
  let server = launch(process.env.TS_OLD || process.env.TS_PREVIOUS);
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
    await p.goto(url);
    await p.click("#newProject");
    await p.fill("#path", home);
    await p.fill("#name", "Performance");
    await p.click("#go");
    await p.waitForFunction(() => analysisReady && paused);
    const a = p.frames().find((f) => f.url().endsWith("full=1"));
    let release,
      bytes = 0,
      full = 0,
      held = false;
    const wait = new Promise((resolve) => (release = resolve));
    p.on("response", (r) => {
      const route = new URL(r.url()).pathname;
      if (/^\/input\/\d+$/.test(route)) full++;
      bytes += Number(r.headers()["content-length"] || 0);
    });
    await p.route("**/stream/slice", async (r) => {
      if (!held) {
        held = true;
        await wait;
      }
      await r.continue();
    });
    await a.check("#startPreload");
    await a.click("#galleryAdd");
    await p.waitForSelector("#files label");
    await p.click("#allFiles");
    await p.click("#add");
    await a.waitForFunction(() => tomos.length === 1 && warming);
    release();
    await a.waitForFunction(() => !warming);
    await a.click("#startAll");
    await a.fill("#setupInput", "4");
    await a.fill("#setupTarget", "");
    await a.click("#setBin");
    await a.click("#startConfirm");
    await a.locator("#galleryGrid button").first().dblclick();
    await a.waitForSelector("#qualityMode");
    if (process.env.TS_OLD) await a.click("#qualityLoad");
    await a.waitForFunction(() => localDensity(tomos[browsing]) && !viewFrame);
    if (!process.env.TS_OLD)
      assert.equal(await a.inputValue("#qualityMode"), "Adaptive");
    assert.equal(full, 1);
    await a.selectOption("#qualityMode", "Original");
    await a.evaluate(() => {
      chooseView(1);
      setDepth(155);
      reviewNow().grade = "Good";
    });
    await a.waitForFunction(
      () => qualitySource.startsWith("Local") && !viewFrame,
    );
    await a.click("#rvSave");
    await a.waitForFunction(() => !projectBusy);
    const dir = path.join(home, "Performance");
    console.log(await a.textContent("#projectReceipt"));
    assert(fs.existsSync(path.join(dir, "Project", "Performance.tsp")));
    let dialogs = 0;
    p.on("filechooser", () => dialogs++);
    await p.goto("about:blank");
    server.kill();
    server = launch();
    for await (const line of require("readline").createInterface({
      input: server.stdout,
    })) {
      if (line.startsWith("http")) {
        url = line;
        break;
      }
    }
    if (!process.env.TS_OLD)
      assert(
        fs.readdirSync(path.join(home, "TomoSpace", "Project", ".fingerprints"))
          .length,
      );
    await p.goto(url);
    await p.click("#importProject");
    await p.fill("#path", path.join(dir, "Project"));
    await p.click("#chooseTsp");
    await p.locator("#serverProjects .file").first().click();
    await p.click("#go");
    await p.waitForFunction(() => analysisReady);
    const restored = p.frames().find((f) => f.url().endsWith("full=1"));
    await restored.waitForFunction(
      () => browsing === 0 && !projectBusy && viewMode === 1 && !viewFrame,
    );
    assert.deepEqual(
      await restored.evaluate(() => [
        tomos[0].stack.position[1],
        quality(),
        reviewNow().grade,
      ]),
      [155, process.env.TS_OLD ? "Adaptive" : "Original", "Good"],
    );
    assert.equal(await restored.isChecked("#autoOriginal"),false);
    await restored.evaluate(()=>document.querySelector("#qualityLoad").click());
    await restored.waitForFunction(() => localDensity(tomos[browsing]));
    await restored.click("#goNavigate");
    await restored.waitForFunction(
      () => currentTomo && !gallery.open && !switching,
    );
    assert.equal(full, 2);
    assert.equal(await restored.evaluate(() => P[1]), 155);
    assert.deepEqual(await restored.evaluate(()=>currentTomo.binRecipe),{input:4,target:4});
    await restored.evaluate(()=>document.querySelector("#slabPanel").open=true);
    await restored.click("#levelNav");
    await restored.waitForSelector("#lvApply:enabled");
    assert(await restored.isEnabled("#lvAuto"));
    await restored.click("#lvApply");
    assert(await restored.isEnabled("#lvMode"));
    await restored.click("#lvClose");
    assert(await restored.evaluate(()=>resampledGrid({binRecipe:{input:4,target:8}})));
    console.log("PASS restored Bin4 declaration, Navigate leveling and resampling guard");
    await restored.click("#modToggle");
    await restored.click("#projectsBtn");
    await restored.click("#saveProject");
    await restored.waitForFunction(() => !projectBusy);
    console.log(await restored.textContent("#projectStatus"));
    await restored.click("#closeProject");
    await restored.click("#navView");
    await restored.waitForSelector("#viewXY");
    await restored.click("#galleryProject");
    await restored.click("#openProject");
    await restored.locator("#serverProjects .file").first().click();
    await restored.click("#doneProject");
    await restored.waitForFunction(
      () => !projectBusy && modOn && !gallery.open,
    );
    assert.equal(await restored.evaluate(() => P[1]), 155);
    assert.equal(full, 2);
    fs.renameSync(path.join(root, "0.mrc"), path.join(root, "moved.mrc"));
    await p.reload();
    await p.click("#importProject");
    await p.click("#chooseTsp");
    await p.locator("#serverProjects .file").first().click();
    await p.click("#go");
    await p.waitForFunction(() => analysisReady);
    const repair = p.frames().find((f) => f.url().endsWith("full=1"));
    await repair.waitForFunction(
      () => !projectBusy && !!appState.project.pending,
    );
    await repair.click("#locateLauncher");
    await p.waitForSelector("#files label");
    await p.click("#allFiles");
    await p.click("#add");
    await repair.waitForFunction(() => !projectBusy && modOn && !gallery.open);
    assert.equal(await repair.evaluate(() => P[1]), 155);
    assert.equal(dialogs, 0);
    assert.deepEqual(errors, []);
    console.log(
      "PASS server picker, automatic preload, Original, Navigate reuse, View and Model resume",
    );
  } finally {
    server.kill();
    await b.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
