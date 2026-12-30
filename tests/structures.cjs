const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
function file(name, nx = 64, mask = false, offset = 0) {
  const data = Buffer.alloc(1024 + nx * 48 * 32 * 4);
  for (const [i, n] of [
    [0, mask ? 48 : nx],
    [1, mask ? nx : 48],
    [2, 32],
    [3, 2],
    [7, nx],
    [8, 48],
    [9, 32],
    [16, mask ? 2 : 1],
    [17, mask ? 1 : 2],
    [18, 3],
  ])
    data.writeInt32LE(n, 4 * i);
  for (const [i, n] of [
    [10, nx],
    [11, 48],
    [12, 32],
    [49, offset],
  ])
    data.writeFloatLE(n, 4 * i);
  for (let z = 0; z < 32; z++)
    for (let y = 0; y < 48; y++)
      for (let x = 0; x < nx; x++) {
        const signal =
          (x - 16) ** 2 + (y - 24) ** 2 + (z - 16) ** 2 < 90 ||
          (x - 48) ** 2 + (y - 24) ** 2 + (z - 16) ** 2 < 90;
        data.writeFloatLE(
          mask ? (x < 32 ? 2 : 0) : signal ? -3 : 1,
          1024 + 4 * ((mask ? y + 48 * x : x + nx * y) + nx * 48 * z),
        );
      }
  return { name, buffer: data, mimeType: "application/octet-stream" };
}
(async () => {
  const browser = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1500, height: 900 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") console.log(m.text().slice(0, 300));
    });
    page.setDefaultTimeout(6000);
    page.setDefaultNavigationTimeout(30000);
    await page.goto(
      process.env.TOMO_PAGE ||
        require("url").pathToFileURL(process.cwd() + "/outputs/TomoSpace.html")
          .href,
    );
    await page.click("#resume");
    await page.waitForSelector("#resume", { state: "detached" });
    await page.setInputFiles("#file", file("spheres.mrc"));
    await require("./open-gallery.js")(page);
    await page.waitForFunction(() => volume?.name === "spheres.mrc");
    const p = page;
    await p.click("#segmentPanel>summary");
    await p.click("#segNew");
    await p.selectOption("#segExtent", "Ball");
    await p.fill("#segRadius", "3");
    const xy = await p.evaluate(() => {
      const v = views[0],
        r = v.c.getBoundingClientRect(),
        q = modProject(v, [16, 24, 16]);
      return [r.x + q[0], r.y + q[1]];
    });
    await p.mouse.click(...xy);
    const n = () =>
      p.evaluate(() =>
        selectionGrid([0, 0, 0], D, D).reduce((n, x) => n + x, 0),
      );
    const before = await n();
    assert(before > 40);
    await p.click("#annRefine summary");
    await p.click("#annRun");
    await p.waitForSelector("#segAccept");
    assert((await n()) > before);
    await p.click("#segCancel");
    assert.equal(await n(), before);
    await p.click("#annRun");
    await p.click("#segAccept");
    await p.click("#segUndo");
    assert.equal(await n(), before);
    await p.keyboard.press("Control+y");
    assert((await n()) > before);
    await p.click("#modToggle");
    await p.selectOption("#modType", { label: "Filament" });
    await p.evaluate(() => {
      obj.items = [
        [
          [10, 10, 3],
          [20, 11, 4],
          [30, 14, 8],
        ],
      ];
      resetNames(obj);
      modChoose(obj, 0);
    });
    await p.click("#annSmooth");
    await p.click("#annReverse");
    await p.click("#annTubeMask");
    assert(await p.evaluate(() => activeLayer.strokes.length > 0));
    await p.fill("#annStep", "0.3");
    await p.click("#standaloneSampling > summary");
    await p.click("#annSample");
    assert(
      await p.evaluate(() => obj.items.length > 3 && !!obj.records[0].tangent),
    );
    await p.click("#modNew");
    await p.selectOption("#modType", { label: "Membrane" });
    await p.evaluate(() => {
      obj.items = [10, 20].map((z) => [
        [8, 8, z],
        [24, 8, z],
        [24, 24, z],
        [8, 24, z],
      ]);
      resetNames(obj);
      modChoose(obj, 0);
    });
    await p.click("#annFill");
    assert.equal(await p.evaluate(() => activeLayer.strokes.length), 2);
    const [meshFile] = await Promise.all([
      p.waitForEvent("download"),
      p.click("#annMesh"),
    ]);
    const mesh = require("node:child_process")
      .execFileSync("unzip", ["-p", await meshFile.path(), "Model/loft.obj"])
      .toString();
    assert.equal(mesh.split("\n").filter((s) => s.startsWith("f ")).length, 8);
    await p.click("#modNew");
    await p.evaluate(() => {
      placeParticle([12, 12, 15]);
    });
    await p.click("#annSpatial summary");
    await p.selectOption("#annRef", "m2");
    await p.fill("#annSpan", "1");
    await p.click("#annNormal");
    await p.click("#annUseNormal");
    assert.equal(
      await p.evaluate(() => obj.records[0].axisSource),
      "loft normal",
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS ball brush, refine, undo/redo, curve samples, tube, contours and OBJ",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
