const { chromium } = require("playwright"),
  fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const { spawn, execFileSync } = require("node:child_process");
const { createInterface } = require("node:readline");
(async () => {
  const home = fs.mkdtempSync(
      path.join(require("node:os").tmpdir(), "Tomo CLI "),
    ),
    cwd = path.join(home, "data set"),
    env = { ...process.env, HOME: home, SSH_CONNECTION: "test" };
  const run = (cmd, args) =>
    execFileSync(cmd, args, { cwd, env, encoding: "utf8" });
  let server, browser;
  try {
    fs.mkdirSync(cwd);
    run("tar", ["xzf", process.env.TS_TAR, "-C", home]);
    run("bash", [home + "/install-cli.sh", cwd]);
    const cli = home + "/.local/bin/tomospace";
    for (const [i, name] of ["a test.mrc", "b.mrc"].entries())
      fs.copyFileSync("Demo/Phantom-" + (i + 1) + ".mrc", path.join(cwd, name));
    server = spawn(cli, ["--bridge", "--port", "0"], {
      cwd,
      env,
      stdio: ["ignore", "pipe", "inherit"],
    });
    const lines = createInterface({ input: server.stdout })[
      Symbol.asyncIterator
    ]();
    async function next(prefix) {
      for (;;) {
        const { done, value } = await lines.next();
        if (done) throw Error("bridge exited");
        if (value.startsWith(prefix)) return value;
      }
    }
    await next("TomoSpace ready");
    browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
    const errors = [];
    async function open(args) {
      const page = await browser.newPage({
        viewport: { width: 1400, height: 860 },
      });
      page.on("pageerror", (e) => {
        errors.push(e.message);
        console.log(e.message);
      });
      page.setDefaultTimeout(14000);
      run(cli, args);
      const url = await next("http:");
      assert.match(
        url,
        /^http:\/\/127\.0\.0\.1:\d+\/\?session=[A-Za-z0-9_-]+&launch=[a-f0-9]{32}$/,
      );
      await page.goto(url);
      return page;
    }
    async function full(page) {
      try {
        await page.waitForFunction(
          () => analysisReady && document.body.classList.contains("direct"),
        );
      } catch (e) {
        console.log(await page.textContent("#save"));
        throw e;
      }
      assert.equal((await page.locator("#analysis").boundingBox()).y, 0);
      return page.frames().find((f) => f.url().endsWith("&full=1"));
    }
    const p = await open([]);
    const a = await full(p);
    await a.waitForSelector("#startEmpty:visible");
    await a.click("#galleryAdd");
    await p.waitForSelector("#files label");
    await p.click("#closePick");
    await p.close();
    const q = await open(["*.mrc"]);
    const f = await full(q);
    await f.waitForFunction(
      () => currentTomo?.name === "a test.mrc" && !switching,
    );
    assert.equal(await f.evaluate(() => tomos.length), 2);
    assert.equal(await f.isVisible("#gallery"), false);
    await f.click("#tomoNext");
    await f.waitForFunction(() => currentTomo?.name === "b.mrc" && !switching);
    await f.click("#modToggle");
    assert(await f.isVisible("#relPanel"));
    await f.click("#modToggle");
    await q.close();
    const r = await open(["--slices", "a test.mrc"]);
    await r.waitForFunction(() => frame && row.name === "a test.mrc");
    assert(!(await r.isVisible("#analysis")));
    assert.deepEqual(errors, []);
    console.log(
      "PASS private CLI, Start, server picker, wildcard, Navigate, RELION, next, slices",
    );
  } finally {
    server?.kill();
    await browser?.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
