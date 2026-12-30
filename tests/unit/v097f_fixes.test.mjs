import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("v0.9.7f #1: Gallery CSS uses flex column cards, 1:1 plate, and middle-ellipsis labels", () => {
  const css = read("outputs/modules/00-styles.css");
  assert.match(css, /#galleryGrid>button\{[\s\S]*display:flex!important;[\s\S]*flex-direction:column/);
  assert.match(css, /#galleryGrid \.plate\{[\s\S]*aspect-ratio:1\/1/);
  const slicer = read("outputs/modules/05-slicer-filters.js");
  assert.match(slicer, /function formatGalleryLabel\(/);
  assert.match(slicer, /indices===null\?formatGalleryLabel\(rawLabel,24\):rawLabel/);
});

test("v0.9.7f #2: View 3D uses fast interactive preview + single in-flight coalescing", () => {
  const sq = read("outputs/modules/10-streaming-queue.js");
  assert.match(sq, /function paintServerRay\(s,c,u,down,n,W,H,m,scale,dims,settings,interactive=false\)/);
  assert.match(sq, /const cap=fastMode\?320:768;/);
  assert.match(sq, /if\(serverRay\?\.inFlight&&sameTomo\)/);
  const gv = read("outputs/modules/06-gallery-view-qc.js");
  assert.match(gv, /function bumpOrbit\(\)/);
});

test("v0.9.7f #3: QC tags remove hardcoded placeholder examples and provide session candidate popover", () => {
  const html = read("outputs/TomoSpace.html");
  assert.match(html, /id="rvTags"[^>]*autocomplete="off"/);
  assert.doesNotMatch(html, /id="rvTags"[^>]*ribosome/i);
  assert.doesNotMatch(html, /id="rvTags"[^>]*nucleosome/i);
  assert.match(html, /id="rvTagSuggest"/);
  const lib = read("outputs/modules/09-library.js");
  assert.match(lib, /const sessionTagHistory = new Set\(\);/);
  assert.match(lib, /function renderTagSuggestions\(\)/);
});

test("v0.9.7f #4: Slicer XYZP triggers interactive mode and fast display8 streaming", () => {
  const gv = read("outputs/modules/06-gallery-view-qc.js");
  assert.match(gv, /function changeReviewAxis\(i,value\)\{[\s\S]*bumpRvWheel\(\)/);
  assert.match(gv, /const maxDim=interactive\?384:/);
  assert.match(gv, /refineSection\(s,rvFrame,count,interactive\)/);
  const sq = read("outputs/modules/10-streaming-queue.js");
  assert.match(sq, /quality: interactive \? "display8" :/);
});

test("v0.9.7f #5 & #6: View switch resets zoom/pan to Fit and defers secondary work with switch token", () => {
  const gv = read("outputs/modules/06-gallery-view-qc.js");
  assert.match(gv, /let restoredView=null,viewSwitchToken=0/);
  assert.match(gv, /if\(switched\)\{\s*const rv=reviewOf\(tomos\[i\]\)\s*rv\.magnification=1\s*if\(rv\.pose\)\{rv\.pose\.zoom=1;rv\.pose\.pan=\[0,0\]\}\s*\}/);
  assert.match(gv, /oblique\._obCtrl\?\.abort\(\)/);
});

test("v0.9.7f #7: Library registers only on send-to-Gallery and syncs delete across Start/Gallery/Library", () => {
  const gv = read("outputs/modules/06-gallery-view-qc.js");
  assert.match(gv, /if\(inStart\)t\.inGallery=false/);
  assert.match(gv, /if\(!inStart\)await registerSources\(entries,target\|\|\{\}\)/);
  assert.match(gv, /const galleryEntries=tomos\.filter\(t=>tomoLane\(t\)!=='standby'\)/);
  const lib = read("outputs/modules/09-library.js");
  assert.match(lib, /if \(t\.inGallery === false\) return;/);
  const vars = read("outputs/modules/10-variants.js");
  assert.match(vars, /async function removeGallerySelected\(\)/);
  assert.match(vars, /catalogCall\("delete", \{ ids: catalogIds \}\)/);
  const router = read("outputs/modules/12-shell-router.js");
  assert.match(router, /if \(e\.key === "Delete" && page === "gallery"\)/);
});

test("v0.9.7f #8: Web Online badge is positioned at bottom-left", () => {
  const remote = read("remote.html");
  assert.match(remote, /badge\.style\.cssText="position:fixed;bottom:5px;left:8px;/);
  assert.doesNotMatch(remote, /badge\.style\.cssText="position:fixed;bottom:5px;right:8px;/);
});

test("v0.9.7f installer: bootstrap.sh and install-web.sh target tomospace-web-0.9.7f and always upgrade", () => {
  const boot = read("deploy/bootstrap.sh");
  const iw = read("install-web.sh");
  assert.match(boot, /TomoSpace 0\.9\.7f \| Personal Web/);
  assert.match(boot, /dest="\$HOME\/\.local\/lib\/tomospace-web-0\.9\.7f"/);
  assert.doesNotMatch(boot, /if \[\[ ! -d "\$dest" \]\]/);
  assert.match(iw, /dest="\$HOME\/\.local\/lib\/tomospace-web-0\.9\.7f"/);
});
