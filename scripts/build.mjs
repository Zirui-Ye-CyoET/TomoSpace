import { build } from "vite";
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { Script } from "node:vm";
const read = (p) => readFileSync("src/" + p, "utf8");
const files = (d) =>
  readdirSync("src/" + d)
    .sort()
    .filter((n) => !n.startsWith("."));
const result = await build({
  configFile: false,
  build: {
    write: false,
    minify: false,
    lib: { entry: "src/core/index.mjs", name: "Science", formats: ["iife"] },
  },
});
const core = result[0].output[0].code;
const shaders = Object.fromEntries(
  files("shaders").map((n) => [n, read("shaders/" + n)]),
);
const runtime = await build({
  configFile: false,
  build: {
    write: false,
    minify: false,
    lib: { entry: "src/runtime.mjs", name: "Runtime", formats: ["iife"] },
  },
});
const app =
  (await readFileSync("volume-api.js","utf8")) + "\n" +
  runtime[0].output[0].code +
  "\nconst shaders=" +
  JSON.stringify(shaders) +
  ";\n" +
  files("legacy")
    .filter((n) => n.endsWith(".js"))
    .map((n) => read("legacy/" + n))
    .join("\n");
new Script(core + "\n" + app);
const html = read("index.html")
  .replace(/\/\*CSS(\d+)\*\//g, (_, n) => read("styles/" + n + ".css"))
  .replace("/*CORE*/", () => core)
  .replace("/*APP*/", () => app);
mkdirSync("outputs", { recursive: true });
writeFileSync("outputs/TomoSpace.html", html);
