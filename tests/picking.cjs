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
    page.setDefaultTimeout(6000);page.setDefaultNavigationTimeout(30000);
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
    p.on("pageerror", (e) => console.error(e.stack));
    await p.click("#modToggle");
    await p.click("#pickModes button:nth-child(2)");
    async function place(x, y, z, button = "left") {
      const [u, v] = await p.evaluate(
        ([x, y, z]) => {
          setSlice(2, z);
          const view = views[0],
            r = view.c.getBoundingClientRect(),
            q = modProject(view, [x, y, z]);
          return [r.x + q[0], r.y + q[1]];
        },
        [x, y, z],
      );
      await p.mouse.click(u, v, { button });
    }
    await place(18, 24, 10);
    assert(await p.evaluate(() => !!annDraft && !obj.items.length));
    await p.keyboard.press("Escape");
    assert(await p.evaluate(() => !annDraft && !obj.items.length));
    await p.click("#modSelect");
    await place(18, 24, 10, "middle");
    assert(await p.evaluate(() => !!annDraft));
    await place(22, 24, 17);
    assert(
      await p.evaluate(() =>
        [...document.querySelectorAll("#annThumbs canvas")].every(
          (c) =>
            c.getBoundingClientRect().right <
            document.querySelector("aside").getBoundingClientRect().right,
        ),
      ),
    );
    const rec = await p.evaluate(() => obj.records[0]);
    assert.equal(rec.head[2], 17);
    assert.equal(rec.tail[2], 10);
    assert.equal(await p.evaluate(() => obj.items[0][0][2]), 13.5);
    await p.click("#annFlip");
    assert.deepEqual(await p.evaluate(() => obj.records[0].head), rec.tail);
    await p.keyboard.press("Control+z");
    assert.deepEqual(await p.evaluate(() => obj.records[0]), rec);
    await p.keyboard.press("Control+y");
    assert.deepEqual(await p.evaluate(() => obj.records[0].tail), rec.head);
    await p.click("#pickModes button:nth-child(1)");
    await place(47, 24, 16);
    assert.equal(await p.evaluate(() => obj.items.length), 2);
    await p.evaluate(()=>Lab99.review(obj));
    await p.click("#lab99 [data-do=page]");
    await p.click("#lab99 [data-do=Accepted]");
    await p.click("#lab99 [data-do=close]");
    assert.equal(
      await p.evaluate(
        () => obj.records.filter((r) => r.qc === "Accepted").length,
      ),
      2,
    );
    await p.evaluate(() => validateModel(JSON.parse(nativeModel())));

    const [download] = await Promise.all([
      p.waitForEvent("download"),
      p.click("#annExport"),
    ]);
    const path = await download.path();
    const read = (name) =>
      require("node:child_process").execFileSync("unzip", [
        "-p",
        path,
        "Particles/" + name,
      ]);
    const pair = read("pairs.mod");
    assert.equal(pair.readInt32BE(424), 2);
    assert.equal(pair.readFloatBE(448), 10);
    assert.equal(read("centroid.mod").readFloatBE(448), 13.5);
    assert.equal(
      read("pairs_InitMOTL.csv").toString().trim().split("\n").length,
      2,
    );
    assert.equal(
      read("coordinates.csv").toString().trim().split("\n").length,
      3,
    );
    await p.click("#annToMask");
    assert(await p.evaluate(() => activeLayer.strokes.length > 0));
    await p.click("#modToggle");
    await p.evaluate(() => showTool("segmentPanel"));
    await p.click("#annConvert summary");
    await p.click("#labelCenters");
    await p.waitForSelector("#lab99 [data-do=centers]");
    p.once("dialog",d=>d.accept());
    await p.click("#lab99 [data-do=centers]");
    await p.click("#lab99 [data-do=close]");
    assert.equal(await p.evaluate(() => obj.items.length), 2);
    assert.deepEqual(errors, []);
    await p.click("#annSpatial summary");
    await p.click("#annMatch");
    assert.equal(await p.evaluate(() => modSelection.size), 2);
    console.log(
      "PASS particle placements, review, PEET bundle and mask roundtrip",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
