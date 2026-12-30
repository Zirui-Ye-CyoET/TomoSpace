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
    page.setDefaultTimeout(18000);
    await page.goto(
      process.env.TOMO_PAGE ||
        require("url").pathToFileURL(process.cwd() + "/outputs/TomoSpace.html")
          .href,
    );
    const p = page;
    p.on("pageerror", (e) => console.error(e.stack));
    await p.click("#resume");
    await p.setInputFiles("#file", [file("Ts_001.mrc"), file("Ts_002.mrc")]);
    await p.waitForFunction(
      () => tomos.length === 2 && tomos.every((t) => t.stack),
    );
    await p.click("#tsTabStart");await p.hover("#taskToggle");await p.waitForSelector("#jobPopover");await p.click("#taskToggle");await p.mouse.move(5,5);await p.waitForSelector("#jobPopover");await p.click("#taskToggle");console.log("PASS tasks hover and pin")
    await p.click("#startHead span:nth-child(2)");
    await p.click("#startHead span:nth-child(2)");
    assert.equal(
      await p.evaluate(() => orderedRows($("#startRows"))[0].name),
      "Ts_002.mrc",
    );
    await p.click("#tsTabGallery");
    await p.selectOption("#coverMode", "Auto best slice");
    await p.waitForFunction(() => gridXY.children[0].previewZ != null);
    await p.click("#galleryAll");
    await p.getByText("Batch QC", { exact: true }).first().click();
    await p.locator("#batch81 select").first().selectOption("3");
    await p.click("#batch81>button");
    assert(
      await p.evaluate(() =>
        tomos.every((t) => t.review.thicknessRating === "Good"),
      ),
    );
    await p.click("#undoBatch");
    assert(
      await p.evaluate(() => tomos.every((t) => !t.review.thicknessRating)),
    );
    await p.hover("#taskToggle");
    await p.waitForSelector("#jobPopover");
    await p.click("#taskToggle");
    await p.mouse.move(5, 5);
    await p.waitForSelector("#jobPopover");
    await p.click("#taskToggle");
    const picker = p.waitForEvent("filechooser");
    await p.click("#galleryAux");
    await (
      await picker
    ).setFiles([file("ts_001_score.mrc"), file("ts_001_mask.mrc", 64, true)]);
    await p.waitForSelector("#aux81");
    assert.deepEqual(
      await p.evaluate(() =>
        [...document.querySelectorAll("#auxRows select")].map(
          (s) => s.selectedIndex,
        ),
      ),
      [0, 1, 1, 1],
    );
    await p.click("#aux81 .line button");
    await p.waitForFunction(() => tomos[0].auxiliary?.length === 2);
    await p.click("#tsBtnCompare");
    await p.selectOption("#cmpCount", "3");
    await p.waitForFunction(() =>
      [...document.querySelectorAll("#compare81 output")].every((x) =>
        x.textContent.includes("Z "),
      ),
    );
    await p.click("#compare81 .deskTitle>button");
    await p.click("#galleryAll");
    await p.click("#tsTabView");
    await p.click("#rapidQC");
    for (const k of ["Tab", "z", "Tab", "x", "Tab", "c", "Tab", "c"])
      await p.keyboard.press(k);
    console.log(await p.evaluate(() => qcChoices.map(([k]) => reviewNow()[k])));
    assert.deepEqual(
      await p.evaluate(() => qcChoices.map(([k]) => reviewNow()[k])),
      ["Bad", "Marginal", "Not visible", "Keep"],
    );
    await p.keyboard.press("Control+z");
    assert(await p.evaluate(() => !reviewNow().decision));
    await p.keyboard.press("b");
    assert.equal(await p.evaluate(() => reviewNow().marks.length), 1);
    await p.keyboard.press("2");
    assert.equal(await p.evaluate(() => browsing), 1);
    await p.keyboard.press("1");
    await p.click("#tsTabNavigate");
    await p.waitForFunction(() => !!volume && !switching);
    await p.click("#modToggle");
    await p.evaluate(() => {
      for (const x of [12, 32, 52]) {
        obj.paired = true;
        placeParticle([x, 24, 10]);
        placeParticle([x, 24, 20]);
      }
      modUpdate();
    });
    await p.click("#modelParticles");
    await p.waitForSelector("#particles81");
    const overview = p.locator("#particles81 canvas").last();
    const bounds = await overview.boundingBox();
    const point = await p.evaluate(() => {
      const [w, h] = [
        document.querySelector("#particles81 canvas").clientWidth,
        document.querySelector("#particles81 canvas").clientHeight,
      ];
      const [lo, hi] = viewBox();
      return Runtime.camera(
        { pan: [0, 0] },
        w,
        h,
        lo,
        hi,
        [1, 1, 1],
        angle,
        elevation,
      ).proj(obj.items[1][0].map((v) => v + 0.5));
    });
    await p.mouse.click(bounds.x + point[0], bounds.y + point[1]);
    await p.waitForFunction(() =>
      document
        .querySelector("#particles81 output")
        .textContent.includes("1 selected"),
    );
    await p.keyboard.press("Control+ArrowRight");
    await p.waitForFunction(
      () => document.getElementById("particlePlane").value === "0",
    );
    const left = await p.locator("#particles81 canvas").first().boundingBox();
    await p.keyboard.down("Control");
    await p.mouse.click(
      left.x +
        left.width / 2 -
        19.5 * Math.min(left.width / 64, left.height / 48),
      left.y + left.height / 2,
    );
    await p.keyboard.up("Control");
    await p.waitForFunction(() =>
      document
        .querySelector("#particles81 output")
        .textContent.includes("2 selected"),
    );
    const canvas = p.locator("#particles81 canvas").last(),
      r = await canvas.boundingBox();
    await p.selectOption("#particleGesture",{index:1});
    await p.mouse.move(r.x + 3, r.y + 3);
    await p.mouse.down();
    await p.mouse.move(r.x + r.width - 2, r.y + r.height - 2);
    await p.mouse.up();
    console.log(
      r,
      await p.evaluate(() => [
        obj.items.length,
        document.querySelector("#particles81 output").textContent,
        document.querySelector("#particles81 canvas").width,
      ]),
    );
    await p.waitForFunction(() =>
      document
        .querySelector("#particles81 output")
        .textContent.includes("3 selected"),
    );
    await p.keyboard.press("Delete");
    assert.equal(await p.evaluate(() => obj.items.length), 0);
    await p.keyboard.press("Control+z");
    assert.equal(await p.evaluate(() => obj.items.length), 3);
    await p.click("#particles81 .deskTitle>button");
    await p.click("#tsTabView");
    await p.click("#tsTabNavigate");
    await p.waitForFunction(() => !gallery.open);
    assert.deepEqual(errors, []);
    console.log(
      "PASS tasks, score/mask, linked compare, Rapid QC, particles and last Navigate",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
