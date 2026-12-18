import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
const failed = [];
for (const file of readdirSync("tests")
  .filter((n) => n.endsWith(".cjs"))
  .sort()) {
  console.log(file);
  const result = spawnSync(
    process.execPath,
    ["-r", "./scripts/browser.cjs", "tests/" + file],
    { stdio: "inherit" },
  );
  if (result.status !== 0) failed.push(file);
}
if (failed.length) {
  console.error("Failed:", failed);
  process.exitCode = 1;
}
