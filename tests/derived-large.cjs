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
    nz = 513,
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
    let full = 0;
    p.on("response", (r) => {
      if (/^\/input\/\d+$/.test(new URL(r.url()).pathname)) full++;
    });
    await a.uncheck("#startPreload");
    await a.click("#galleryAdd");
    await p.waitForSelector("#files label");
    await p.click("#allFiles");
    await p.click("#add");
    await a.waitForFunction(
      () => tomos.length === 1 && !warming && tomos[0].stack,
    );
    await a.click("#startConfirm");
    const out = path.join(home, "Performance", "Volume", "Derived");
    fs.mkdirSync(out, { recursive: true });
    const file = path.join(out, "test_leveled.mrc"),
      orig = path.join(root, "0.mrc");
    const fd = fs.openSync(file, "wx");
    fs.writeSync(fd, header);
    fs.ftruncateSync(fd, size);
    fs.closeSync(fd);
    const identity = (f) => {
      const s = fs.statSync(f, { bigint: true });
      return [s.dev, s.ino, s.size, s.mtimeNs].join(":");
    };
    const matrix = [
      [1, 0, 0, 0],
      [0, 1, 0, 0],
      [0, 0, 1, 0],
      [0, 0, 0, 1],
    ];
    const transform = file.replace(".mrc", ".transform.json");
    fs.writeFileSync(
      transform,
      JSON.stringify({
        version: identity(orig),
        source: orig,
        originalShape: [1024, 1024, nz],
        outputVersion: identity(file),
        output: path.basename(file),
        settings: { angles: [0, 0], margin: 15 },
        shape: [1024, 1024, nz],
        forward: matrix,
        inverse: matrix,
      }),
    );
    await a.evaluate(
      ([path, transform]) => {
        tomos[0].leveling = { files: [{ path, transform }] };
        showGallery();
      },
      [file, transform],
    );
    await a.locator(".versionPicker").selectOption("test_leveled.mrc");
    await a
      .waitForFunction(() => tomos[0].variant && !warming, null, {
        timeout: 10000,
      })
      .catch(async (e) => {
        console.log(await a.textContent("#galleryTotal"));
        throw e;
      });
    await a.waitForTimeout(500);
    assert(!/Ready/.test(await a.textContent("#galleryGrid .progress")));
    await a.click("#compareBtn");
    await a
      .waitForFunction(
        () =>
          document
            .querySelectorAll("#compare81 output")[1]
            .textContent.includes("Original grid"),
        null,
        { timeout: 15000 },
      )
      .catch(async (e) => {
        console.log(await a.locator("#compare81 output").allTextContents());
        throw e;
      });
    await a.click("#compare81 .deskTitle>button");
    await a.locator("#galleryGrid button").first().dblclick();
    await a.waitForFunction(() => browsing === 0 && !!tomos[0].stack.data);
    assert.equal(full, 0);
    assert.deepEqual(errors, []);
    console.log(
      "PASS >2 GiB sparse derived, preview state, affine compare and View with zero full transfers",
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
