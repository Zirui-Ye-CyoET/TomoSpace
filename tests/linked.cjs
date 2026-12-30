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
    await page.goto(
      process.env.TOMO_PAGE ||
        require("url").pathToFileURL(process.cwd() + "/outputs/TomoSpace.html")
          .href,
    );
    await page.click("#resume");
    await page.waitForSelector("#resume", { state: "detached" });
    await page.setInputFiles("#file", file("spheres.mrc"));
    await page.waitForSelector("#galleryGrid:visible");
    await page.setInputFiles("#file", file("other.mrc"));
    await page.waitForFunction(
      () => tomos.length === 2 && tomos.every((t) => t.cover),
    );
    await require("./open-gallery.js")(page);
    await page.waitForFunction(() => !!volume);
    const p = page;
    p.on("pageerror", (e) => console.error(e.stack));
    await p.click("#modToggle");
    await p.selectOption("#modType", { label: "Filament" });
    await p.click("#linkFiber");
    const rect = await p.locator("#lp3").boundingBox();
    await p.mouse.move(rect.x + 120, rect.y + 120);
    await p.mouse.down();
    await p.mouse.move(rect.x + 155, rect.y + 140, { steps: 3 });
    await p.mouse.up();
    await p.click("#lpReset");
    const click = async (sel, x, y) => {
      const b = await p.locator(sel).boundingBox();
      await p.mouse.click(
        b.x + (b.width * (x + 0.5)) / 96,
        b.y + (b.height * (y + 0.5)) / 96,
      );
    };
    await click("#lp3", 32, 48);
    await click("#lp2", 54, 48);
    await p.click("#lpUndo");
    assert(await p.isDisabled("#lpFinish"));
    await click("#lp2", 54, 48);
    await p.click("#lpNext");
    await click("#lp2", 54, 50);
    await p.fill("#lpEnd", "18");
    await p.locator("#lpEnd").blur();
    await p.click("#lpReverse");
    await p.click("#lpFinish");
    assert.deepEqual(await p.evaluate(() => obj.items[0]), [
      [28, 22, 18],
      [22, 24, 16],
      [16, 24, 16],
    ]);
    assert(
      await p.evaluate(
        () =>
          JSON.stringify(
            validateModel(JSON.parse(nativeModel(false))).objects.find(
              (o) => o.type === 1,
            ).items,
          ) === JSON.stringify(obj.items),
      ),
    );
    await p.click("#linkFiber");
    await p.click("#lpClose");
    assert.equal(await p.evaluate(() => obj.items.length), 1);
    await p.click("#annReverse");
    assert.equal(await p.evaluate(() => obj.items[0][0][0]), 16);
    await p.fill("#annStep", "0.2");
    await p.click("#standaloneSampling > summary");
    await p.click("#annSample");
    assert(
      await p.evaluate(() => {
        document.querySelector("#relTangent").checked = true;
        return relPose(obj.records[0], obj.items[0][0]).frame[2][0] === 1;
      }),
    );
    await p.click("#modNew");
    await p.click("#linkAxis");
    await click("#lp2", 54, 48);
    await p.click("#lpFinish");
    assert(
      await p.evaluate(
        () => obj.records[0].head[0] - obj.records[0].tail[0] === 12,
      ),
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS linked projection, XY, slope, polarity and particle axis",
    );
  } finally {
    await browser.close();
  }
})();
