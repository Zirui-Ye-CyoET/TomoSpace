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
  const n = 11,
    nz = 320,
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
    await a.click("#galleryAdd");
    await p.waitForSelector("#files label");
    await p.click("#allFiles");
    await p.click("#add");
    await a.waitForFunction(() => tomos.length === 11 && warming);
    await a.click("#startAll");
    await a.fill("#setupX", "5.25");
    const start = Date.now();
    await a.click("#setVoxel");
    await a
      .waitForFunction(
        () =>
          document
            .querySelector("#diskNote")
            .textContent.includes("headers verified"),
        null,
        { timeout: 9000 },
      )
      .catch(async (e) => {
        console.log(await a.textContent("#diskNote"));
        throw e;
      });
    assert.match(await a.textContent("#diskNote"), /^11 headers verified/);
    assert(held);
    console.log("headers before preview release", Date.now() - start, "ms");
    release();
    await a.waitForFunction(() => !warming);
    console.log("import response bytes", bytes, "source", size * n);
    assert(bytes < 5e6);
    console.log(
      await a.evaluate(() =>
        tomos.map((t, i) =>
          t.stack?.remote ? t.cover.spacing[0] : gridXY.children[i].title,
        ),
      ),
    );
    assert(
      await a.evaluate(() =>
        tomos.every(
          (t) =>
            t.stack?.remote && !t.stack.data && t.cover.spacing[0] === 5.25,
        ),
      ),
    );
    await a.evaluate(()=>document.querySelector("#autoOriginal").checked=false);
    await a.click("#startConfirm");
    await a.locator("#galleryGrid button").first().dblclick();
    await a.waitForFunction(() =>
      document.querySelector("#galleryPlane").textContent.includes("Stream"),
    );
    console.log("first View bytes cumulative", bytes);
    await a.evaluate(() => {
      chooseView(4);
      reviewNow().pose.angles = [0, 6, 4];
    });
    await a.waitForFunction(
      () =>
        document
          .querySelector("#galleryPlane")
          .textContent.includes("Slicer") &&
        document.querySelector("#galleryPlane").textContent.includes("Stream"),
    );
    await a.click("#goNavigate");
    await a.waitForFunction(
      () =>
        document.querySelectorAll("#fastNav canvas").length === 3 &&
        Array.from(document.querySelectorAll("#fastNav canvas")).every(
          (c) => c.width === 1024,
        ),
    );
    await a.click("#fastLevel");
    await a.waitForSelector("#lvApply:enabled");
    await a.click("#lvClose");
    await a.click("#fastExit");
    console.log("including Navigate", bytes);
    assert.equal(full, 0);
    assert(bytes < 16e6);
    await a.evaluate(() => fingerprint(tomos[0]));
    assert.equal(full, 0);
    assert(bytes < 16.1e6);
    console.log("including first fingerprint", bytes);
    assert.deepEqual(errors, []);
    console.log("PASS sparse 11 x 1.25 GiB");
  } finally {
    server.kill();
    await b.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
