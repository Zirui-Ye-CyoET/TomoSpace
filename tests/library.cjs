const { chromium } = require("playwright"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path"),
  { spawn } = require("node:child_process");
(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "TS library ")),
    files = [];
  fs.mkdirSync(path.join(root, "outputs"));
  fs.copyFileSync(
    "outputs/TomoSpace.html",
    path.join(root, "outputs", "TomoSpace.html"),
  );
  for (let j = 0; j < 3; j++) {
    const file = Buffer.alloc(1024 + 64 * 48 * 30);
    for (const [i, n] of [
      [0, 64],
      [1, 48],
      [2, 30],
      [7, 64],
      [8, 48],
      [9, 30],
      [16, 1],
      [17, 2],
      [18, 3],
    ])
      file.writeInt32LE(n, 4 * i);
    for (const [i, n] of [
      [10, 128],
      [11, 96],
      [12, 60],
    ])
      file.writeFloatLE(n, 4 * i);
    for (let z = 0; z < 30; z++)
      file.fill(
        (z < 8 ? 1 : z < 21 ? 5 : 9) + j,
        1024 + 64 * 48 * z,
        1024 + 64 * 48 * (z + 1),
      );
    const dir = path.join(root, j === 2 ? "20261211" : "20261104", String(j));
    fs.mkdirSync(dir, { recursive: true });
    files.push(path.join(dir, "same.mrc"));
    fs.writeFileSync(files[j], file);
  }
  const original = fs.readFileSync(files[0]);
  const proc = spawn(process.env.TOMO_LAUNCHER || "./tomospace",
    ["--classic","--no-browser", "--workspace", root, ...files], {env: {...process.env, HOME:root}});
  const browser = await chromium.launch({ channel: "msedge" });
  const page = await browser.newPage({
    viewport: { width: 1480, height: 860 },
  });
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e);
  });
  page.setDefaultTimeout(18000);
  try {
    const lines = require("node:readline").createInterface({input:proc.stdout});
    let entry;
    for await (const line of lines) {
      if (line.startsWith("http://127.0.0.1:")) { entry=line; break; }
    }
    assert.ok(entry);
    assert.equal((await page.request.get(new URL(entry).origin)).status(),404);
    await page.goto(entry);await page.click("#resume");await page.waitForSelector("#resume",{state:"detached"});
    const ready = () =>
      page.waitForFunction(
        () => !warming && tomos.length === 3 && tomos.every((t) => t.stack),
      );
    await ready();
    const el = (s) => page.locator(s),
      click = (s) => el(s).click(),
      fill = (s, t) => el(s).fill(t);
    await page.evaluate(()=>{if(!gallery.open)showGallery();openStart()})
    await el("#startRows button").first().click();
    const written = () =>
      page.waitForFunction(
        () =>
          !applyingStart &&
          document
            .querySelector("#diskNote")
            .textContent.startsWith("1 headers verified"),
      );
    await fill("#setupX", "3.25");
    page.once("dialog",d=>d.accept())
    await click("#setVoxel");
    await written();
    const changed = fs.readFileSync(files[0]);
    assert.equal(changed.readFloatLE(40), 208);
    assert.deepEqual(changed.subarray(52), original.subarray(52));
    assert.deepEqual(changed.subarray(0, 40), original.subarray(0, 40));
    page.once("dialog",d=>d.accept())
    await click("#restoreVoxel");
    await written();
    assert.deepEqual(fs.readFileSync(files[0]), original);
    await click("#startConfirm");
    await click('[data-route=library]');
    await el("#libRows tr").first().waitFor();
    assert.equal(await el("#libRows tr").count(), 3);
    await fill("#libName", "Virus");
    await fill("#libDay", "2026-11-04");
    await click("#libAll");
    await click("#libMove");
    await page.waitForFunction(() =>
      document.querySelector("#libNote").textContent.includes("Updated"),
    );
    const folder = path.join(root, "Library", "Virus", "20261104");
    assert.equal(fs.readdirSync(folder).length, 3);
    await page.getByRole("button",{name:/Edit tags/}).click()
    await fill("#libTags", "microtubule, ribosome");
    await click("#libTagAdd");
    await page.waitForFunction(() =>
      document.querySelector("#libNote").textContent.includes("Tagged 3"),
    );
    await click("#libAll");
    await el("#libRows input").first().click();
    await page.getByRole("button",{name:/Edit tags/}).click()
    await fill("#libTags", "mitochondria");
    await click("#libTagAdd");
    await page.waitForFunction(() =>
      document.querySelector("#libNote").textContent.includes("Tagged 1"),
    );
    await fill("#libFilter", "MICROTUBULE, mitochondria");
    assert.equal(await el("#libRows tr").count(), 1);
    await el("#libLogic").selectOption("some");
    assert.equal(await el("#libRows tr").count(), 3);
    await el("#libLogic").selectOption("every");
    await click("#libView");
    await page.waitForFunction(() => browsing >= 0 && !!reviewNow().slab);
    assert.deepEqual(await page.evaluate(() => reviewNow().slab.cuts), [6, 23]);
    await page.evaluate(() => {
      document.querySelector("#rvSlab").open = true;
    });
    await fill("#rvAfter", "30");
    await el("#rvAfter").blur();
    assert.deepEqual(await page.evaluate(() => reviewNow().slab.cuts), [6, 25]);
    await click("#qcFields [value=Keep]");
    await click("#qcFields [value=Good]");
    await click("#qcFields [value=Satisfactory]");
    await click('#qcFields [value="Not visible"]');
    await click("#rvSave");
    await page.waitForFunction(
      () =>
        !projectBusy &&
        document.querySelector("#projectReceipt").textContent.startsWith("Saved"),
    );
    await click('[data-route=library]');
    await click("#libClear");
    for (const [k, v] of Object.entries({
      decision: "Keep",
      thicknessRating: "Good",
      quality: "Satisfactory",
      ice: "Not visible",
    }))
      await el("#libQC [data-q=" + k + "]").selectOption(v);
    assert.equal(await el("#libRows tr").count(), 1);
    if (process.env.CAPTURE) await page.screenshot({ path: "../lib.png" });
    await page.getByRole("button",{name:/Import \/ export/}).click()
    const [dl] = await Promise.all([
      page.waitForEvent("download"),
      click("#libCsv"),
    ]);
    assert(fs.readFileSync(await dl.path(), "utf8").includes("mitochondria"));
    const folderP = path.join(root, "Project");
    const tsp = path.join(
      folderP,
      fs.readdirSync(folderP).find((n) => n.endsWith(".tsp")),
    );
    await page.waitForFunction(()=>!warming)
    await page.waitForLoadState("networkidle")
    let inputs = 0;
    page.on("request", (req) => {
      if (new URL(req.url()).pathname.startsWith("/input/")) inputs++;
    });
    await page.setInputFiles("#libTspFile", tsp);
    await page.waitForFunction(() => libSnapshot);
    await fill("#libFilter", "microtubule, mitochondria");
    assert.equal(await el("#libRows tr").count(), 1);
    assert.equal(await el("#libView").isDisabled(), true);
    assert.equal(inputs, 0);
    assert.match(await el("#libRows").textContent(), /Keep/);
    await click("#libRefresh");
    await page.reload();await page.click("#resume");await page.waitForSelector("#resume",{state:"detached"});
    await ready();
    await click('[data-route=library]');
    await fill("#libFilter", "microtubule, mitochondria");
    assert.equal(await el("#libRows tr").count(), 1);
    assert.match(await el("#libRows").textContent(), /Keep/);
    await click("#libClose");
    // Change CELLA after saving. Project resolution must still verify the density.
    await page.evaluate(()=>{if(!gallery.open)showGallery();openStart()})
    await el("#startRows button").first().click()
    await fill("#setupX","4.5")
    page.once("dialog",d=>d.accept())
    await click("#setVoxel")
    await written()
    await page.evaluate(() => closeGallery());
    await page.evaluate(name=>readProject(()=>projectRequest("open",name)),path.basename(tsp))
    assert.equal(await page.evaluate(()=>tomos[0].recalibrated),true)
    assert.deepEqual(await page.evaluate(() => slabMargin), [15, 30]);
    assert.equal(
      await page.evaluate(
        () =>
          tomos.filter(
            (t) => t.tags?.includes("mitochondria") && t.review?.decision === "Keep",
          ).length,
      ),
      1,
    );
    assert.deepEqual(errors, []);
    console.log(
      "Header commit + rollback, catalog, same names, tags AND/OR, margins, QC, CSV and reload passed",
    );
  } catch (e) {
    console.error(
      await page.evaluate(() => [
        document.querySelector("#libNote")?.textContent,
        document.querySelector("#diskNote")?.textContent,
        document.querySelector("#rvStatus")?.textContent,
        document.querySelector("#status")?.textContent,
      ]),
    );
    await page.screenshot({ path: "../liberr.png" });
    throw e;
  } finally {
    proc.kill();
    await browser.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
})();
