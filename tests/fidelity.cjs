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
  const server = spawn(
    "python3",
    ["tomospace", "--remote", "--port", "0", "--data-root", root],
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
    await a.evaluate(()=>document.querySelector("#autoOriginal").checked=false);
    await a.click("#galleryAdd");
    await p.waitForSelector("#files label");
    await p.click("#allFiles");
    await p.click("#add");
    await a.waitForFunction(() => tomos.length === 1 && warming);
    release();
    await a.waitForFunction(() => !warming);
    await a.click("#startAll");

    await a.click("#startConfirm");
    await a.locator("#galleryGrid button").first().dblclick();
    await a.waitForSelector("#qualityMode");
    await a.selectOption("#qualityMode", "Original");
    await a.waitForFunction(
      () => detailJob?.value?.data instanceof Float32Array && !viewFrame,
    );
    assert.equal(
      await a.evaluate(() => detailJob.value.data[201]),
      Math.fround(201 / 271),
    );
    for (const mode of [1, 2, 4]) {
      await a.evaluate((m) => chooseView(m), mode);
      await a.waitForFunction(
        (m) =>
          !viewFrame &&
          viewMode === m &&
          qualitySource.includes("Float32") &&
          detailJob?.value,
        mode,
      );
      assert(await a.evaluate(() => viewRaw.some(Number.isFinite)));
    }
    assert.equal(full, 0);
    const before = await a.evaluate(() => Array.from(viewRaw.slice(0, 100)));
    await a.click("#qualityLoad");
    await a.waitForFunction(
      () =>
        localDensity(tomos[browsing]) && !viewFrame && qualitySource.startsWith("Local"),
    );
    const after = await a.evaluate(() => Array.from(viewRaw.slice(0, 100)));
    assert(
      before.every(
        (x, i) => Object.is(x, after[i]) || Math.abs(x - after[i]) < 0.001,
      ),
    );
    assert.equal(full, 1);
    await a.click("#qualityLoad");
    assert(await a.evaluate(() => !originalJob(tomos[browsing])));
    await a.selectOption("#qualityMode", "Preview");
    await a.waitForFunction(() => qualitySource === "Preview");
    await a.click("#goNavigate");
    await a.waitForSelector("#fastSave");
    await a.click("#fastGuides");
    await a.evaluate(() => {
      const input = document.querySelector("#fastNav input");
      input.value = 1.5;
      input.dispatchEvent(new Event("input"));
    });
    await a.click("#fastSave");
    await a.waitForFunction(
      () =>
        !projectBusy &&
        document.querySelector("#projectStatus").textContent.includes("Saved"),
    );
    await p.reload();
    await p.click("#importProject");
    await p.click("#chooseTsp");
    await p.locator("#serverProjects .file").first().click();
    await p.click("#go");
    await p.waitForFunction(() => analysisReady);
    const reopened = p.frames().find((f) => f.url().endsWith("full=1"));
    await reopened.waitForSelector("#fastNav[open]");
    assert.deepEqual(
      await reopened.evaluate(() =>
        document.querySelector("#fastNav").session(),
      ),
      { index: 0, guides: false, contrast: 1.5 },
    );
    assert.equal(full, 1);
    assert.deepEqual(errors, []);
    console.log(
      "PASS Original, local Slicer, one download, release and Preview",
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
