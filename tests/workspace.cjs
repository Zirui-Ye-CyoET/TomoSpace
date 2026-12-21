const fs = require("fs"),
  path = require("path"),
  { spawn, execFileSync } = require("child_process"),
  { chromium } = require("playwright"),
  assert = require("assert/strict");
(async () => {
  const temp = fs.mkdtempSync(path.join(process.cwd(), "personal-")),
    home = temp + "/Home",
    dir = home + "/TomoSpace",
    data = temp + "/Data",
    env = { ...process.env, HOME: home };
  let browser, server;
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.mkdirSync(data + "/Virus 20261104", { recursive: true });
    execFileSync("tar", ["xzf", process.env.TS_TAR, "-C", dir]);
    const original = Buffer.alloc(1024 + 4 * 32 * 24 * 16);
    [32, 24, 16, 2].forEach((x, i) => original.writeInt32LE(x, i * 4));
    for (const file of ["a-bin4.mrc", "b-bin4.MRC", "c.map"])
      fs.writeFileSync(data + "/Virus 20261104/" + file, original);
    fs.writeFileSync(temp + "/outside.mrc", original);
    fs.symlinkSync(temp + "/outside.mrc", data + "/outside.mrc");
    execFileSync("bash", ["setup.sh", data], { cwd: dir, env });
    async function start() {
      server = spawn("bash", ["TomoSpace/start.sh", "0", "--slices"], {
        cwd: home,
        env,
        stdio: ["ignore", "pipe", "inherit"],
      });
      for await (const line of require("readline").createInterface({
        input: server.stdout,
      }))
        if (line.startsWith("http")) return line;
      throw Error("Failed to start");
    }
    browser = await chromium.launch({
      executablePath: "/usr/bin/chromium",
      args: ["--disable-gpu"],
    });
    const page = await browser.newPage({
      viewport: { width: 1366, height: 768 },
    });
    page.setDefaultTimeout(4500);
    const errors = [];
    page.on("pageerror", (e) => {
      console.error(e);
      errors.push(e.message);
    });
    await page.goto(await start());await page.click("#resume");await page.waitForSelector("#resume",{state:"detached"});
    await page.waitForFunction(() =>
      document.querySelector("#msg").textContent.includes("build your Library"),
    );
    for (const [id, folder] of [
      ["browse", ".."],
      ["browse", "/"],
      ["import", "outside.mrc"],
      ["import", "../outside.mrc"],
    ]) {
      assert.equal(
        await page.evaluate(
          async ([id, path]) => {
            try {
              await call(id, { root: 0, folder: path, files: [path] });
              return false;
            } catch {
              return true;
            }
          },
          [id, folder],
        ),
        true,
      );
    }
    async function pickBatch(project) {
      await page.click("#openPick");
      if (project === "Virus")
        await page.locator("#files button").first().click();
      await page.waitForFunction(() => entries.length === 3);
      await page.fill("#pattern", "bin4");
      await page.click("#allFiles");
      await page.fill("#project", project);
      await page.fill("#day", "2026-11-04");
      await page.click("#add");
      await page.waitForFunction(() => !pick.open && !!frame);
    }
    await pickBatch("Virus");
    assert.equal(await page.locator("#list button").count(), 2);
    await page.fill("#tags", "mitochondria,microtubule");
    await page.selectOption("#decision", "Keep");
    await page.click("#commit");
    await page.waitForFunction(() => !dirty.size);
    await pickBatch("Wrong group");
    assert.equal(await page.locator("#list button").count(), 2);
    assert.equal(await page.inputValue("#byProject"), "Virus");
    const folder = dir + "/Library/Virus/20261104";
    assert.equal(
      fs
        .readdirSync(folder)
        .filter((f) => fs.lstatSync(folder + "/" + f).isSymbolicLink()).length,
      2,
    );
    await page.click("#next");
    await page.waitForFunction(() => row.name === "b-bin4.MRC" && frame);
    await page.waitForFunction(() => row.id === cfg.recent);
    await page.evaluate(()=>move(4));
    await page.waitForFunction(()=>frame?.pos===4);
    await page.waitForTimeout(1100);
    assert.equal(await page.evaluate(async()=> (await (await request("/library/list",{lazy:true})).json()).find(r=>r.id===row.id)?.position?.xyz[2]),4);
    const latest = await page.evaluate(() => row.id);
    for (
      let t = 0;
      t < 40 &&
      (!fs.existsSync(dir + "/.last-volume") ||
        fs.readFileSync(dir + "/.last-volume", "ascii") !== latest);
      t++
    )
      await page.waitForTimeout(50);
    await page.goto("about:blank");
    server.kill();
    await page.goto(await start());await page.click("#resume");await page.waitForSelector("#resume",{state:"detached"});
    await page.waitForFunction(() => !!frame);
    assert.equal(await page.evaluate(() => row.id), latest);
    assert.equal(await page.evaluate(()=>frame.pos),4);
    await page.selectOption("#byProject", "Virus");
    await page.selectOption("#byDate", "20261104");
    await page.fill("#filter", "microtubule,mitochondria");
    assert.equal(await page.locator("#list button").count(), 1);
    await page.locator("#list button").first().click();
    assert.equal(await page.inputValue("#decision"), "Keep");
    assert.deepEqual(
      fs.readFileSync(data + "/Virus 20261104/a-bin4.mrc"),
      original,
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS workspace setup, blocked root escape, browser import, linking, dedup, saved QC and tags, restart + group filters",
    );
  } finally {
    server?.kill();
    await browser?.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
})();
