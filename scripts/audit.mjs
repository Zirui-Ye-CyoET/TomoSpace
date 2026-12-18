import { parse } from "acorn";
import { analyze } from "eslint-scope";
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
const files = readdirSync("src/legacy")
  .filter((n) => n.endsWith(".js"))
  .sort();
const texts = files.map((n) => readFileSync("src/legacy/" + n, "utf8"));
let line = 1;
const starts = texts.map((t) => {
  const start = line;
  line += t.split("\n").length;
  return start;
});
const owner = (node) =>
  files[starts.findLastIndex((n) => n <= node.loc.start.line)];
const program = parse(texts.join("\n"), {
  ecmaVersion: "latest",
  locations: true,
  ranges: true,
});
const scope = analyze(program, {
  ecmaVersion: 2024,
  sourceType: "script",
  optimistic: true,
}).globalScope;
const data = {};
for (const name of files)
  data[name] = { functions: [], bindings: [], dependsOn: {}, events: [] };
for (const v of scope.variables) {
  const def = v.identifiers[0];
  if (!def) continue;
  const src = owner(def);
  data[src][v.defs[0].type === "FunctionName" ? "functions" : "bindings"].push(
    v.name,
  );
  for (const ref of v.references) {
    const dst = owner(ref.identifier);
    if (dst === src) continue;
    const list = (data[dst].dependsOn[src] ??= []);
    if (!list.includes(v.name)) list.push(v.name);
  }
}
for (const [i, source] of texts.entries()) {
  source.split("\n").forEach((l, j) => {
    for (const m of l.matchAll(
      /\.addEventListener\(\s*['"]([\w-]+)|\.(on\w+)\s*=(?!=)/g,
    ))
      data[files[i]].events.push([j + 1, m[1] || m[2]]);
  });
}
writeFileSync("docs/legacy-map.json", JSON.stringify(data, null, 2) + "\n");
console.log(
  files.length,
  "scripts,",
  scope.variables.length,
  "top-level symbols",
);
