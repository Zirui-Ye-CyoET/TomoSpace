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
  const n = 3,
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
    const requests = [];
    let unblock;
    const gate = new Promise((resolve) => (unblock = resolve));
    await p.route(/\/input\/\d+$/, async (r) => {
      requests.push(new URL(r.request().url()).pathname);
      if (requests.length === 1) await gate;
      await r.continue();
    });
    await a.check("#startPreload");
    await a.click("#galleryAdd");
    await p.waitForSelector("#files label");
    await p.click("#allFiles");
    await p.click("#add");
    await a.waitForFunction(
      () => tomos.length === 3 && !warming && !!runningOriginal,
    );
    assert.equal(await a.evaluate(() => pendingOriginals.length), 2);
    unblock();
    await a.waitForFunction(() => tomos.every((t) => localDensity(t)));
    assert(await a.isVisible("#startPage"));
    assert.deepEqual(
      requests,
      await a.evaluate(() => tomos.map((t) => "/input/" + t.index)),
    );
    assert.equal(
      await a.locator('#startRows [data-original="Ready"]').count(),
      3,
    );

    await a.evaluate(() => {
      window.firstBlock = localDensity(tomos[0]).blocks[0];
    });
    await a.click("#startAll");
    await a.fill("#setupX", "5.25");
    await a.click("#setVoxel");
    await a.waitForFunction(() =>
      document
        .querySelector("#diskNote")
        .textContent.includes("headers verified"),
    );
    assert(
      await a.evaluate(() =>
        tomos.every((t) => localDensity(t)?.spacing[0] === 5.25),
      ),
    );
    await a.click("#startConfirm");
    await a.click("#galleryAll");
    await a.locator("#galleryGrid button").first().dblclick();
    await a.waitForSelector("#qualityMode");
    for (const i of [1, 0]) {
      await a.evaluate((i) => showXY(i), i);
      await a.waitForFunction(
        (i) =>
          browsing === i && !viewFrame && qualitySource.startsWith("Local"),
        i,
      );
    }
    assert(
      await a.evaluate(
        () => localDensity(tomos[0]).blocks[0] === window.firstBlock,
      ),
    );
    await a.evaluate(() => {
      trimOriginals(32 * 1024 ** 3);
    });
    assert.equal(await a.evaluate(() => originalStatus(tomos[1])), "Cached");
    await a.evaluate(() => showXY(1));
    await a.waitForFunction(() => !!localDensity(tomos[1]));
    assert.equal(
      await a.evaluate(() => localDensity(tomos[1]).spacing[0]),
      5.25,
    );
    await a.click("#goNavigate");
    await a.waitForFunction(() => currentTomo === tomos[1] && !switching);
    assert.equal(requests.length, 3);
    assert.deepEqual(errors, []);
    console.log(
      "PASS Start serial preloading, A-B-A identity, local re-decode, Navigate, three requests",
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
